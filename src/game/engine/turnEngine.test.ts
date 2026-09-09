import { describe, expect, it } from 'vitest'
import { canTakeCardAction, getNextActivePlayerId, getTurnAfterAction } from './turnEngine'
import type { GameState } from '../../types/game'

const state = (overrides: Partial<GameState> = {}): GameState => ({
  gameId: 'g', roomId: 'r', mode: 'classic', round: 1, totalRounds: null, phase: 'roundActive', turnPhase: 'turnStart', status: 'active', currentTurnPlayerId: 'a', turnOrder: ['a', 'b', 'c'], isClockwise: true,
  players: ['a', 'b', 'c'].map((userId) => ({ userId, username: userId, cardCount: 5, status: 'active', class: null, previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false, cardValueSum: 10, cumulativeScore: 0 })),
  playerHands: {}, market: [], discardPile: [], activeCard: null, declaredSuit: null, activeRules: [], lastChaoticRound: 0, reactionWindow: null, comboChainLength: 0, lastPlayedCard: null, timerSeconds: null, winnerId: null,
  ...overrides,
})

describe('turnEngine', () => {
  it('advances exactly once after a draw or play action', () => {
    expect(getTurnAfterAction(state(), 'a')).toEqual({ currentTurnPlayerId: 'b', turnPhase: 'turnStart' })
    expect(getTurnAfterAction(state({ isClockwise: false }), 'a').currentTurnPlayerId).toBe('c')
  })
  it('skips eliminated players', () => {
    const players = state().players.map((p) => p.userId === 'b' ? { ...p, status: 'eliminated' as const } : p)
    expect(getNextActivePlayerId(state({ players }), 'a')).toBe('c')
  })
  it('blocks card actions during reactions and outside the round', () => {
    expect(canTakeCardAction(state({ turnPhase: 'reactionWindow' })).valid).toBe(false)
    expect(canTakeCardAction(state({ phase: 'classSelection' })).valid).toBe(false)
    expect(canTakeCardAction(state()).valid).toBe(true)
  })
})
