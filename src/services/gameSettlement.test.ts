import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import { handleCardPlay, handleCardDraw } from './gameService'
import { createGameState, getGameState, removeGameState } from '../game/state/gameState'
import { resolveRoundEnd } from './roundService'
import { eventBus } from './eventBus'
import type { GameState } from '../types/game'
const persistence=vi.hoisted(()=>({writes:[] as unknown[],rewards:vi.fn()}))
vi.mock('../db/index',()=>({db:{
  insert:()=>({values:(data:unknown)=>{persistence.writes.push(data);return {returning:async()=>[{id:'round-id'}],then:(resolve:(v:unknown)=>void)=>resolve([])}}}),
  update:()=>({set:()=>({where:async()=>[]})}),
}}))
vi.mock('./xpService',async original=>({...await original<typeof import('./xpService')>(),applyXPAndCoinsToUser:persistence.rewards}))
const c={id:'last',suit:'Circle' as const,number:3,type:'normal' as const}
function setup(round=1):GameState{
  const s:GameState={gameId:'settle',roomId:'r',mode:'progression',round,totalRounds:3,phase:'roundActive',turnPhase:'awaitingPlay',status:'active',currentTurnPlayerId:'a',turnOrder:['a','b'],isClockwise:true,
    players:['a','b'].map(userId=>({userId,username:userId,cardCount:1,status:'active',class:'wall',previousClass:null,abilityUsed:false,activeShield:false,comboBoostActive:false,cardValueSum:userId==='a'?3:8,cumulativeScore:userId==='a'?5:12})),
    playerHands:{a:[c],b:[{...c,id:'b',number:8}]},market:[],discardPile:[{...c,id:'top'}],activeCard:c,declaredSuit:null,activeRules:[],lastChaoticRound:0,reactionWindow:null,comboChainLength:0,lastPlayedCard:null,timerSeconds:null,winnerId:null}
  createGameState(s);return s
}
beforeEach(()=>{persistence.writes.length=0;persistence.rewards.mockClear()})
afterEach(()=>removeGameState('settle'))
it('settles a check-up through the real card-play entry point, saving totals and rewards once',async()=>{
  setup()
  await handleCardPlay('settle','a','last')
  expect(getGameState('settle')?.players.map(p=>p.cumulativeScore)).toEqual([5,20])
  expect(persistence.writes).toHaveLength(3)
  expect(persistence.rewards).toHaveBeenCalledTimes(2)
  await resolveRoundEnd('settle','a')
  expect(persistence.writes).toHaveLength(3)
  expect(getGameState('settle')?.players.map(p=>p.cumulativeScore)).toEqual([5,20])
})
it('settles an exhausted market instead of only marking the round ended',async()=>{
  setup()
  await handleCardDraw('settle','a')
  expect(getGameState('settle')?.players.map(p=>p.cumulativeScore)).toEqual([8,20])
  expect(persistence.writes).toHaveLength(3)
})
it('chooses the final winner from authoritative accumulated scores',async()=>{
  setup(3)
  await handleCardPlay('settle','a','last')
  expect(getGameState('settle')?.phase).toBe('gameEnded')
  expect(getGameState('settle')?.winnerId).toBe('a')
  expect(getGameState('settle')?.players.map(p=>p.cumulativeScore)).toEqual([5,20])
})
it('does not persist or award twice when resolution requests overlap',async()=>{
  setup()
  await Promise.all([resolveRoundEnd('settle',null),resolveRoundEnd('settle',null)])
  expect(persistence.writes).toHaveLength(3)
  expect(persistence.rewards).toHaveBeenCalledTimes(2)
  expect(getGameState('settle')?.players.map(p=>p.cumulativeScore)).toEqual([8,20])
})
it('publishes the existing per-user reward event only after persistence succeeds',async()=>{
  setup()
  const publish=vi.spyOn(eventBus,'emit')
  await handleCardPlay('settle','a','last')
  expect(publish).toHaveBeenCalledWith('round:xp:awarded',{gameId:'settle',userId:'a',xp:100,coins:50})
  expect(publish).toHaveBeenCalledWith('round:xp:awarded',{gameId:'settle',userId:'b',xp:60,coins:20})
  publish.mockRestore()
})
