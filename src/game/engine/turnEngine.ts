import type { GameState, TurnPhase } from '../../types/game'

export function getNextActivePlayerId(state: GameState, currentUserId: string): string {
  const activeOrder = state.turnOrder.filter((id) => state.players.some((player) => player.userId === id && player.status === 'active'))
  if (activeOrder.length === 0) return currentUserId
  const currentIndex = activeOrder.indexOf(currentUserId)
  if (currentIndex < 0) return activeOrder[0]
  const delta = state.isClockwise ? 1 : -1
  return activeOrder[(currentIndex + delta + activeOrder.length) % activeOrder.length]
}

export function getTurnAfterAction(state: GameState, currentUserId: string): { currentTurnPlayerId: string; turnPhase: TurnPhase } {
  return { currentTurnPlayerId: getNextActivePlayerId(state, currentUserId), turnPhase: 'turnStart' }
}

export function canTakeCardAction(state: GameState): { valid: boolean; reason?: string } {
  if (state.phase !== 'roundActive' && state.phase !== 'shop') return { valid: false, reason: 'The round is not accepting card actions.' }
  if (state.turnPhase === 'reactionWindow') return { valid: false, reason: 'Resolve the reaction window first.' }
  return { valid: true }
}
