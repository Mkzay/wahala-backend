import { db } from '../db/index'
import { games } from '../db/schema/games'
import { rooms } from '../db/schema/rooms'
import { roomPlayers } from '../db/schema/roomPlayers'
import { gamePlayers } from '../db/schema/gamePlayers'
import { users } from '../db/schema/users'
import { eq } from 'drizzle-orm'
import { AppError } from '../utils/appError'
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
import { validateCardPlay } from '../game/engine/cardEngine'
import { validateAbilityUse } from '../game/engine/abilityEngine'
import { canActivateRule, addRuleToActive } from '../game/engine/ruleEngine'
import { RULE_POOL } from '../game/constants/rules'
import { startNewRound, resolveRoundEnd } from './roundService'
import { calculateStackedPenalty } from '../game/engine/comboEngine'
import { startTurnTimer, cancelTurnTimer, startReactionTimer, cancelReactionTimer } from '../game/engine/timerEngine'
import type { GameState, GamePlayer, ReactionWindow } from '../types/game'
import type { Suit } from '../game/constants/cards'
import type { ClassName } from '../game/constants/classes'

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
      cardValueSum: drawn.reduce((sum, c) => sum + (c.number === 20 ? 20 : c.number), 0),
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
    const { drawn, remaining } = drawCards(remainingDeck, 1)
    activeCard = drawn[0]
    remainingDeck = remaining
    if (activeCard.type === 'whot') {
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
    comboChainLength: 0,
    lastPlayedCard: null,
    winnerId: null,
  }

  const { createGameState } = await import('../game/state/gameState')
  createGameState(initialGameState)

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
}

export async function handleClassSelection(gameId: string, userId: string, className: ClassName): Promise<GameState> {
  const state = getGameState(gameId)
  if (!state) throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)

  if (state.phase !== 'classSelection') {
    throw new AppError('VALIDATION_ERROR', 'Not in class selection phase.', 422)
  }

  updatePlayer(gameId, userId, { class: className })
  const updatedState = getGameState(gameId)!

  // Check if all active players have selected a class
  const activePlayers = updatedState.players.filter((p) => p.status === 'active')
  const allSelected = activePlayers.every((p) => p.class !== null)

  if (allSelected) {
    updateGameState(gameId, { phase: 'shop' })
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

  if (state.phase !== 'roundActive') {
    throw new AppError('VALIDATION_ERROR', 'Cannot play a card right now.', 422)
  }

  if (state.currentTurnPlayerId !== userId) {
    throw new AppError('NOT_YOUR_TURN', 'It is not your turn.', 422)
  }

  const hand = getPlayerHand(gameId, userId)
  const cardToPlay = hand.find((c) => c.id === cardId)

  if (!cardToPlay) {
    throw new AppError('VALIDATION_ERROR', 'Card not in hand.', 400)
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
  const nextDeclaredSuit = cardToPlay.type === 'whot' ? (declaredSuit ?? 'Circle') : null

  updateGameState(gameId, {
    discardPile: nextDiscard,
    activeCard: cardToPlay,
    declaredSuit: nextDeclaredSuit,
    lastPlayedCard: cardToPlay,
  })

  // Check Check-Up (last card played!)
  if (newHand.length === 0) {
    cancelTurnTimer(gameId)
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
    const isDoubleDown = state.players.find((p) => p.userId === userId)?.class === 'striker'
    const isDoubleMarket = state.activeRules.some((r) => r.ruleId === 'double_market')
    const hasComboBoost = state.players.find((p) => p.userId === userId)?.comboBoostActive ?? false

    pendingPenalty = calculateStackedPenalty(
      cardToPlay.type,
      0,
      isDoubleDown,
      isDoubleMarket,
      hasComboBoost,
    )
  }

  // Check if target player has Mirror Play (Joker) or Shield Token to open 5s Reaction Window!
  const targetPlayer = state.players.find((p) => p.userId === nextPlayerId)
  const canReact = pendingPenalty > 0 && targetPlayer && (targetPlayer.class === 'joker' && !targetPlayer.abilityUsed || targetPlayer.activeShield)

  if (canReact) {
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

  // Apply card effect immediately if no reaction window
  if (pendingPenalty > 0) {
    executeDrawPenalty(gameId, nextPlayerId, pendingPenalty)
    // Next player is skipped after drawing penalty
    nextPlayerId = getNextPlayerId(state, nextPlayerId)
  } else if (cardToPlay.type === 'hold_on' || cardToPlay.type === 'suspension') {
    // Skip next player
    nextPlayerId = getNextPlayerId(state, nextPlayerId)
  } else if (cardToPlay.type === 'general_market') {
    // All other active players draw 1 card
    for (const p of state.players) {
      if (p.userId !== userId && p.status === 'active') {
        executeDrawPenalty(gameId, p.userId, 1)
      }
    }
  }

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

export async function handleCardDraw(gameId: string, userId: string): Promise<Card> {
  const state = getGameState(gameId)
  if (!state) throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)

  if (state.currentTurnPlayerId !== userId) {
    throw new AppError('NOT_YOUR_TURN', 'It is not your turn.', 422)
  }

  // Check market exhaustion
  if (state.market.length === 0) {
    cancelTurnTimer(gameId)
    await resolveRoundEnd(gameId, null)
    throw new AppError('VALIDATION_ERROR', 'Market is exhausted. Round is ending.', 422)
  }

  const { drawn, remaining } = drawCards(state.market, 1)
  const drawnCard = drawn[0]

  const currentHand = getPlayerHand(gameId, userId)
  const nextHand = [...currentHand, drawnCard]
  updatePlayerHand(gameId, userId, nextHand)

  updateGameState(gameId, { market: remaining })

  if (remaining.length < 10) {
    eventBus.emit('game:market:low' as any, { count: remaining.length })
  }

  // Check if drawn card is immediately playable
  const validation = validateCardPlay(drawnCard, state.activeCard, state.declaredSuit, nextHand, state.activeRules)

  if (!validation.valid) {
    // Cannot play drawn card: auto-pass turn to next player
    const nextPlayerId = getNextPlayerId(state, userId)
    updateGameState(gameId, { currentTurnPlayerId: nextPlayerId })

    if (state.timerSeconds) {
      startTurnTimer(gameId, nextPlayerId, handleTurnTimeout, state.timerSeconds * 1000)
    }

    eventBus.emit('game:turn:changed', { gameId, currentTurnPlayerId: nextPlayerId })
  }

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

  const validation = validateAbilityUse(abilityId, player.class, player.abilityUsed)
  if (!validation.valid) {
    throw new AppError('ABILITY_ALREADY_USED', validation.reason ?? 'Cannot use ability.', 422)
  }

  updatePlayer(gameId, userId, { abilityUsed: true })

  eventBus.emit('game:ability:activated' as any, {
    gameId,
    playerId: userId,
    abilityId,
  })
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

  cancelReactionTimer(gameId)
  const window = state.reactionWindow

  if (action === 'reflect') {
    const reflectTarget = targetUserId ?? window.attackerUserId
    // Joker Mirror Play reflects penalty to target
    executeDrawPenalty(gameId, reflectTarget, window.penaltyAmount)
    updatePlayer(gameId, userId, { abilityUsed: true })
  } else {
    // Absorb: target draws penalty
    executeDrawPenalty(gameId, userId, window.penaltyAmount)
  }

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

  // Start next round after rule proposal
  await startNewRound(gameId)

  return getGameState(gameId)!
}

function executeDrawPenalty(gameId: string, userId: string, count: number): void {
  const state = getGameState(gameId)
  if (!state) return

  const targetPlayer = state.players.find((p) => p.userId === userId)
  let actualCount = count

  // Wall Hold Ground ability: reduce draw penalty by half rounded up
  if (targetPlayer?.class === 'wall') {
    actualCount = Math.ceil(count / 2)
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
  const activeOrder = state.turnOrder.filter((id) => {
    const p = state.players.find((player) => player.userId === id)
    return p && p.status === 'active'
  })

  if (activeOrder.length === 0) return currentUserId

  const currentIndex = activeOrder.indexOf(currentUserId)
  let nextIndex = 0

  if (state.isClockwise) {
    nextIndex = (currentIndex + 1) % activeOrder.length
  } else {
    nextIndex = (currentIndex - 1 + activeOrder.length) % activeOrder.length
  }

  return activeOrder[nextIndex]
}

function handleTurnTimeout(gameId: string, playerId: string): void {
  try {
    handleCardDraw(gameId, playerId)
  } catch (err) {
    // If draw fails due to market exhaustion, error is handled inside roundService
  }
}

function handleReactionTimeout(gameId: string, targetUserId: string): void {
  try {
    handleReactionResponse(gameId, targetUserId, 'absorb')
  } catch (err) {
    // Handled
  }
}
