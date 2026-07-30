import { db } from '../db/index'
import { rounds } from '../db/schema/rounds'
import { roundResults } from '../db/schema/roundResults'
import { games } from '../db/schema/games'
import { eq } from 'drizzle-orm'
import { eventBus } from './eventBus'
import { getGameState, updateGameState, updatePlayerHand } from '../game/state/gameState'
import { buildScaledDeck, drawCards, Card } from '../utils/deck'
import { resolveRoundTender, TenderResolution } from '../game/engine/tenderEngine'
import { processRoundEndRules } from '../game/engine/ruleEngine'
import { calculateRoundReward, applyXPAndCoinsToUser } from './xpService'
import type { GameState, GamePlayer } from '../types/game'
import type { Suit } from '../game/constants/cards'

export async function startNewRound(gameId: string): Promise<GameState | null> {
  const state = getGameState(gameId)
  if (!state) return null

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
      status: 'active' as const,
      abilityUsed: false,
      activeShield: false,
      comboBoostActive: false,
      cardCount: drawn.length,
      cardValueSum: drawn.reduce((sum, c) => sum + (c.number === 20 ? 20 : c.number), 0),
    }
  })

  // Flip top card for activeCard
  let activeCard: Card | null = null
  let declaredSuit: Suit | null = null

  if (remainingDeck.length > 0) {
    const { drawn, remaining } = drawCards(remainingDeck, 1)
    activeCard = drawn[0]
    remainingDeck = remaining
    if (activeCard.type === 'whot') {
      declaredSuit = 'Circle' // Default declared suit if Whot is top card
    }
  }

  const updatedState = updateGameState(gameId, {
    round: nextRoundNumber,
    phase: 'classSelection',
    turnPhase: 'turnStart',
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
  })

  return updatedState ?? null
}

export async function resolveRoundEnd(
  gameId: string,
  checkUpPlayerId: string | null,
): Promise<{ resolution: TenderResolution; gameEnded: boolean; winnerId: string | null }> {
  const state = getGameState(gameId)
  if (!state) {
    throw new Error('Game not found')
  }

  // Calculate tender resolution
  const resolution = resolveRoundTender(state.players, checkUpPlayerId, state.mode, state.activeRules)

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
    }
  })

  // 3. Check for game end
  let gameEnded = false
  let winnerId: string | null = null

  if (state.mode === 'classic') {
    const remainingActive = updatedPlayers.filter((p) => p.status !== 'eliminated')
    if (remainingActive.length <= 1) {
      gameEnded = true
      winnerId = remainingActive[0]?.userId ?? resolution.winnerId
    }
  } else if (state.mode === 'progression') {
    if (state.totalRounds && state.round >= state.totalRounds) {
      gameEnded = true
      // Winner = lowest cumulative score
      const sortedByScore = [...updatedPlayers].sort((a, b) => a.cumulativeScore - b.cumulativeScore)
      winnerId = sortedByScore[0]?.userId ?? null
    }
  }

  const nextPhase = gameEnded ? 'gameEnded' : 'roundEnded'

  updateGameState(gameId, {
    phase: nextPhase,
    players: updatedPlayers,
    winnerId: gameEnded ? winnerId : state.winnerId,
    status: gameEnded ? 'finished' : 'active',
  })

  if (gameEnded) {
    await db.update(games).set({ status: 'finished', winnerId, endedAt: new Date() }).where(eq(games.id, gameId))
  }

  eventBus.emit('round:ended', { gameId, roundNumber: state.round, result: resolution })

  if (gameEnded) {
    eventBus.emit('game:ended', { gameId, winnerId, finalStandings: updatedPlayers })
  }

  return { resolution, gameEnded, winnerId }
}
