import { db } from '../db/index'
import { games } from '../db/schema/games'
import { rooms } from '../db/schema/rooms'
import { roomPlayers } from '../db/schema/roomPlayers'
import { gamePlayers } from '../db/schema/gamePlayers'
import { users } from '../db/schema/users'
import { eq } from 'drizzle-orm'
import { AppError } from '../utils/appError'
import { logger } from '../config/logger'
import { eventBus } from './eventBus'
import {
  getGameState,
  updateGameState,
  updatePlayerHand,
  updatePlayer,
  getPlayerHand,
  sanitizeGameStateForUser,
} from '../game/state/gameState'
import { buildScaledDeck, drawCards, Card } from '../utils/deck'
import { validateCardPlay, calculateCardValueSum } from '../game/engine/cardEngine'
import { validateAbilityUse, getAbility } from '../game/engine/abilityEngine'
import { canActivateRule, addRuleToActive } from '../game/engine/ruleEngine'
import { RULE_POOL } from '../game/constants/rules'
import { startNewRound, resolveRoundEnd } from './roundService'
import { calculateStackedPenalty } from '../game/engine/comboEngine'
import { startTurnTimer, cancelTurnTimer, startReactionTimer, cancelReactionTimer } from '../game/engine/timerEngine'
import type { GameState, GamePlayer, ReactionWindow } from '../types/game'
import type { Suit } from '../game/constants/cards'
import type { ClassName } from '../game/constants/classes'
import { canTakeCardAction, getNextActivePlayerId, getTurnAfterAction } from '../game/engine/turnEngine'

export async function initializeGame(roomId: string, hostUserId: string): Promise<GameState> {
  const [room] = await db.select().from(rooms).where(eq(rooms.id, roomId)).limit(1)
  if (!room) {
    throw new AppError('ROOM_NOT_FOUND', 'Room not found.', 404)
  }

  if (room.hostId !== hostUserId) {
    throw new AppError('FORBIDDEN', 'Only the host can start the game.', 403)
  }

  const rPlayers = await db.select().from(roomPlayers).where(eq(roomPlayers.roomId, roomId))
  if (rPlayers.length < 2) {
    throw new AppError('VALIDATION_ERROR', 'At least 2 players are required to start the game.', 400)
  }

  // Create DB game record
  const [dbGame] = await db
    .insert(games)
    .values({
      roomId: room.id,
      gameMode: room.gameMode,
      totalRounds: room.roundCount,
      status: 'active',
    })
    .returning()

  // Update room status
  await db.update(rooms).set({ status: 'in_progress' }).where(eq(rooms.id, roomId))

  // Fetch player usernames
  const playerList: GamePlayer[] = []
  const playerHands: Record<string, Card[]> = {}
  const turnOrder: string[] = []

  const fullDeck = buildScaledDeck(rPlayers.length)
  let remainingDeck = fullDeck

  for (const rp of rPlayers) {
    const [usr] = await db.select().from(users).where(eq(users.id, rp.userId)).limit(1)
    const username = usr?.username ?? 'Player'

    const { drawn, remaining } = drawCards(remainingDeck, 5)
    remainingDeck = remaining

    playerHands[rp.userId] = drawn
    turnOrder.push(rp.userId)

    playerList.push({
      userId: rp.userId,
      username,
      cardCount: drawn.length,
      status: 'active',
      class: null,
      previousClass: null,
      abilityUsed: false,
      activeShield: false,
      comboBoostActive: false,
      holdGroundActive: false,
      strikerDoubleDown: false,
      relentlessActive: false,
      mastermindComboBoost: false,
      cardValueSum: calculateCardValueSum(drawn),
      cumulativeScore: 0,
    })

    // Insert game_players DB record
    await db.insert(gamePlayers).values({
      gameId: dbGame.id,
      userId: rp.userId,
      status: 'active',
    })
  }

  // Flip top card for activeCard
  let activeCard: Card | null = null
  let declaredSuit: Suit | null = null
  if (remainingDeck.length > 0) {
    const openingHand = playerHands[turnOrder[0]] ?? []
    const openingIndex = remainingDeck.findIndex((candidate) => openingHand.some((card) => card.suit === candidate.suit || card.number === candidate.number || candidate.type === 'whot'))
    const [openingCard] = remainingDeck.splice(openingIndex >= 0 ? openingIndex : 0, 1)
    activeCard = openingCard
    if (activeCard.type === 'whot' || activeCard.suit === 'Wild') {
      declaredSuit = 'Circle'
    }
  }

  const initialGameState: GameState = {
    gameId: dbGame.id,
    roomId,
    mode: room.gameMode as 'classic' | 'progression',
    round: 1,
    totalRounds: room.roundCount,
    phase: 'classSelection',
    turnPhase: 'turnStart',
    status: 'active',
    currentTurnPlayerId: turnOrder[0],
    turnOrder,
    isClockwise: true,
    players: playerList,
    playerHands,
    market: remainingDeck,
    discardPile: activeCard ? [activeCard] : [],
    activeCard,
    declaredSuit,
    activeRules: [],
    lastChaoticRound: 0,
    timerSeconds: room.timerEnabled ? 20 : null,
    reactionWindow: null,
    pendingPenalty: 0,
    pendingPenaltyType: null,
    comboChainLength: 0,
    lastPlayedCard: null,
    winnerId: null,
  }

  const { createGameState } = await import('../game/state/gameState')
  createGameState(initialGameState)

  eventBus.emit('game:started', { gameId: dbGame.id, roomId })

  return initialGameState
}

export async function getGameStateSanitized(gameId: string, userId: string): Promise<any> {
  const state = getGameState(gameId)
  if (!state) {
    throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  }
  return sanitizeGameStateForUser(state, userId)
}

export async function broadcastSanitizedStateToRoom(io: any, gameId: string): Promise<void> {
  const state = getGameState(gameId)
  if (!state) return

  for (const player of state.players) {
    const sanitized = sanitizeGameStateForUser(state, player.userId)
    io.to(`user:${player.userId}`).emit('game:stateSnapshot', sanitized)
  }

  // Also broadcast sanitized spectator state to all viewers connected to spectator channel
  const spectatorSanitized = sanitizeGameStateForUser(state, 'spectator')
  io.to(`game:${gameId}:spectators`).emit('game:stateSnapshot', spectatorSanitized)
}

export async function handleClassSelection(gameId: string, userId: string, className: ClassName): Promise<GameState> {
  const state = getGameState(gameId)
  if (!state) throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  if (!state.players.some(p => p.userId === userId && p.status === 'active' && !p.hasLeft)) {
    throw new AppError('FORBIDDEN', 'You are not an active player at this table.', 403)
  }

  if (state.phase !== 'classSelection') {
    throw new AppError('VALIDATION_ERROR', 'Not in class selection phase.', 422)
  }

  updatePlayer(gameId, userId, { class: className })
  const updatedState = getGameState(gameId)!

  // Check if all active players have selected a class
  const activePlayers = updatedState.players.filter((p) => p.status === 'active')
  const allSelected = activePlayers.every((p) => p.class !== null)

  if (allSelected) {
    const readyState = updateGameState(gameId, { phase: 'roundActive', turnPhase: 'turnStart' })
    if (readyState?.timerSeconds) {
      startTurnTimer(gameId, readyState.currentTurnPlayerId!, handleTurnTimeout, readyState.timerSeconds * 1000)
    }
    eventBus.emit('round:class:selected', { gameId, userId, className })
  }

  return getGameState(gameId)!
}

export async function startRoundBoardPlay(gameId: string): Promise<GameState> {
  const state = getGameState(gameId)
  if (!state) throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)

  const updated = updateGameState(gameId, { phase: 'roundActive', turnPhase: 'turnStart' })!

  if (updated.timerSeconds) {
    startTurnTimer(gameId, updated.currentTurnPlayerId!, handleTurnTimeout, updated.timerSeconds * 1000)
  }

  return updated
}

export async function handleCardPlay(
  gameId: string,
  userId: string,
  cardId: string,
  declaredSuit?: Suit,
  targetUserId?: string,
): Promise<any> {
  const state = getGameState(gameId)
  if (!state) throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)

  if (state.phase !== 'roundActive' && state.phase !== 'shop') {
    throw new AppError('VALIDATION_ERROR', 'Cannot play a card right now.', 422)
  }

  if (state.currentTurnPlayerId !== userId) {
    throw new AppError('NOT_YOUR_TURN', 'It is not your turn.', 422)
  }

  const actionWindow = canTakeCardAction(state)
  if (!actionWindow.valid) throw new AppError('ACTION_BLOCKED', actionWindow.reason ?? 'Cannot act right now.', 422)

  const hand = getPlayerHand(gameId, userId)
  const cardToPlay = hand.find((c) => c.id === cardId)

  if (!cardToPlay) {
    throw new AppError('VALIDATION_ERROR', 'Card not in hand.', 400)
  }

  if ((state.pendingPenalty ?? 0) > 0 && cardToPlay.type !== state.pendingPenaltyType) {
    throw new AppError('INVALID_CARD_PLAY', `Defend with another ${state.pendingPenaltyType === 'pick_2' ? '2' : '5'} or draw ${state.pendingPenalty}.`, 422)
  }

  // Validate card play matching and active rule constraints
  const validation = validateCardPlay(cardToPlay, state.activeCard, state.declaredSuit, hand, state.activeRules)
  if (!validation.valid) {
    throw new AppError('INVALID_CARD_PLAY', validation.reason ?? 'Invalid card play.', 422)
  }

  // Remove played card from player hand
  const newHand = hand.filter((c) => c.id !== cardId)
  updatePlayerHand(gameId, userId, newHand)

  // Update active card & discard pile
  const nextDiscard = [...state.discardPile, cardToPlay]
  const nextDeclaredSuit = cardToPlay.type === 'whot' || cardToPlay.suit === 'Wild' ? (declaredSuit ?? 'Circle') : null

  updateGameState(gameId, {
    discardPile: nextDiscard,
    activeCard: cardToPlay,
    declaredSuit: nextDeclaredSuit,
    lastPlayedCard: cardToPlay,
  })

  // Check Check-Up (last card played!)
  if (newHand.length === 0) {
    cancelTurnTimer(gameId)
    // Settlement owns the synchronous phase lock and exactly-once persistence.
    // Premarking the phase here makes its duplicate guard skip the first settlement.
    const { resolution, gameEnded, winnerId } = await resolveRoundEnd(gameId, userId)
    return {
      type: 'check_up',
      playedBy: userId,
      card: cardToPlay,
      gameEnded,
      winnerId,
      resolution,
    }
  }

  // Handle Action / Penalty Cards
  let nextPlayerId = getNextPlayerId(state, userId)
  let pendingPenalty = 0

  if (cardToPlay.type === 'pick_2' || cardToPlay.type === 'pick_3') {
    const player = state.players.find((p) => p.userId === userId)
    const isDoubleDown = (player?.class === 'striker' && player.strikerDoubleDown) ?? false
    const isDoubleMarket = state.activeRules.some((r) => r.ruleId === 'double_market')
    const hasComboBoost = (player?.class === 'mastermind' && player.mastermindComboBoost) ?? false

    pendingPenalty = calculateStackedPenalty(
      cardToPlay.type,
      state.pendingPenalty ?? 0,
      isDoubleDown,
      isDoubleMarket,
      hasComboBoost,
    )
  }

  // Check if target player has Mirror Play (Joker) or Shield Token to open 5s Reaction Window!
  const targetPlayer = state.players.find((p) => p.userId === nextPlayerId)
  const canReact = pendingPenalty > 0 && targetPlayer && (targetPlayer.class === 'joker' && !targetPlayer.abilityUsed || targetPlayer.activeShield)

  if (canReact) {
    updatePlayer(gameId, userId, {
      strikerDoubleDown: false,
      mastermindComboBoost: false,
      relentlessActive: false,
    })
    cancelTurnTimer(gameId)
    const reactionWindow: ReactionWindow = {
      targetUserId: nextPlayerId,
      attackerUserId: userId,
      penaltyType: cardToPlay.type as 'pick_2' | 'pick_3',
      penaltyAmount: pendingPenalty,
      expiresAtMs: Date.now() + 5000,
    }

    updateGameState(gameId, { turnPhase: 'reactionWindow', reactionWindow })

    startReactionTimer(gameId, nextPlayerId, handleReactionTimeout, 5000)

    eventBus.emit('game:reaction:window:opened', {
      gameId,
      targetUserId: nextPlayerId,
      closesAtMs: reactionWindow.expiresAtMs,
    })

    return {
      playedBy: userId,
      card: cardToPlay,
      nextPlayerId,
      reactionWindowOpen: true,
    }
  }

  // A matching 2/5 defends the accumulated penalty and passes it onward.
  if (pendingPenalty > 0) {
    const targetHand = getPlayerHand(gameId, nextPlayerId)
    const canStack = targetHand.some((card) => card.type === cardToPlay.type)
    if (canStack) {
      updatePlayer(gameId, userId, {
        strikerDoubleDown: false,
        mastermindComboBoost: false,
        relentlessActive: false,
      })
      updateGameState(gameId, { pendingPenalty, pendingPenaltyType: cardToPlay.type as 'pick_2' | 'pick_3', currentTurnPlayerId: nextPlayerId, turnPhase: 'turnStart' })
      if (state.timerSeconds) startTurnTimer(gameId, nextPlayerId, handleTurnTimeout, state.timerSeconds * 1000)
      return { timestamp: new Date().toISOString(), playedBy: userId, card: cardToPlay, activeCard: cardToPlay, nextPlayerId, pendingPenalty, timerSeconds: state.timerSeconds ?? 20 }
    }
  }

  const isRelentless = state.players.find((p) => p.userId === userId)?.relentlessActive ?? false

  // Apply card effect immediately if no reaction window
  if (pendingPenalty > 0) {
    executeDrawPenalty(gameId, nextPlayerId, pendingPenalty)
    updateGameState(gameId, { pendingPenalty: 0, pendingPenaltyType: null })
    // Next player is skipped after drawing penalty, unless relentless is active
    if (isRelentless) {
      nextPlayerId = userId
    } else {
      nextPlayerId = getNextPlayerId(state, nextPlayerId)
    }
  } else if (cardToPlay.type === 'hold_on' || cardToPlay.type === 'power_time_freeze') {
    nextPlayerId = userId
  } else if (cardToPlay.type === 'suspension') {
    nextPlayerId = getNextPlayerId(state, nextPlayerId)
  } else if (cardToPlay.type === 'general_market') {
    // All other active players draw 1 card from the market
    for (const p of state.players) {
      if (p.userId !== userId && p.status === 'active') {
        executeDrawPenalty(gameId, p.userId, 1)
      }
    }
    // In Naija Whot (and especially 2-player games), playing General Market allows the player to play again
    nextPlayerId = userId
  } else if (cardToPlay.type === 'power_chaos_swap') {
    const validTarget = targetUserId && targetUserId !== userId
      ? state.players.find((p) => p.userId === targetUserId && p.status === 'active')
      : null
    const swapTarget = validTarget ?? state.players.find((p) => p.userId === nextPlayerId && p.status === 'active')
    const swapTargetId = swapTarget?.userId ?? nextPlayerId
    const userHand = getPlayerHand(gameId, userId)
    const targetHand = getPlayerHand(gameId, swapTargetId)
    updatePlayerHand(gameId, userId, targetHand)
    updatePlayerHand(gameId, swapTargetId, userHand)
  } else if (cardToPlay.type === 'power_mirror') {
    updatePlayer(gameId, userId, { activeShield: true })
  } else if (cardToPlay.type === 'power_target_lock') {
    const validTarget = targetUserId
      ? state.players.find((p) => p.userId === targetUserId && p.status === 'active')
      : null
    if (validTarget) {
      nextPlayerId = validTarget.userId
    }
  }

  // Reset single-use combat ability flags
  updatePlayer(gameId, userId, {
    strikerDoubleDown: false,
    mastermindComboBoost: false,
    relentlessActive: false,
  })

  // Advance Turn
  updateGameState(gameId, { currentTurnPlayerId: nextPlayerId, turnPhase: 'turnStart' })

  if (state.timerSeconds) {
    startTurnTimer(gameId, nextPlayerId, handleTurnTimeout, state.timerSeconds * 1000)
  }

  const payload = {
    timestamp: new Date().toISOString(),
    playedBy: userId,
    card: cardToPlay,
    activeCard: cardToPlay,
    nextPlayerId,
    timerSeconds: state.timerSeconds ?? 20,
  }

  eventBus.emit('game:card:played', { gameId, payload })
  eventBus.emit('game:turn:changed', { gameId, currentTurnPlayerId: nextPlayerId })

  return payload
}

export async function handleCardDraw(
  gameId: string,
  userId: string,
): Promise<Card | { type: 'round_ended'; gameEnded: boolean }> {
  const state = getGameState(gameId)
  if (!state) throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)

  if (state.currentTurnPlayerId !== userId) {
    throw new AppError('NOT_YOUR_TURN', 'It is not your turn.', 422)
  }

  const actionWindow = canTakeCardAction(state)
  if (!actionWindow.valid) throw new AppError('ACTION_BLOCKED', actionWindow.reason ?? 'Cannot draw right now.', 422)

  // Check market exhaustion
  if (state.market.length === 0) {
    cancelTurnTimer(gameId)
    // Let resolveRoundEnd lock the phase before its first database await.
    const { gameEnded } = await resolveRoundEnd(gameId, null)
    return { type: 'round_ended', gameEnded }
  }

  let drawCount = state.pendingPenalty && state.pendingPenalty > 0 ? state.pendingPenalty : 1
  const drawingPlayer = state.players.find((p) => p.userId === userId)
  if (state.pendingPenalty && state.pendingPenalty > 0 && drawingPlayer?.class === 'wall') {
    if (drawingPlayer.holdGroundActive) {
      drawCount = Math.ceil(drawCount / 2)
    } else if (drawCount >= 2) {
      // Wall Fortress passive: soften heavy incoming penalties by 1 card
      drawCount = Math.max(1, drawCount - 1)
    }
  }
  const { drawn, remaining } = drawCards(state.market, drawCount)
  const drawnCard = drawn[0]

  const currentHand = getPlayerHand(gameId, userId)
  const nextHand = [...currentHand, ...drawn]
  updatePlayerHand(gameId, userId, nextHand)

  updateGameState(gameId, { market: remaining, pendingPenalty: 0, pendingPenaltyType: null })

  if (remaining.length < 10) {
    eventBus.emit('game:market:low' as any, { count: remaining.length })
  }

  // Drawing is a complete turn. The player may inspect the card and play it
  // on a later turn, but never gets a second action immediately after drawing.
  const nextTurn = getTurnAfterAction(state, userId)
  const nextPlayerId = nextTurn.currentTurnPlayerId
  updateGameState(gameId, nextTurn)

  if (state.timerSeconds) {
    startTurnTimer(gameId, nextPlayerId, handleTurnTimeout, state.timerSeconds * 1000)
  }

  eventBus.emit('game:card:drawn', { gameId, userId, card: drawnCard })
  eventBus.emit('game:turn:changed', { gameId, currentTurnPlayerId: nextPlayerId })

  return drawnCard
}

export async function handleAbilityUse(
  gameId: string,
  userId: string,
  abilityId: string,
  targetUserId?: string,
): Promise<void> {
  const state = getGameState(gameId)
  if (!state) throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)

  const player = state.players.find((p) => p.userId === userId)
  if (!player) throw new AppError('NOT_FOUND', 'Player not in game.', 404)
  if (player.hasLeft || player.status !== 'active') throw new AppError('FORBIDDEN', 'You are not an active player at this table.', 403)

  const validation = validateAbilityUse(abilityId, player.class, player.abilityUsed)
  if (!validation.valid) {
    throw new AppError('ABILITY_ALREADY_USED', validation.reason ?? 'Cannot use ability.', 422)
  }

  const ability = getAbility(abilityId)
  if (!ability) {
    throw new AppError('VALIDATION_ERROR', 'Ability not found.', 400)
  }

  switch (ability.id) {
    case 'block':
      updatePlayer(gameId, userId, { activeShield: true, abilityUsed: true })
      break
    case 'hold_ground':
      updatePlayer(gameId, userId, { holdGroundActive: true, abilityUsed: true })
      break
    case 'double_down':
      updatePlayer(gameId, userId, { strikerDoubleDown: true, abilityUsed: true })
      break
    case 'relentless':
      updatePlayer(gameId, userId, { relentlessActive: true, abilityUsed: true })
      break
    case 'perfect_setup': {
      const hand = getPlayerHand(gameId, userId)
      const [marketCard, ...remainingMarket] = state.market
      if (marketCard && hand.length > 0) {
        const cardIndex = targetUserId ? hand.findIndex((c) => c.id === targetUserId) : -1
        const replaceIndex = cardIndex >= 0 ? cardIndex : 0
        const cardToMarket = hand[replaceIndex]
        const nextHand = [...hand]
        nextHand[replaceIndex] = marketCard
        updatePlayerHand(gameId, userId, nextHand)
        updateGameState(gameId, { market: [...remainingMarket, cardToMarket] })
      }
      updatePlayer(gameId, userId, { abilityUsed: true })
      break
    }
    case 'combo_boost':
      updatePlayer(gameId, userId, { mastermindComboBoost: true, abilityUsed: true })
      break
    case 'mirror_play':
      updatePlayer(gameId, userId, { activeShield: true, abilityUsed: true })
      break
    case 'rule_twist': {
      const newSuit = (targetUserId && ['Circle', 'Cross', 'Triangle', 'Square', 'Star'].includes(targetUserId)
        ? targetUserId
        : 'Circle') as Suit
      updateGameState(gameId, { declaredSuit: newSuit })
      updatePlayer(gameId, userId, { abilityUsed: true })
      break
    }
    case 'mind_read': {
      const validOpponent = targetUserId
        ? state.players.find((p) => p.userId === targetUserId && p.userId !== userId && p.status === 'active')
        : state.players.find((p) => p.userId !== userId && p.status === 'active')
      const targetId = validOpponent?.userId
      if (targetId) {
        const currentExposed = state.exposedHandsTo ?? {}
        const viewerExposed = [...(currentExposed[userId] ?? [])]
        if (!viewerExposed.includes(targetId)) {
          viewerExposed.push(targetId)
        }
        updateGameState(gameId, {
          exposedHandsTo: {
            ...currentExposed,
            [userId]: viewerExposed,
          },
        })
      }
      updatePlayer(gameId, userId, { abilityUsed: true })
      break
    }
    default:
      updatePlayer(gameId, userId, { abilityUsed: true })
      break
  }

  eventBus.emit('game:ability:activated' as any, {
    gameId,
    playerId: userId,
    abilityId,
  })

  // Broadcast updated state snapshot over WebSocket if initialized
  try {
    const io = (await import('../config/socket')).getIO()
    if (io) {
      await broadcastSanitizedStateToRoom(io, gameId)
    }
  } catch {
    // Socket.io may not be initialized in headless test environments
  }
}

export async function handleReactionResponse(
  gameId: string,
  userId: string,
  action: 'reflect' | 'absorb',
  targetUserId?: string,
): Promise<void> {
  const state = getGameState(gameId)
  if (!state || !state.reactionWindow) {
    throw new AppError('VALIDATION_ERROR', 'No active reaction window.', 422)
  }

  const window = state.reactionWindow
  if (userId !== window.targetUserId) {
    throw new AppError('FORBIDDEN', 'Not your reaction window.', 403)
  }

  cancelReactionTimer(gameId)

  const targetPlayer = state.players.find((p) => p.userId === userId)
  const isJoker = targetPlayer?.class === 'joker'
  const canReflect = isJoker && !targetPlayer?.abilityUsed
  const effectiveAction = canReflect ? action : 'absorb'

  if (effectiveAction === 'reflect') {
    const validReflectTarget = targetUserId && targetUserId !== userId
      ? state.players.find((p) => p.userId === targetUserId && p.status === 'active')
      : null
    const reflectTarget = validReflectTarget ? validReflectTarget.userId : window.attackerUserId
    // Joker Mirror Play reflects penalty to target
    executeDrawPenalty(gameId, reflectTarget, window.penaltyAmount)
    updatePlayer(gameId, userId, { abilityUsed: true })
  } else {
    // Absorb: target absorbs penalty (shield blocks, or draws cards)
    if (targetPlayer?.activeShield) {
      updatePlayer(gameId, userId, { activeShield: false })
    } else {
      executeDrawPenalty(gameId, userId, window.penaltyAmount)
    }
  }

  updateGameState(gameId, { pendingPenalty: 0, pendingPenaltyType: null })
  const nextPlayerId = getNextPlayerId(state, userId)
  updateGameState(gameId, {
    turnPhase: 'turnStart',
    reactionWindow: null,
    currentTurnPlayerId: nextPlayerId,
  })

  if (state.timerSeconds) {
    startTurnTimer(gameId, nextPlayerId, handleTurnTimeout, state.timerSeconds * 1000)
  }

  eventBus.emit('game:turn:changed', { gameId, currentTurnPlayerId: nextPlayerId })
}

export async function handleRuleProposal(gameId: string, userId: string, ruleId: string): Promise<GameState> {
  const state = getGameState(gameId)
  if (!state) throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  if (!state.players.some(p => p.userId === userId && p.status === 'active' && !p.hasLeft)) {
    throw new AppError('FORBIDDEN', 'You are not an active player at this table.', 403)
  }

  const ruleDef = RULE_POOL.find((r) => r.id === ruleId)
  if (!ruleDef) {
    throw new AppError('VALIDATION_ERROR', 'Invalid rule proposal.', 400)
  }

  const validation = canActivateRule(state.activeRules, ruleDef, state.lastChaoticRound, state.round)
  if (!validation.allowed) {
    throw new AppError('VALIDATION_ERROR', validation.reason ?? 'Rule cannot be activated.', 422)
  }

  const { nextActiveRules } = addRuleToActive(state.activeRules, ruleDef, state.round)

  const nextChaoticRound = ruleDef.tier === 'chaotic' ? state.round : state.lastChaoticRound

  updateGameState(gameId, {
    activeRules: nextActiveRules,
    lastChaoticRound: nextChaoticRound,
  })

  eventBus.emit('game:rule:activated', { gameId, rule: ruleDef.name })

  return getGameState(gameId)!
}

function executeDrawPenalty(gameId: string, userId: string, count: number): void {
  const state = getGameState(gameId)
  if (!state) return

  const targetPlayer = state.players.find((p) => p.userId === userId)
  let actualCount = count

  // Wall Hold Ground active ability: reduce draw penalty by half rounded up
  if (targetPlayer?.class === 'wall' && targetPlayer.holdGroundActive) {
    actualCount = Math.ceil(count / 2)
  } else if (targetPlayer?.class === 'wall' && count >= 2) {
    // Wall Fortress passive: soften heavy incoming penalties by 1 card
    actualCount = Math.max(1, count - 1)
  }

  // Active Shield Token auto-blocks penalty
  if (targetPlayer?.activeShield) {
    updatePlayer(gameId, userId, { activeShield: false })
    return
  }

  const { drawn, remaining } = drawCards(state.market, actualCount)
  const currentHand = getPlayerHand(gameId, userId)
  updatePlayerHand(gameId, userId, [...currentHand, ...drawn])
  updateGameState(gameId, { market: remaining })
}

function getNextPlayerId(state: GameState, currentUserId: string): string {
  return getNextActivePlayerId(state, currentUserId)
}

export async function handleTurnTimeout(gameId: string, playerId: string): Promise<void> {
  try {
    const result = await handleCardDraw(gameId, playerId)
    logger.info({ gameId, playerId, autoDraw: true }, 'Turn timer expired: card automatically drawn from market for player')
  } catch (err: any) {
    logger.warn({ err: err?.message, gameId, playerId }, 'Auto-draw on turn timeout failed')
  }
}

function handleReactionTimeout(gameId: string, targetUserId: string): void {
  try {
    handleReactionResponse(gameId, targetUserId, 'absorb')
  } catch (err) {
    // Handled
  }
}
