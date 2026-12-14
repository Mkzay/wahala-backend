import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Server, Socket } from 'socket.io'
import { registerGamePresence } from './gamePresence'
import { leaveGame } from '../services/gameDepartureService'
import { createGameState, getGameState, removeGameState, updateGameState } from '../game/state/gameState'
import type { GameState } from '../types/game'

const persistence = vi.hoisted(() => ({ rewards: vi.fn() }))
vi.mock('../db/index', () => ({ db: {
  update: () => ({ set: () => ({ where: async () => [] }) }),
  insert: () => ({ values: () => ({ returning: async () => [{ id: 'round' }], then: (resolve: (rows: unknown[]) => void) => resolve([]) }) }),
} }))
vi.mock('../services/xpService', async original => ({ ...await original<typeof import('../services/xpService')>(), applyXPAndCoinsToUser: persistence.rewards }))
const emit = vi.fn()
const sockets = new Map()
const io = { to: () => ({ emit, except: () => ({ emit }) }), sockets: { sockets } } as unknown as Server
function client(id: string, userId: string) {
  const handlers = new Map<string, () => void>()
  const socket = { id, data: { user: { sub: userId } }, handshake: { query: { gameId: 'grace' } }, rooms: new Set(['game:grace']),
    on: (event: string, handler: () => void) => handlers.set(event, handler) }
  sockets.set(id, socket); registerGamePresence(io, socket as unknown as Socket)
  return { disconnect: () => { handlers.get('disconnecting')?.(); sockets.delete(id) } }
}
function setup(count = 2) {
  const ids = ['a', 'b', 'c'].slice(0, count)
  const card = { id: 'top', suit: 'Circle' as const, number: 3, type: 'normal' as const }
  const state: GameState = { gameId:'grace',roomId:'r',mode:'classic',round:1,totalRounds:null,phase:'roundActive',turnPhase:'turnStart',
    status:'active',currentTurnPlayerId:'a',turnOrder:ids,isClockwise:true,
    players:ids.map(userId=>({userId,username:userId,connected:true,status:'active',cardCount:2,class:'wall',previousClass:null,
      abilityUsed:false,activeShield:false,comboBoostActive:false,cardValueSum:6,cumulativeScore:0})),
    playerHands:Object.fromEntries(ids.map(id=>[id,[{...card,id:id+'1'},{...card,id:id+'2'}]])),market:[card],discardPile:[card],activeCard:card,
    declaredSuit:null,activeRules:[],lastChaoticRound:0,reactionWindow:null,comboChainLength:0,lastPlayedCard:null,timerSeconds:null,winnerId:null }
  createGameState(state)
}
beforeEach(()=>{ vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-14T12:00:00Z')); sockets.clear(); emit.mockClear(); persistence.rewards.mockReset(); setup() })
afterEach(()=>{ removeGameState('grace'); vi.clearAllTimers(); vi.useRealTimers() })

it('keeps the seat for 59,999ms, then forfeits at the full 60-second deadline', async()=>{
  client('one','a').disconnect()
  await vi.advanceTimersByTimeAsync(59999)
  expect(getGameState('grace')?.players[0].status).toBe('active')
  await vi.advanceTimersByTimeAsync(1)
  expect(getGameState('grace')).toMatchObject({status:'finished',winnerId:'b',endReason:'last_player_remaining'})
})
it('cancels forfeiture when the player reconnects in time', async()=>{
  client('one','a').disconnect()
  await vi.advanceTimersByTimeAsync(59000)
  client('two','a')
  await vi.advanceTimersByTimeAsync(61000)
  expect(getGameState('grace')).toMatchObject({status:'active',winnerId:null})
  expect(getGameState('grace')?.players[0]).toMatchObject({status:'active',connected:true,reconnectUntilMs:null})
})
it('starts a fresh full window after a successful reconnect and later disconnect', async()=>{
  client('one','a').disconnect(); await vi.advanceTimersByTimeAsync(30000)
  const second=client('two','a'); await vi.advanceTimersByTimeAsync(1000); second.disconnect()
  await vi.advanceTimersByTimeAsync(59999)
  expect(getGameState('grace')?.status).toBe('active')
  await vi.advanceTimersByTimeAsync(1)
  expect(getGameState('grace')?.winnerId).toBe('b')
})
it('does not start the deadline until the player’s last game tab disconnects', async()=>{
  const one=client('one','a'),two=client('two','a')
  one.disconnect(); await vi.advanceTimersByTimeAsync(60000)
  expect(getGameState('grace')?.players[0].connected).toBe(true)
  two.disconnect(); await vi.advanceTimersByTimeAsync(60000)
  expect(getGameState('grace')?.winnerId).toBe('b')
})
it('lets the two remaining players continue after an expired three-player disconnect', async()=>{
  setup(3); client('one','a').disconnect(); await vi.advanceTimersByTimeAsync(60000)
  expect(getGameState('grace')).toMatchObject({status:'active',currentTurnPlayerId:'b'})
  expect(getGameState('grace')?.players[0]).toMatchObject({hasLeft:true,status:'eliminated'})
})
it('never forfeits spectators or alters a match that already finished', async()=>{
  client('watch','viewer').disconnect(); client('one','a').disconnect()
  updateGameState('grace',{status:'finished',phase:'gameEnded',winnerId:'a'})
  await vi.advanceTimersByTimeAsync(120000)
  expect(getGameState('grace')?.winnerId).toBe('a')
  expect(persistence.rewards).not.toHaveBeenCalled()
})
it('cannot reward a second victory after an explicit Leave during the grace window', async()=>{
  client('one','a').disconnect(); await leaveGame('grace','a')
  await vi.advanceTimersByTimeAsync(120000)
  expect(persistence.rewards).toHaveBeenCalledTimes(1)
})
it('does not revive a seat when a reconnect arrives at or after the deadline', async()=>{
  client('one','a').disconnect()
  vi.setSystemTime(new Date('2026-12-14T12:01:00Z'))
  client('late','a')
  await vi.advanceTimersByTimeAsync(60000)
  expect(getGameState('grace')?.players[0]).toMatchObject({hasLeft:true,status:'eliminated'})
})
it('declares no winner when everyone’s reconnect deadline expires together', async()=>{
  client('one','a').disconnect(); client('two','b').disconnect()
  await vi.advanceTimersByTimeAsync(60000)
  expect(getGameState('grace')).toMatchObject({status:'finished',winnerId:null,endReason:'all_players_left'})
})
