import type { GameState, GamePlayer, GamePhase, TurnPhase } from '../../types/game'
import type { Card } from '../../utils/deck'

const games = new Map<string, GameState>()

export function createGameState(initial: GameState): void {
  games.set(initial.gameId, initial)
}

export function getGameState(gameId: string): GameState | undefined {
  return games.get(gameId)
}

export function updateGameState(gameId: string, updates: Partial<GameState>): GameState | undefined {
  const state = games.get(gameId)
  if (!state) return undefined

  const updated = { ...state, ...updates }
  games.set(gameId, updated)
  return updated
}

export function setGamePhase(gameId: string, phase: GamePhase): GameState | undefined {
  return updateGameState(gameId, { phase })
}

export function setTurnPhase(gameId: string, turnPhase: TurnPhase): GameState | undefined {
  return updateGameState(gameId, { turnPhase })
}

export function setCurrentTurn(gameId: string, playerId: string): GameState | undefined {
  return updateGameState(gameId, { currentTurnPlayerId: playerId })
}

export function getPlayerHand(gameId: string, userId: string): Card[] {
  const state = games.get(gameId)
  if (!state || !state.playerHands) return []
  return state.playerHands[userId] ?? []
}

export function calculateCardValueSum(cards: Card[]): number {
  return cards.reduce((sum, card) => sum + (card.number >= 20 ? 20 : card.number), 0)
}

export function updatePlayerHand(gameId: string, userId: string, hand: Card[]): void {
  const state = games.get(gameId)
  if (!state) return

  const nextHands = { ...state.playerHands, [userId]: hand }
  const nextPlayers = state.players.map((p) => {
    if (p.userId === userId) {
      return {
        ...p,
        cardCount: hand.length,
        cardValueSum: calculateCardValueSum(hand),
      }
    }
    return p
  })

  updateGameState(gameId, { playerHands: nextHands, players: nextPlayers })
}

export function updatePlayer(
  gameId: string,
  userId: string,
  updates: Partial<GamePlayer>,
): GameState | undefined {
  const state = games.get(gameId)
  if (!state) return undefined

  const players = state.players.map((p) => (p.userId === userId ? { ...p, ...updates } : p))
  return updateGameState(gameId, { players })
}

export function removeGameState(gameId: string): void {
  games.delete(gameId)
}

export function getAllActiveGames(): Map<string, GameState> {
  return new Map(games)
}

/**
 * Strips secret state (opponent hands) unless exposed_hand rule is active
 */
export function sanitizeGameStateForUser(state: GameState, userId: string): any {
  const isExposedHandActive = state.activeRules.some((r) => r.ruleId === 'exposed_hand')
  const allowedExposedTargets = state.exposedHandsTo?.[userId] ?? []

  const sanitizedHands: Record<string, any> = {}

  for (const pId of Object.keys(state.playerHands || {})) {
    if (pId === userId || isExposedHandActive || allowedExposedTargets.includes(pId)) {
      sanitizedHands[pId] = state.playerHands[pId]
    } else {
      // Hide cards for opponents, only expose card count
      sanitizedHands[pId] = state.playerHands[pId].map(() => ({
        id: 'hidden',
        number: 0,
        suit: 'Hidden',
        type: 'normal',
      }))
    }
  }

  const callingPlayer = state.players.find((p) => p.userId === userId)
  const isMastermind = callingPlayer?.class === 'mastermind'

  return {
    ...state,
    playerHands: sanitizedHands,
    market: state.market.map((card, idx) => {
      // Mastermind Prescience passive: see the top card of the market!
      if (idx === 0 && isMastermind) {
        return card
      }
      return { id: 'hidden', number: 0, suit: 'Hidden', type: 'normal' }
    }),
  }
}
