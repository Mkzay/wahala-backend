import { db } from '../db/index'
import { rounds } from '../db/schema/rounds'
import { roundResults } from '../db/schema/roundResults'
import { games } from '../db/schema/games'
import { rooms } from '../db/schema/rooms'
import { eq } from 'drizzle-orm'
import { eventBus } from './eventBus'
import { getGameState, updateGameState, updatePlayerHand } from '../game/state/gameState'
import { buildScaledDeck, drawCards, Card } from '../utils/deck'
import { resolveRoundTender, TenderResolution } from '../game/engine/tenderEngine'
import { processRoundEndRules } from '../game/engine/ruleEngine'
import { calculateRoundReward, applyXPAndCoinsToUser } from './xpService'
import type { GameState, GamePlayer } from '../types/game'
import type { Suit } from '../game/constants/cards'

export function calculateCardValueSum(cards: Card[]): number {
  return cards.reduce((sum, card) => sum + (card.number >= 20 ? 20 : card.number), 0)
}

export async function startNewRound(gameId: string): Promise<GameState | null> {
  const state = getGameState(gameId)
  if (!state) return null

  // In progression mode, cannot exceed configured total rounds
  if (state.mode === 'progression' && state.totalRounds && state.round >= state.totalRounds) {
    return state
  }

  const nextRoundNumber = state.round + 1

  // Process rules expiration
  const { remainingRules } = processRoundEndRules(state.activeRules, nextRoundNumber)

  // Filter active/non-eliminated players
  const activePlayers = state.players.filter((p) => p.status !== 'eliminated')

  if (activePlayers.length < 2 && state.mode === 'classic') {
    // Cannot start round if less than 2 players in classic
    return state
  }

  // Build and shuffle deck scaled by player count
  const fullDeck = buildScaledDeck(activePlayers.length)

  // Deal 5 cards to each active player
  let remainingDeck = fullDeck
  const newPlayerHands: Record<string, Card[]> = {}
  const resetPlayers: GamePlayer[] = state.players.map((player) => {
    if (player.status === 'eliminated') {
      return player
    }

    const { drawn, remaining } = drawCards(remainingDeck, 5)
    remainingDeck = remaining
    newPlayerHands[player.userId] = drawn

    return {
      ...player,
      class: null,
      status: 'active' as const,
      abilityUsed: false,
      activeShield: false,
      comboBoostActive: false,
      holdGroundActive: false,
      strikerDoubleDown: false,
      relentlessActive: false,
      mastermindComboBoost: false,
      cardCount: drawn.length,
      cardValueSum: calculateCardValueSum(drawn),
    }
  })

  // Flip top card for activeCard
  let activeCard: Card | null = null
  let declaredSuit: Suit | null = null

  if (remainingDeck.length > 0) {
    const openingHand = newPlayerHands[activePlayers[0].userId] ?? []
    const openingIndex = remainingDeck.findIndex((candidate) => openingHand.some((card) => card.suit === candidate.suit || card.number === candidate.number || candidate.type === 'whot'))
    const [openingCard] = remainingDeck.splice(openingIndex >= 0 ? openingIndex : 0, 1)
    activeCard = openingCard
    if (activeCard.type === 'whot' || activeCard.suit === 'Wild') {
      declaredSuit = 'Circle' // Default declared suit if Whot or Power card is top card
    }
  }

  const updatedState = updateGameState(gameId, {
    round: nextRoundNumber,
    phase: 'classSelection',
    turnPhase: 'turnStart',
    currentTurnPlayerId: activePlayers[0]?.userId ?? null,
    turnOrder: activePlayers.map((p) => p.userId),
    activeRules: remainingRules,
    players: resetPlayers,
    playerHands: newPlayerHands,
    market: remainingDeck,
    discardPile: activeCard ? [activeCard] : [],
    activeCard,
    declaredSuit,
    comboChainLength: 0,
    lastPlayedCard: null,
    reactionWindow: null,
    pendingPenalty: 0,
    pendingPenaltyType: null,
    exposedHandsTo: {},
    roundWinnerId: null,
  })

  return updatedState ?? null
}

const activeResolutions = new Set<string>()
type RoundSettlement = { resolution: TenderResolution; gameEnded: boolean; winnerId: string | null }
const pendingResolutions = new Map<string, Promise<RoundSettlement>>()

export function resolveRoundEnd(gameId: string, checkUpPlayerId: string | null,
  endReason?: 'last_player_remaining' | 'all_players_left'): Promise<RoundSettlement> {
  const pending = pendingResolutions.get(gameId)
  if (pending) return pending
  const operation = settleRound(gameId, checkUpPlayerId, endReason)
  pendingResolutions.set(gameId, operation)
  const clear = () => { if (pendingResolutions.get(gameId) === operation) pendingResolutions.delete(gameId) }
  void operation.then(clear, clear)
  return operation
}

export async function waitForRoundSettlement(gameId: string): Promise<void> {
  await pendingResolutions.get(gameId)
}

async function settleRound(
  gameId: string,
  checkUpPlayerId: string | null,
  endReason?: 'last_player_remaining' | 'all_players_left',
): Promise<RoundSettlement> {
  const state = getGameState(gameId)
  if (!state) {
    throw new Error('Game not found')
  }

  // Guard against duplicate / concurrent executions for the same round
  if (activeResolutions.has(gameId) || state.phase === 'roundEnded' || state.phase === 'gameEnded') {
    const resolution = resolveRoundTender(state.players, checkUpPlayerId, state.mode, state.activeRules)
    const gameEnded = state.phase === 'gameEnded' || Boolean(state.mode === 'progression' && state.totalRounds && state.round >= state.totalRounds)
    return { resolution, gameEnded, winnerId: state.winnerId }
  }

  activeResolutions.add(gameId)
  const isFinalProgressionRound = Boolean(
    state.mode === 'progression' && state.totalRounds && state.round >= state.totalRounds
  )
  // Immediately lock state.phase synchronously to prevent concurrent actions during async DB operations
  updateGameState(gameId, { phase: isFinalProgressionRound || endReason ? 'gameEnded' : 'roundEnded' })

  try {
    // Calculate tender resolution
    const resolution = resolveRoundTender(state.players, checkUpPlayerId, state.mode, state.activeRules)
    if (endReason) resolution.endCondition = endReason

    // 1. Create round record in DB
    const [dbRound] = await db
      .insert(rounds)
      .values({
        gameId,
        roundNumber: state.round,
        winnerId: resolution.winnerId,
        loserId: resolution.loserId,
        endCondition: resolution.endCondition,
      })
      .returning()

    // 2. Award XP and coins to each participant
    for (const playerRes of resolution.playerResults) {
      const playerState = state.players.find((p) => p.userId === playerRes.userId)
      const sameClass = playerState?.class === playerState?.previousClass && playerState?.class !== null

      const reward = calculateRoundReward(
        playerRes.position,
        playerRes.userId === resolution.loserId,
        sameClass,
      )

      // Save player round result to DB
      await db.insert(roundResults).values({
        roundId: dbRound.id,
        userId: playerRes.userId,
        classUsed: playerState?.class ?? 'joker',
        cardValueSum: playerRes.cardValueSum,
        position: playerRes.position,
        xpEarned: reward.totalXp,
        coinsEarned: reward.coins,
        wasEliminated: playerRes.eliminated,
      })

      // Apply XP & coins to persistent user record
      if (playerState?.class) {
        await applyXPAndCoinsToUser(playerRes.userId, playerState.class, reward.totalXp, reward.coins)
        eventBus.emit('round:xp:awarded', {
          gameId, userId: playerRes.userId, xp: reward.totalXp, coins: reward.coins,
        })
      }
    }

    // Update in-memory player statuses & cumulative scores
    const updatedPlayers: GamePlayer[] = state.players.map((p) => {
      const res = resolution.playerResults.find((pr) => pr.userId === p.userId)
      if (!res) return p

      return {
        ...p,
        status: res.eliminated ? ('eliminated' as const) : p.status,
        previousClass: p.class, // Store previous class for commitment bonus check next round
        cumulativeScore: res.cumulativeScore,
        cardValueSum: res.cardValueSum,
      }
    })

    // 3. Check for game end
    let gameEnded = false
    let winnerId: string | null = null

    if (endReason) {
      gameEnded = true
      winnerId = updatedPlayers.find(p => p.status === 'active' && !p.hasLeft)?.userId ?? null
    } else if (state.mode === 'classic') {
      const remainingActive = updatedPlayers.filter((p) => p.status !== 'eliminated')
      if (remainingActive.length <= 1) {
        gameEnded = true
        winnerId = remainingActive[0]?.userId ?? resolution.winnerId
      }
    } else if (state.mode === 'progression') {
      if (state.totalRounds && state.round >= state.totalRounds) {
        gameEnded = true
        // Winner = lowest cumulative score
        const sortedByScore = updatedPlayers.filter(p => !p.hasLeft && p.status !== 'spectating').sort((a, b) => a.cumulativeScore - b.cumulativeScore)
        winnerId = sortedByScore[0]?.userId ?? null
      }
    }

    const nextPhase = gameEnded ? 'gameEnded' : 'roundEnded'

    updateGameState(gameId, {
      phase: nextPhase,
      players: updatedPlayers,
      winnerId: gameEnded ? winnerId : state.winnerId,
      roundWinnerId: resolution.winnerId,
      status: gameEnded ? 'finished' : 'active',
      ...(endReason ? { endReason } : {}),
    })

    if (gameEnded) {
      await db.update(games).set({ status: 'finished', winnerId, endedAt: new Date() }).where(eq(games.id, gameId))
      await db.update(rooms).set({ status: 'finished', updatedAt: new Date() }).where(eq(rooms.id, state.roomId))
    }

    eventBus.emit('round:ended', { gameId, roundNumber: state.round, result: resolution })

    if (gameEnded) {
      eventBus.emit('game:ended', { gameId, winnerId, finalStandings: updatedPlayers })
    }

    return { resolution, gameEnded, winnerId }
  } finally {
    activeResolutions.delete(gameId)
  }
}
