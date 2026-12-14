import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Server, Socket } from 'socket.io'
import { registerGamePresence } from './gamePresence'
import { createGameState, getGameState, removeGameState } from '../game/state/gameState'
import type { GameState } from '../types/game'

const emit = vi.fn()
const sockets = new Map()
const channel = { emit, except: () => ({ emit }) }
// Minimal Socket.IO harness: only presence-facing public methods are exercised.
const io = { to: () => channel, sockets: { sockets } } as unknown as Server
function client(id: string, userId: string, gameId: string | undefined = 'presence') {
  const handlers = new Map<string, (data?: { gameId?: string }) => void>()
  const socket = { id, data: { user: { sub: userId } }, handshake: { query: { gameId } },
    rooms: new Set(['game:presence']), on: (event: string, callback: (data?: { gameId?: string }) => void) => handlers.set(event, callback) }
  sockets.set(id, socket)
  registerGamePresence(io, socket as unknown as Socket)
  return { trigger: (event: string, data?: { gameId?: string }) => handlers.get(event)?.(data) }
}
beforeEach(() => {
  vi.useFakeTimers()
  sockets.clear(); emit.mockClear()
  const state: GameState = { gameId: 'presence', roomId: 'r', mode: 'classic', round: 1, totalRounds: null,
    phase: 'roundActive', turnPhase: 'awaitingPlay', status: 'active', currentTurnPlayerId: 'a',
    turnOrder: ['a', 'b'], isClockwise: true,
    players: ['a', 'b'].map(userId => ({ userId, username: userId, cardCount: 3, status: 'active', class: 'wall',
      previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false, cardValueSum: 12, cumulativeScore: 0 })),
    playerHands: {}, market: [], discardPile: [], activeCard: null, declaredSuit: null, activeRules: [],
    lastChaoticRound: 0, reactionWindow: null, comboChainLength: 0, lastPlayedCard: null, timerSeconds: null, winnerId: null }
  createGameState(state)
})
afterEach(() => { removeGameState('presence'); vi.clearAllTimers(); vi.useRealTimers() })
it('notifies remaining players without changing status, cards or turn', () => {
  const a = client('one', 'a')
  a.trigger('disconnecting')
  expect(emit).toHaveBeenCalledWith('player:disconnected', { gameId: 'presence', playerId: 'a' })
  expect(getGameState('presence')?.players[0]).toMatchObject({ connected: false, status: 'active', cardCount: 3 })
  expect(getGameState('presence')?.currentTurnPlayerId).toBe('a')
})
it('does not announce a disconnect when another tab still occupies that game', () => {
  const a = client('one', 'a'); client('two', 'a')
  a.trigger('disconnecting')
  expect(emit).not.toHaveBeenCalled()
})
it('does not announce spectators leaving', () => {
  client('watch', 'spectator').trigger('disconnecting')
  expect(emit).not.toHaveBeenCalled()
})
it('announces a reconnect once and restores informational presence', () => {
  client('one', 'a').trigger('disconnecting'); sockets.delete('one'); emit.mockClear()
  const a = client('two', 'a')
  a.trigger('game:state:request', { gameId: 'presence' })
  expect(emit).toHaveBeenCalledTimes(1)
  expect(emit).toHaveBeenCalledWith('player:reconnected', { gameId: 'presence', userId: 'a' })
  expect(getGameState('presence')?.players[0].connected).toBe(true)
})
it('tracks a reused lobby socket after game entry', () => {
  const a = client('one', 'a', '')
  a.trigger('game:state:request', { gameId: 'presence' })
  a.trigger('disconnecting')
  expect(emit).toHaveBeenCalledWith('player:disconnected', { gameId: 'presence', playerId: 'a' })
})
it('ignores malformed joins and finished games', () => {
  const a = client('one', 'spectator')
  a.trigger('game:join'); a.trigger('game:join', { gameId: 'unknown' }); a.trigger('disconnecting')
  expect(emit).not.toHaveBeenCalled()
})
