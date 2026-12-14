import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { leaveRoom } from './roomService'
import { resolveRoundEnd, startNewRound } from './roundService'
import { handleClassSelection, handleCardDraw, handleAbilityUse, handleRuleProposal } from './gameService'
import { RULE_POOL } from '../game/constants/rules'
import { createGameState, getGameState, removeGameState, updateGameState } from '../game/state/gameState'
import { cancelTurnTimer, cancelReactionTimer } from '../game/engine/timerEngine'
import type { GameState } from '../types/game'

const roomId = '6502c913-124c-4a27-aabe-59ddedfd8a02'
const persistence = vi.hoisted(() => ({ updates: [] as Array<Record<string, unknown>>, rewards: vi.fn(), gate: null as Promise<void> | null }))
vi.mock('../db/index', () => ({ db: {
  select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: '6502c913-124c-4a27-aabe-59ddedfd8a02', hostId: 'a', status: 'in_progress' }] }) }) }),
  delete: () => ({ where: async () => [] }),
  update: () => ({ set: (value: Record<string, unknown>) => { persistence.updates.push(value); return { where: async () => { await persistence.gate; return [] } } } }),
  insert: () => ({ values: () => ({ returning: async () => [{ id: 'round' }], then: (resolve: (value: unknown[]) => void) => resolve([]) }) }),
} }))
vi.mock('./xpService', async original => ({ ...await original<typeof import('./xpService')>(), applyXPAndCoinsToUser: persistence.rewards }))

function setup(count = 2, mode: 'classic' | 'progression' = 'classic'): GameState {
  const ids = ['a', 'b', 'c'].slice(0, count)
  const card = { id: 'top', suit: 'Circle' as const, number: 3, type: 'normal' as const }
  const state: GameState = { gameId: 'departure', roomId, mode, round: 1, totalRounds: mode === 'progression' ? 3 : null,
    phase: 'roundActive', turnPhase: 'turnStart', status: 'active', currentTurnPlayerId: 'a', turnOrder: ids,
    isClockwise: true, players: ids.map(userId => ({ userId, username: userId, connected: true, cardCount: 2, status: 'active',
      class: 'wall', previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
      cardValueSum: 6, cumulativeScore: userId === 'a' ? 0 : 50 })),
    playerHands: Object.fromEntries(ids.map(id => [id, [{ ...card, id: id+'1' }, { ...card, id: id+'2' }]])),
    market: [{ ...card, id: 'market' }], discardPile: [card], activeCard: card, declaredSuit: null, activeRules: [],
    lastChaoticRound: 0, reactionWindow: null, comboChainLength: 0, lastPlayedCard: null, timerSeconds: null, winnerId: null }
  createGameState(state); return state
}
beforeEach(() => { persistence.updates.length = 0; persistence.rewards.mockReset(); persistence.gate = null })
afterEach(() => { cancelTurnTimer('departure'); cancelReactionTimer('departure'); removeGameState('departure') })

it.each(['classic', 'progression'] as const)('awards the sole remaining player victory in %s when their opponent leaves', async mode => {
  setup(2, mode)
  await leaveRoom(roomId, 'a')
  expect(getGameState('departure')).toMatchObject({ status: 'finished', phase: 'gameEnded', winnerId: 'b' })
  expect(getGameState('departure')?.players[0].status).toBe('eliminated')
  expect(persistence.updates).toContainEqual(expect.objectContaining({ status: 'finished', winnerId: 'b' }))
})
it('keeps two players playing when a host leaves a three-player match', async () => {
  setup(3)
  await leaveRoom(roomId, 'a')
  expect(getGameState('departure')).toMatchObject({ status: 'active', phase: 'roundActive', currentTurnPlayerId: 'b' })
  expect(getGameState('departure')?.players.filter(p => p.status === 'active').map(p => p.userId)).toEqual(['b', 'c'])
  expect(persistence.updates).not.toContainEqual({ status: 'disbanded' })
})
it('does not move the turn when a different player leaves', async () => {
  setup(3)
  await leaveRoom(roomId, 'b')
  expect(getGameState('departure')?.currentTurnPlayerId).toBe('a')
  await handleCardDraw('departure', 'a')
  expect(getGameState('departure')?.currentTurnPlayerId).toBe('c')
})
it('preserves counterclockwise turn order on departure', async () => {
  setup(3); updateGameState('departure', { currentTurnPlayerId: 'b', isClockwise: false })
  await leaveRoom(roomId, 'b')
  expect(getGameState('departure')?.currentTurnPlayerId).toBe('a')
})
it('clears a departing target’s pending reaction instead of hanging the match', async () => {
  setup(3); updateGameState('departure', { turnPhase: 'reactionWindow', currentTurnPlayerId: 'b', pendingPenalty: 3,
    reactionWindow: { targetUserId: 'b', attackerUserId: 'a', penaltyAmount: 3, penaltyType: 'pick_3', expiresAtMs: Date.now()+5000 } })
  await leaveRoom(roomId, 'b')
  expect(getGameState('departure')).toMatchObject({ reactionWindow: null, pendingPenalty: 0, currentTurnPlayerId: 'c', turnPhase: 'turnStart' })
})
it('does not reward the winner twice on repeated or concurrent leave requests', async () => {
  setup()
  await Promise.all([leaveRoom(roomId, 'a'), leaveRoom(roomId, 'a')])
  expect(getGameState('departure')?.winnerId).toBe('b')
  expect(persistence.rewards).toHaveBeenCalledTimes(1)
})
it('continues class selection without waiting for the departed player', async () => {
  setup(3); updateGameState('departure', { phase: 'classSelection', players: getGameState('departure')!.players.map(p => ({ ...p, class: p.userId === 'a' ? null : 'wall' })) })
  await leaveRoom(roomId, 'a')
  expect(getGameState('departure')?.phase).toBe('roundActive')
})
it('does not let a departed player select a class again', async () => {
  const state = setup(3); updateGameState('departure', { phase: 'classSelection', players: state.players.map(p => ({ ...p, class: null })) })
  await leaveRoom(roomId, 'a')
  await expect(handleClassSelection('departure', 'a', 'joker')).rejects.toMatchObject({ code: 'FORBIDDEN' })
})
it('never deals a departed player back into a later progression round', async () => {
  setup(3, 'progression')
  await leaveRoom(roomId, 'a')
  updateGameState('departure', { phase: 'roundEnded' })
  await startNewRound('departure')
  expect(getGameState('departure')?.players[0].status).toBe('eliminated')
  expect(getGameState('departure')?.turnOrder).toEqual(['b', 'c'])
})
it('does not name a low-scoring departed player champion in progression', async () => {
  setup(3, 'progression')
  await leaveRoom(roomId, 'a')
  updateGameState('departure', { round: 3 })
  await resolveRoundEnd('departure', 'b')
  expect(getGameState('departure')?.winnerId).toBe('b')
})
it('rejects a nonparticipant trying to forfeit another table', async () => {
  setup()
  await expect(leaveRoom(roomId, 'stranger')).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(getGameState('departure')?.status).toBe('active')
})
it('locks a sole-survivor result before slow database writes can allow another card action', async () => {
  setup()
  let release!:()=>void
  persistence.gate = new Promise<void>(resolve => { release = resolve })
  const leaving = leaveRoom(roomId, 'a')
  await vi.waitFor(()=>expect(persistence.updates.length).toBeGreaterThan(0))
  try { expect(getGameState('departure')?.phase).toBe('gameEnded') }
  finally { release(); await leaving }
})
it('rejects powers from a player who has left, even if their old socket is still open', async () => {
  setup(3)
  await leaveRoom(roomId, 'a')
  await expect(handleAbilityUse('departure', 'a', 'block')).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(getGameState('departure')?.players[0].activeShield).toBe(false)
})
it('rejects rule proposals from a player who has left', async () => {
  setup(3)
  await leaveRoom(roomId, 'a')
  await expect(handleRuleProposal('departure', 'a', RULE_POOL[0].id)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  expect(getGameState('departure')?.activeRules).toEqual([])
})
