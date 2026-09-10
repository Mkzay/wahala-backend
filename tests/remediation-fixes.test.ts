import { describe, it, expect, beforeEach } from 'vitest'
import type { Card } from '../src/utils/deck'
import type { Suit } from '../src/game/constants/cards'
import type { GameState, GamePlayer, ActiveRuleState } from '../src/types/game'
import {
  createGameState,
  getGameState,
  updatePlayer,
  removeGameState,
  getPlayerHand,
  sanitizeGameStateForUser,
} from '../src/game/state/gameState'
import { calculateCardValueSum } from '../src/game/engine/cardEngine'
import { resolveRoundTender } from '../src/game/engine/tenderEngine'
import {
  handleCardPlay,
  handleCardDraw,
  handleTurnTimeout,
  handleAbilityUse,
  handleReactionResponse,
  handleRuleProposal,
} from '../src/services/gameService'
import { eventBus } from '../src/services/eventBus'

const TEST_GAME_ID = 'test-remediation-game'

function makeCard(number: number, suit: Suit, type: any = 'normal', id?: string): Card {
  return {
    id: id ?? `c-${suit}-${number}-${Math.random().toString(36).substring(2, 6)}`,
    number,
    suit,
    type,
  }
}

function makePlayer(userId: string, username: string, hand: Card[], overrides: Partial<GamePlayer> = {}): GamePlayer {
  return {
    userId,
    username,
    cardCount: hand.length,
    status: 'active',
    class: null,
    previousClass: null,
    abilityUsed: false,
    activeShield: false,
    comboBoostActive: false,
    holdGroundActive: false,
    strikerDoubleDown: false,
    relentlessActive: false,
    mastermindComboBoost: false,
    cardValueSum: calculateCardValueSum(hand),
    cumulativeScore: 0,
    ...overrides,
  }
}

function setupTestGame(players: GamePlayer[], playerHands: Record<string, Card[]>, activeCard: Card, market: Card[] = []): GameState {
  const state: GameState = {
    gameId: TEST_GAME_ID,
    roomId: 'test-room',
    mode: 'classic',
    round: 1,
    totalRounds: null,
    phase: 'roundActive',
    turnPhase: 'turnStart',
    status: 'active',
    currentTurnPlayerId: players[0].userId,
    turnOrder: players.map((p) => p.userId),
    isClockwise: true,
    players,
    playerHands,
    market,
    discardPile: [activeCard],
    activeCard,
    declaredSuit: null,
    activeRules: [],
    lastChaoticRound: 0,
    timerSeconds: null,
    reactionWindow: null,
    pendingPenalty: 0,
    pendingPenaltyType: null,
    comboChainLength: 0,
    lastPlayedCard: null,
    winnerId: null,
  }
  createGameState(state)
  return state
}

describe('Wahala Backend Remediation Fixes', () => {
  beforeEach(() => {
    removeGameState(TEST_GAME_ID)
  })

  describe('Fix 1: Card Scoring Normalization & Power Cards', () => {
    it('normalizes tender values: power cards (>= 20) score exactly 20', () => {
      const cards: Card[] = [
        makeCard(5, 'Circle'),
        makeCard(20, 'Wild', 'whot'),
        makeCard(50, 'Wild', 'power_mirror'),
        makeCard(51, 'Wild', 'power_chaos_swap'),
        makeCard(52, 'Wild', 'power_time_freeze'),
        makeCard(53, 'Wild', 'power_target_lock'),
      ]

      // 5 + 20 + 20 + 20 + 20 + 20 = 105
      expect(calculateCardValueSum(cards)).toBe(105)
    })

    it('executes power_time_freeze: gives user an immediate extra turn (nextPlayerId = userId)', async () => {
      const timeFreezeCard = makeCard(52, 'Wild', 'power_time_freeze', 'c-freeze')
      const p1Hand = [timeFreezeCard, makeCard(3, 'Circle')]
      const p2Hand = [makeCard(4, 'Cross')]

      const p1 = makePlayer('p1', 'Alice', p1Hand)
      const p2 = makePlayer('p2', 'Bob', p2Hand)

      setupTestGame([p1, p2], { p1: p1Hand, p2: p2Hand }, makeCard(7, 'Circle'))

      const result = await handleCardPlay(TEST_GAME_ID, 'p1', 'c-freeze')
      expect(result.nextPlayerId).toBe('p1')

      const updatedState = getGameState(TEST_GAME_ID)!
      expect(updatedState.currentTurnPlayerId).toBe('p1')
    })

    it('executes power_chaos_swap: swaps hands, card counts, and value sums between user and target', async () => {
      const swapCard = makeCard(51, 'Wild', 'power_chaos_swap', 'c-swap')
      const p1Hand = [swapCard, makeCard(1, 'Circle')]
      const p2Hand = [makeCard(7, 'Cross'), makeCard(10, 'Square'), makeCard(12, 'Star')]

      const p1 = makePlayer('p1', 'Alice', p1Hand)
      const p2 = makePlayer('p2', 'Bob', p2Hand)

      setupTestGame([p1, p2], { p1: p1Hand, p2: p2Hand }, makeCard(7, 'Circle'))

      await handleCardPlay(TEST_GAME_ID, 'p1', 'c-swap', undefined, 'p2')

      const updatedState = getGameState(TEST_GAME_ID)!
      const newP1Hand = getPlayerHand(TEST_GAME_ID, 'p1')
      const newP2Hand = getPlayerHand(TEST_GAME_ID, 'p2')

      // p1 should now have p2's hand (3 cards)
      expect(newP1Hand.map((c) => c.number)).toEqual([7, 10, 12])
      // p2 should now have p1's remaining hand (1 card: number 1)
      expect(newP2Hand.map((c) => c.number)).toEqual([1])

      const p1State = updatedState.players.find((p) => p.userId === 'p1')!
      const p2State = updatedState.players.find((p) => p.userId === 'p2')!
      expect(p1State.cardCount).toBe(3)
      expect(p1State.cardValueSum).toBe(7 + 10 + 12)
      expect(p2State.cardCount).toBe(1)
      expect(p2State.cardValueSum).toBe(1)
    })

    it('executes power_mirror: grants activeShield: true to user', async () => {
      const mirrorCard = makeCard(50, 'Wild', 'power_mirror', 'c-mirror')
      const p1Hand = [mirrorCard, makeCard(3, 'Circle')]
      const p2Hand = [makeCard(4, 'Cross')]

      const p1 = makePlayer('p1', 'Alice', p1Hand, { activeShield: false })
      const p2 = makePlayer('p2', 'Bob', p2Hand)

      setupTestGame([p1, p2], { p1: p1Hand, p2: p2Hand }, makeCard(7, 'Circle'))

      await handleCardPlay(TEST_GAME_ID, 'p1', 'c-mirror')

      const updatedState = getGameState(TEST_GAME_ID)!
      const p1State = updatedState.players.find((p) => p.userId === 'p1')!
      expect(p1State.activeShield).toBe(true)
    })

    it('executes power_target_lock: forces next turn to targetUserId', async () => {
      const targetLockCard = makeCard(53, 'Wild', 'power_target_lock', 'c-lock')
      const p1Hand = [targetLockCard, makeCard(3, 'Circle')]
      const p2Hand = [makeCard(4, 'Cross')]
      const p3Hand = [makeCard(8, 'Triangle')]

      const p1 = makePlayer('p1', 'Alice', p1Hand)
      const p2 = makePlayer('p2', 'Bob', p2Hand)
      const p3 = makePlayer('p3', 'Charlie', p3Hand)

      setupTestGame([p1, p2, p3], { p1: p1Hand, p2: p2Hand, p3: p3Hand }, makeCard(7, 'Circle'))

      const result = await handleCardPlay(TEST_GAME_ID, 'p1', 'c-lock', undefined, 'p3')
      expect(result.nextPlayerId).toBe('p3')

      const updatedState = getGameState(TEST_GAME_ID)!
      expect(updatedState.currentTurnPlayerId).toBe('p3')
    })

    it('falls back safely when power_target_lock target is invalid or eliminated', async () => {
      const targetLockCard = makeCard(53, 'Wild', 'power_target_lock', 'c-lock2')
      const p1Hand = [targetLockCard, makeCard(3, 'Circle')]
      const p2Hand = [makeCard(4, 'Cross')]

      const p1 = makePlayer('p1', 'Alice', p1Hand)
      const p2 = makePlayer('p2', 'Bob', p2Hand)

      setupTestGame([p1, p2], { p1: p1Hand, p2: p2Hand }, makeCard(7, 'Circle'))

      // Target 'p999' does not exist; should fall back to next active player 'p2'
      const result = await handleCardPlay(TEST_GAME_ID, 'p1', 'c-lock2', undefined, 'p999')
      expect(result.nextPlayerId).toBe('p2')
      expect(getGameState(TEST_GAME_ID)!.currentTurnPlayerId).toBe('p2')
    })

    it('falls back safely when power_chaos_swap targets self', async () => {
      const swapCard = makeCard(51, 'Wild', 'power_chaos_swap', 'c-swap-self')
      const p1Hand = [swapCard, makeCard(1, 'Circle')]
      const p2Hand = [makeCard(7, 'Cross'), makeCard(10, 'Square')]

      const p1 = makePlayer('p1', 'Alice', p1Hand)
      const p2 = makePlayer('p2', 'Bob', p2Hand)

      setupTestGame([p1, p2], { p1: p1Hand, p2: p2Hand }, makeCard(7, 'Circle'))

      // Passing self as target should swap with nextPlayerId ('p2') instead of self
      await handleCardPlay(TEST_GAME_ID, 'p1', 'c-swap-self', undefined, 'p1')

      const newP1Hand = getPlayerHand(TEST_GAME_ID, 'p1')
      const newP2Hand = getPlayerHand(TEST_GAME_ID, 'p2')
      expect(newP1Hand.map((c) => c.number)).toEqual([7, 10])
      expect(newP2Hand.map((c) => c.number)).toEqual([1])
    })
  })

  describe('Fix 2: Ability Dispatch & Reaction Exploit Protection', () => {
    it('dispatches abilities correctly via getAbility and switches on ability.id', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(5, 'Circle', 'normal', 'card-1')], { class: 'wall' })
      const p2 = makePlayer('p2', 'Bob', [makeCard(7, 'Cross')], { class: 'striker' })
      const p3 = makePlayer('p3', 'Charlie', [makeCard(2, 'Triangle')], { class: 'joker' })
      const p4 = makePlayer('p4', 'Diana', [makeCard(10, 'Square')], { class: 'mastermind' })

      const market = [makeCard(14, 'Star', 'general_market', 'market-top')]
      setupTestGame([p1, p2, p3, p4], {
        p1: [makeCard(5, 'Circle', 'normal', 'card-1')],
        p2: [makeCard(7, 'Cross')],
        p3: [makeCard(2, 'Triangle')],
        p4: [makeCard(10, 'Square')],
      }, makeCard(7, 'Circle'), market)

      // 1. Wall: block -> activeShield
      await handleAbilityUse(TEST_GAME_ID, 'p1', 'block')
      expect(getGameState(TEST_GAME_ID)!.players.find((p) => p.userId === 'p1')!.activeShield).toBe(true)

      // Reset ability used for testing next abilities
      updatePlayer(TEST_GAME_ID, 'p1', { abilityUsed: false })

      // 2. Wall: hold_ground -> holdGroundActive
      await handleAbilityUse(TEST_GAME_ID, 'p1', 'hold_ground')
      expect(getGameState(TEST_GAME_ID)!.players.find((p) => p.userId === 'p1')!.holdGroundActive).toBe(true)

      // 3. Striker: double_down -> strikerDoubleDown (without setting comboBoostActive)
      await handleAbilityUse(TEST_GAME_ID, 'p2', 'double_down')
      const p2State = getGameState(TEST_GAME_ID)!.players.find((p) => p.userId === 'p2')!
      expect(p2State.strikerDoubleDown).toBe(true)
      expect(p2State.comboBoostActive).toBe(false)

      // Reset ability used
      updatePlayer(TEST_GAME_ID, 'p2', { abilityUsed: false })

      // 4. Striker: relentless -> relentlessActive
      await handleAbilityUse(TEST_GAME_ID, 'p2', 'relentless')
      expect(getGameState(TEST_GAME_ID)!.players.find((p) => p.userId === 'p2')!.relentlessActive).toBe(true)

      // 5. Mastermind: perfect_setup -> swaps 1 card with market card
      await handleAbilityUse(TEST_GAME_ID, 'p4', 'perfect_setup')
      const p4Hand = getPlayerHand(TEST_GAME_ID, 'p4')
      expect(p4Hand[0].id).toBe('market-top')

      // Reset ability used
      updatePlayer(TEST_GAME_ID, 'p4', { abilityUsed: false })

      // 6. Mastermind: combo_boost -> mastermindComboBoost
      await handleAbilityUse(TEST_GAME_ID, 'p4', 'combo_boost')
      expect(getGameState(TEST_GAME_ID)!.players.find((p) => p.userId === 'p4')!.mastermindComboBoost).toBe(true)

      // 7. Joker: mirror_play -> activeShield
      await handleAbilityUse(TEST_GAME_ID, 'p3', 'mirror_play')
      expect(getGameState(TEST_GAME_ID)!.players.find((p) => p.userId === 'p3')!.activeShield).toBe(true)

      // Reset ability used
      updatePlayer(TEST_GAME_ID, 'p3', { abilityUsed: false })

      // 8. Joker: rule_twist -> declaredSuit
      await handleAbilityUse(TEST_GAME_ID, 'p3', 'rule_twist', 'Triangle')
      expect(getGameState(TEST_GAME_ID)!.declaredSuit).toBe('Triangle')

      // Reset ability used
      updatePlayer(TEST_GAME_ID, 'p4', { abilityUsed: false })

      // 9. Mastermind: mind_read -> exposedHandsTo
      await handleAbilityUse(TEST_GAME_ID, 'p4', 'mind_read', 'p1')
      const p4State = getGameState(TEST_GAME_ID)!
      expect(p4State.exposedHandsTo?.['p4']).toContain('p1')

      // Verify sanitizeGameStateForUser exposes p1's hand to p4 and reveals top market card
      const sanitizedForP4 = sanitizeGameStateForUser(p4State, 'p4')
      expect(sanitizedForP4.playerHands['p1'][0].id).toBe('card-1')
      expect(sanitizedForP4.market[0].id).not.toBe('hidden')
      expect(sanitizedForP4.market[0].id).toBe(p4State.market[0].id)

      // Verify sanitizeGameStateForUser still hides p1's hand from p2
      const sanitizedForP2 = sanitizeGameStateForUser(p4State, 'p2')
      expect(sanitizedForP2.playerHands['p1'][0].id).toBe('hidden')
      expect(sanitizedForP2.market[0].id).toBe('hidden')
    }, 15000)

    it('prevents reaction exploit: non-Joker (Wall with active shield) cannot reflect, forced to absorb and shield cleared', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(2, 'Circle', 'pick_2', 'p1-pick2'), makeCard(9, 'Square')], { class: 'striker' })
      const p2 = makePlayer('p2', 'Bob', [makeCard(8, 'Circle')], { class: 'wall', activeShield: true })

      setupTestGame([p1, p2], {
        p1: [makeCard(2, 'Circle', 'pick_2', 'p1-pick2'), makeCard(9, 'Square')],
        p2: [makeCard(8, 'Circle')],
      }, makeCard(7, 'Circle'))

      // p1 plays pick_2 -> opens reaction window because p2 has activeShield
      const playRes = await handleCardPlay(TEST_GAME_ID, 'p1', 'p1-pick2')
      expect(playRes.reactionWindowOpen).toBe(true)

      // Non-Joker (Wall) maliciously sends 'reflect'
      await handleReactionResponse(TEST_GAME_ID, 'p2', 'reflect')

      const updatedState = getGameState(TEST_GAME_ID)!
      const bob = updatedState.players.find((p) => p.userId === 'p2')!
      // Shield was consumed/cleared to false
      expect(bob.activeShield).toBe(false)
      // Alice was NOT hit by reflected penalty
      const aliceHand = getPlayerHand(TEST_GAME_ID, 'p1')
      expect(aliceHand.length).toBe(1) // only 1 remaining card
    })

    it('allows Joker to reflect penalty during reaction window', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(2, 'Circle', 'pick_2', 'p1-pick2'), makeCard(9, 'Square')], { class: 'striker' })
      const p2 = makePlayer('p2', 'Bob', [makeCard(8, 'Circle')], { class: 'joker', abilityUsed: false })

      const market = [makeCard(3, 'Cross'), makeCard(4, 'Cross')]
      setupTestGame([p1, p2], {
        p1: [makeCard(2, 'Circle', 'pick_2', 'p1-pick2'), makeCard(9, 'Square')],
        p2: [makeCard(8, 'Circle')],
      }, makeCard(7, 'Circle'), market)

      await handleCardPlay(TEST_GAME_ID, 'p1', 'p1-pick2')
      // Joker reflects
      await handleReactionResponse(TEST_GAME_ID, 'p2', 'reflect')

      const updatedState = getGameState(TEST_GAME_ID)!
      const bob = updatedState.players.find((p) => p.userId === 'p2')!
      expect(bob.abilityUsed).toBe(true)
      // Alice was reflected the penalty: drew 2 cards
      const aliceHand = getPlayerHand(TEST_GAME_ID, 'p1')
      expect(aliceHand.length).toBe(1 + 2) // 1 remaining + 2 drawn
    })

    it('resets combat ability flags (strikerDoubleDown, mastermindComboBoost, relentlessActive) after card play', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(5, 'Circle', 'normal', 'p1-c1'), makeCard(9, 'Square')], {
        class: 'striker',
        strikerDoubleDown: true,
        mastermindComboBoost: true,
        relentlessActive: true,
      })
      const p2 = makePlayer('p2', 'Bob', [makeCard(8, 'Circle')])

      setupTestGame([p1, p2], {
        p1: [makeCard(5, 'Circle', 'normal', 'p1-c1'), makeCard(9, 'Square')],
        p2: [makeCard(8, 'Circle')],
      }, makeCard(5, 'Cross'))

      await handleCardPlay(TEST_GAME_ID, 'p1', 'p1-c1')

      const updatedState = getGameState(TEST_GAME_ID)!
      const alice = updatedState.players.find((p) => p.userId === 'p1')!
      expect(alice.strikerDoubleDown).toBe(false)
      expect(alice.mastermindComboBoost).toBe(false)
      expect(alice.relentlessActive).toBe(false)
    })

    it('rejects unauthorized player from responding to another player reaction window', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(2, 'Circle', 'pick_2', 'p1-p2'), makeCard(9, 'Square')], { class: 'striker' })
      const p2 = makePlayer('p2', 'Bob', [makeCard(8, 'Circle')], { class: 'wall', activeShield: true })
      const p3 = makePlayer('p3', 'Charlie', [makeCard(4, 'Square')])

      setupTestGame([p1, p2, p3], {
        p1: [makeCard(2, 'Circle', 'pick_2', 'p1-p2'), makeCard(9, 'Square')],
        p2: [makeCard(8, 'Circle')],
        p3: [makeCard(4, 'Square')],
      }, makeCard(7, 'Circle'))

      await handleCardPlay(TEST_GAME_ID, 'p1', 'p1-p2')
      // p3 tries to respond to p2's reaction window
      await expect(handleReactionResponse(TEST_GAME_ID, 'p3', 'absorb')).rejects.toThrow('Not your reaction window.')
    })

    it('prevents Joker from reflecting if ability was already used', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(2, 'Circle', 'pick_2', 'p1-pick2'), makeCard(9, 'Square')], { class: 'striker' })
      const p2 = makePlayer('p2', 'Bob', [makeCard(8, 'Circle')], { class: 'joker', abilityUsed: true, activeShield: true })

      setupTestGame([p1, p2], {
        p1: [makeCard(2, 'Circle', 'pick_2', 'p1-pick2'), makeCard(9, 'Square')],
        p2: [makeCard(8, 'Circle')],
      }, makeCard(7, 'Circle'))

      await handleCardPlay(TEST_GAME_ID, 'p1', 'p1-pick2')
      // Bob tries to reflect, but has already used ability; must absorb using shield
      await handleReactionResponse(TEST_GAME_ID, 'p2', 'reflect')

      const updatedState = getGameState(TEST_GAME_ID)!
      const bob = updatedState.players.find((p) => p.userId === 'p2')!
      expect(bob.activeShield).toBe(false)
      // Alice's hand was NOT hit with reflected penalty (still has 1 card remaining)
      expect(getPlayerHand(TEST_GAME_ID, 'p1').length).toBe(1)
    })

    it('Wall with holdGroundActive: true halves forced draw penalty in handleCardDraw', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(8, 'Cross')], { class: 'wall', holdGroundActive: true })
      const p2 = makePlayer('p2', 'Bob', [makeCard(3, 'Triangle')])

      const market = [
        makeCard(1, 'Circle', 'normal', 'm1'),
        makeCard(2, 'Circle', 'normal', 'm2'),
        makeCard(3, 'Circle', 'normal', 'm3'),
        makeCard(4, 'Circle', 'normal', 'm4'),
      ]

      const state = setupTestGame([p1, p2], { p1: [makeCard(8, 'Cross')], p2: [makeCard(3, 'Triangle')] }, makeCard(5, 'Cross'), market)
      // Pending penalty of 3 cards (e.g. from pick_3)
      state.pendingPenalty = 3
      state.pendingPenaltyType = 'pick_3'

      await handleCardDraw(TEST_GAME_ID, 'p1')

      // 3 penalty softened to Math.ceil(3/2) = 2 cards drawn
      const aliceHand = getPlayerHand(TEST_GAME_ID, 'p1')
      expect(aliceHand.length).toBe(1 + 2) // 1 initial + 2 drawn
    })

    it('Wall Fortress passive softens incoming forced draw penalty by 1 card when draw >= 2', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(8, 'Cross')], { class: 'wall' })
      const p2 = makePlayer('p2', 'Bob', [makeCard(3, 'Triangle')])

      const market = [
        makeCard(1, 'Circle', 'normal', 'm1'),
        makeCard(2, 'Circle', 'normal', 'm2'),
        makeCard(3, 'Circle', 'normal', 'm3'),
      ]

      const state = setupTestGame([p1, p2], { p1: [makeCard(8, 'Cross')], p2: [makeCard(3, 'Triangle')] }, makeCard(5, 'Cross'), market)
      state.pendingPenalty = 3
      state.pendingPenaltyType = 'pick_3'

      await handleCardDraw(TEST_GAME_ID, 'p1')

      // Fortress softens 3 cards to 3 - 1 = 2 cards drawn
      const aliceHand = getPlayerHand(TEST_GAME_ID, 'p1')
      expect(aliceHand.length).toBe(1 + 2)
    })
  })

  describe('Fix 3: Full Chaos Tender Inversion', () => {
    it('ensures distinct winnerId and loserId under Full Chaos when market is exhausted', () => {
      const fullChaosRule: ActiveRuleState = {
        ruleId: 'full_chaos',
        name: 'Full Chaos',
        description: '',
        tier: 'chaotic',
        activatedRound: 3,
        expiresRound: 4,
      }

      const players: GamePlayer[] = [
        makePlayer('u1', 'Alice', [makeCard(3, 'Circle'), makeCard(2, 'Circle')]), // sum: 5
        makePlayer('u2', 'Bob', [makeCard(10, 'Cross'), makeCard(8, 'Cross')]), // sum: 18
        makePlayer('u3', 'Charlie', []), // sum: 0
      ]

      const res = resolveRoundTender(players, null, 'classic', [fullChaosRule])

      // Winner has highest points (Bob: 18), loser is lowest non-winner (Charlie: 0)
      expect(res.winnerId).toBe('u2')
      expect(res.loserId).toBe('u3')
      expect(res.winnerId).not.toBe(res.loserId)
    })
  })

  describe('Fix 4: Round Progression & State Machine Unlocking', () => {
    it('handleRuleProposal activates rule without prematurely restarting the round', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(5, 'Circle')])
      const p2 = makePlayer('p2', 'Bob', [makeCard(8, 'Circle')])

      setupTestGame([p1, p2], {
        p1: [makeCard(5, 'Circle')],
        p2: [makeCard(8, 'Circle')],
      }, makeCard(5, 'Cross'))

      const stateBefore = getGameState(TEST_GAME_ID)!
      expect(stateBefore.round).toBe(1)
      expect(stateBefore.phase).toBe('roundActive')

      const updated = await handleRuleProposal(TEST_GAME_ID, 'p1', 'double_market')
      // Round must NOT advance to 2 mid-game
      expect(updated.round).toBe(1)
      expect(updated.phase).toBe('roundActive')
      expect(updated.activeRules.some((r) => r.ruleId === 'double_market')).toBe(true)
    })

    it('handleCardDraw returns { type: round_ended, gameEnded } cleanly on market exhaustion instead of throwing 422', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(9, 'Square')])
      const p2 = makePlayer('p2', 'Bob', [makeCard(8, 'Cross')])

      // Empty market
      setupTestGame([p1, p2], {
        p1: [makeCard(9, 'Square')],
        p2: [makeCard(8, 'Cross')],
      }, makeCard(5, 'Circle'), [])

      const roundService = await import('../src/services/roundService')
      const { vi } = await import('vitest')
      const spy = vi.spyOn(roundService, 'resolveRoundEnd').mockResolvedValueOnce({
        resolution: {} as any,
        gameEnded: false,
        winnerId: null,
      })

      const result = await handleCardDraw(TEST_GAME_ID, 'p1')
      expect(result).toEqual({ type: 'round_ended', gameEnded: false })
      expect(spy).toHaveBeenCalled()
      spy.mockRestore()
    })

    it('startNewRound initializes currentTurnPlayerId and turnOrder excluding eliminated players', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(5, 'Circle')], { status: 'active' })
      const p2 = makePlayer('p2', 'Bob', [makeCard(8, 'Circle')], { status: 'eliminated' })
      const p3 = makePlayer('p3', 'Charlie', [makeCard(2, 'Triangle')], { status: 'active' })

      setupTestGame([p1, p2, p3], {
        p1: [makeCard(5, 'Circle')],
        p2: [makeCard(8, 'Circle')],
        p3: [makeCard(2, 'Triangle')],
      }, makeCard(5, 'Cross'))

      const roundService = await import('../src/services/roundService')
      const newState = await roundService.startNewRound(TEST_GAME_ID)
      expect(newState).not.toBeNull()
      expect(newState!.turnOrder).toEqual(['p1', 'p3'])
      expect(newState!.turnOrder).not.toContain('p2')
      expect(newState!.currentTurnPlayerId).toBe('p1')
    })
    it('round:next socket handler advances round and broadcasts sanitized state', async () => {
      const p1 = makePlayer('p1', 'Alice', [makeCard(5, 'Circle')], { status: 'active' })
      const p2 = makePlayer('p2', 'Bob', [makeCard(8, 'Circle')], { status: 'active' })
      const state = setupTestGame([p1, p2], { p1: [makeCard(5, 'Circle')], p2: [makeCard(8, 'Circle')] }, makeCard(5, 'Cross'))
      state.phase = 'roundEnded'

      const { registerGameHandlers } = await import('../src/sockets/handlers/gameHandlers')
      const handlers: Record<string, Function> = {}
      const mockSocket: any = {
        data: { user: { sub: 'p1' } },
        on: (event: string, handler: Function) => {
          handlers[event] = handler
        },
        emit: () => {},
      }
      const emittedTo: Record<string, Record<string, any>> = {}
      const mockIo: any = {
        to: (room: string) => ({
          emit: (evt: string, payload: any) => {
            emittedTo[room] = { ...(emittedTo[room] ?? {}), [evt]: payload }
          },
        }),
      }

      registerGameHandlers(mockIo, mockSocket)
      expect(handlers['round:next']).toBeDefined()

      await handlers['round:next']({ gameId: TEST_GAME_ID })

      const updated = getGameState(TEST_GAME_ID)!
      // Advanced from roundEnded to classSelection (Round 2)
      expect(updated.round).toBe(2)
      expect(updated.phase).toBe('classSelection')
      expect(emittedTo['user:p1']?.['game:stateSnapshot']).toBeDefined()
      expect(emittedTo['user:p2']?.['game:stateSnapshot']).toBeDefined()
    })
  })

  describe('Fix 5: Socket Event Bus Wiring', () => {
    it('verifies round:ended and game:ended events exist in eventBus', () => {
      let roundEndedReceived = false
      let gameEndedReceived = false

      eventBus.on('round:ended', (data) => {
        if (data.gameId === 'test-event-game') roundEndedReceived = true
      })

      eventBus.on('game:ended', (data) => {
        if (data.gameId === 'test-event-game') gameEndedReceived = true
      })

      eventBus.emit('round:ended', { gameId: 'test-event-game', roundNumber: 1, result: {} })
      eventBus.emit('game:ended', { gameId: 'test-event-game', winnerId: 'p1', finalStandings: [] })

      expect(roundEndedReceived).toBe(true)
      expect(gameEndedReceived).toBe(true)
    })

    it('registerSocketHandlers broadcasts round:ended and game:ended to game room and users', async () => {
      const { registerSocketHandlers } = await import('../src/sockets/socketManager')

      const p1 = makePlayer('p1', 'Alice', [makeCard(5, 'Circle')])
      setupTestGame([p1], { p1: [makeCard(5, 'Circle')] }, makeCard(5, 'Cross'))

      const emitted: { room: string; event: string; payload: any }[] = []
      const mockIo: any = {
        to: (room: string) => ({
          to: (subRoom: string) => ({
            to: (subSubRoom: string) => ({
              emit: (event: string, payload: any) => emitted.push({ room: subSubRoom, event, payload }),
            }),
            emit: (event: string, payload: any) => emitted.push({ room: subRoom, event, payload }),
          }),
          emit: (event: string, payload: any) => emitted.push({ room, event, payload }),
        }),
        on: () => {},
      }

      registerSocketHandlers(mockIo)

      const roundResult = { winnerId: 'p1', loserId: null, endCondition: 'market_exhausted' }
      eventBus.emit('round:ended', { gameId: TEST_GAME_ID, roundNumber: 1, result: roundResult })

      // Wait brief tick for async eventBus subscriber
      await new Promise((res) => setTimeout(res, 50))

      const roundEndedMsg = emitted.find((e) => e.event === 'round:ended' && e.room === `game:${TEST_GAME_ID}`)
      expect(roundEndedMsg).toBeDefined()
      expect(roundEndedMsg!.payload.roundNumber).toBe(1)
      expect(roundEndedMsg!.payload.result).toEqual(roundResult)

      eventBus.emit('game:ended', { gameId: TEST_GAME_ID, winnerId: 'p1', finalStandings: [] })
      await new Promise((res) => setTimeout(res, 50))

      const gameEndedMsg = emitted.find((e) => e.event === 'game:ended' && e.room === `game:${TEST_GAME_ID}`)
      expect(gameEndedMsg).toBeDefined()
      expect(gameEndedMsg!.payload.winnerId).toBe('p1')
    })
  })

  describe('Fix 6: Action Cards (1, 2, 5, 8, 14), 2-Player Flow & Turn Timeout Auto-Draw', () => {
    it('Card 1 (Hold On): lets the same player play again immediately in a 2-player match', async () => {
      const card1 = makeCard(1, 'Circle', 'hold_on', 'c1-hold')
      const filler = makeCard(4, 'Circle', 'normal', 'c1-fill')
      const oppFiller = makeCard(7, 'Cross', 'normal', 'c2-fill')
      const active = makeCard(3, 'Circle', 'normal', 'c-active')

      const p1 = makePlayer('user-1', 'Player One', [card1, filler])
      const p2 = makePlayer('user-2', 'Player Two', [oppFiller])
      setupTestGame([p1, p2], { 'user-1': [card1, filler], 'user-2': [oppFiller] }, active)

      const result = await handleCardPlay(TEST_GAME_ID, 'user-1', 'c1-hold')
      expect(result.nextPlayerId).toBe('user-1')

      const state = getGameState(TEST_GAME_ID)!
      expect(state.currentTurnPlayerId).toBe('user-1')
      expect(state.activeCard?.number).toBe(1)
    })

    it('Card 2 (Pick Two): causes opponent in 2-player game to draw 2 and current player plays again', async () => {
      const card2 = makeCard(2, 'Triangle', 'pick_2', 'c2-pick')
      const filler = makeCard(9, 'Triangle', 'normal', 'c1-fill')
      const oppHand = [makeCard(4, 'Square', 'normal', 'opp-1'), makeCard(7, 'Cross', 'normal', 'opp-2')]
      const active = makeCard(6, 'Triangle', 'normal', 'c-active')
      const market = [
        makeCard(3, 'Star', 'normal', 'm-1'),
        makeCard(8, 'Star', 'suspension', 'm-2'),
        makeCard(10, 'Circle', 'normal', 'm-3'),
      ]

      const p1 = makePlayer('user-1', 'Player One', [card2, filler])
      const p2 = makePlayer('user-2', 'Player Two', oppHand)
      setupTestGame([p1, p2], { 'user-1': [card2, filler], 'user-2': oppHand }, active, market)

      const result = await handleCardPlay(TEST_GAME_ID, 'user-1', 'c2-pick')
      expect(result.nextPlayerId).toBe('user-1')

      const state = getGameState(TEST_GAME_ID)!
      expect(state.currentTurnPlayerId).toBe('user-1')
      expect(getPlayerHand(TEST_GAME_ID, 'user-2').length).toBe(4)
      expect(state.market.length).toBe(1)
    })

    it('Card 5 (Pick Three): causes opponent in 2-player game to draw 3 and current player plays again', async () => {
      const card5 = makeCard(5, 'Square', 'pick_3', 'c5-pick')
      const filler = makeCard(9, 'Square', 'normal', 'c1-fill')
      const oppHand = [makeCard(4, 'Circle', 'normal', 'opp-1'), makeCard(7, 'Cross', 'normal', 'opp-2')]
      const active = makeCard(6, 'Square', 'normal', 'c-active')
      const market = [
        makeCard(3, 'Star', 'normal', 'm-1'),
        makeCard(8, 'Star', 'suspension', 'm-2'),
        makeCard(10, 'Circle', 'normal', 'm-3'),
        makeCard(11, 'Circle', 'normal', 'm-4'),
      ]

      const p1 = makePlayer('user-1', 'Player One', [card5, filler])
      const p2 = makePlayer('user-2', 'Player Two', oppHand)
      setupTestGame([p1, p2], { 'user-1': [card5, filler], 'user-2': oppHand }, active, market)

      const result = await handleCardPlay(TEST_GAME_ID, 'user-1', 'c5-pick')
      expect(result.nextPlayerId).toBe('user-1')

      const state = getGameState(TEST_GAME_ID)!
      expect(state.currentTurnPlayerId).toBe('user-1')
      expect(getPlayerHand(TEST_GAME_ID, 'user-2').length).toBe(5)
      expect(state.market.length).toBe(1)
    })

    it('Card 8 (Suspension): in 2-player game suspends opponent and loops turn back to current player', async () => {
      const card8 = makeCard(8, 'Star', 'suspension', 'c8-susp')
      const filler = makeCard(3, 'Star', 'normal', 'c1-fill')
      const oppHand = [makeCard(4, 'Circle', 'normal', 'opp-1')]
      const active = makeCard(6, 'Star', 'normal', 'c-active')

      const p1 = makePlayer('user-1', 'Player One', [card8, filler])
      const p2 = makePlayer('user-2', 'Player Two', oppHand)
      setupTestGame([p1, p2], { 'user-1': [card8, filler], 'user-2': oppHand }, active)

      const result = await handleCardPlay(TEST_GAME_ID, 'user-1', 'c8-susp')
      expect(result.nextPlayerId).toBe('user-1')

      const state = getGameState(TEST_GAME_ID)!
      expect(state.currentTurnPlayerId).toBe('user-1')
    })

    it('Card 14 (General Market): makes all other active players draw 1 and current player plays again', async () => {
      const card14 = makeCard(14, 'Cross', 'general_market', 'c14-gm')
      const filler = makeCard(3, 'Cross', 'normal', 'c1-fill')
      const oppHand = [makeCard(4, 'Circle', 'normal', 'opp-1'), makeCard(7, 'Square', 'normal', 'opp-2')]
      const active = makeCard(6, 'Cross', 'normal', 'c-active')
      const market = [
        makeCard(10, 'Star', 'normal', 'm-1'),
        makeCard(11, 'Triangle', 'normal', 'm-2'),
      ]

      const p1 = makePlayer('user-1', 'Player One', [card14, filler])
      const p2 = makePlayer('user-2', 'Player Two', oppHand)
      setupTestGame([p1, p2], { 'user-1': [card14, filler], 'user-2': oppHand }, active, market)

      const result = await handleCardPlay(TEST_GAME_ID, 'user-1', 'c14-gm')
      expect(result.nextPlayerId).toBe('user-1')

      const state = getGameState(TEST_GAME_ID)!
      expect(state.currentTurnPlayerId).toBe('user-1')
      expect(getPlayerHand(TEST_GAME_ID, 'user-2').length).toBe(3)
      expect(state.market.length).toBe(1)
    })

    it('Turn timeout auto-draw: drawing card increases player hand and advances turn', async () => {
      const p1Hand = [makeCard(4, 'Circle', 'normal', 'p1-1')]
      const p2Hand = [makeCard(7, 'Cross', 'normal', 'p2-1')]
      const active = makeCard(1, 'Square', 'normal', 'c-active')
      const market = [
        makeCard(10, 'Star', 'normal', 'm-top'),
        makeCard(11, 'Triangle', 'normal', 'm-next'),
      ]

      let drawnEventEmitted = false
      eventBus.on('game:card:drawn', ({ userId, card }) => {
        if (userId === 'user-1') {
          drawnEventEmitted = true
          expect((card as Card).id).toBe('m-top')
        }
      })

      const p1 = makePlayer('user-1', 'Player One', p1Hand)
      const p2 = makePlayer('user-2', 'Player Two', p2Hand)
      setupTestGame([p1, p2], { 'user-1': p1Hand, 'user-2': p2Hand }, active, market)

      const drawn = await handleCardDraw(TEST_GAME_ID, 'user-1')
      expect('id' in drawn && drawn.id).toBe('m-top')
      expect(drawnEventEmitted).toBe(true)

      const state = getGameState(TEST_GAME_ID)!
      expect(getPlayerHand(TEST_GAME_ID, 'user-1').length).toBe(2)
      expect(state.currentTurnPlayerId).toBe('user-2')
      expect(state.market.length).toBe(1)
    })

    it('Turn timeout handleTurnTimeout: automatically draws card from market and advances turn when timer fires', async () => {
      const p1Hand = [makeCard(4, 'Circle', 'normal', 'p1-1')]
      const p2Hand = [makeCard(7, 'Cross', 'normal', 'p2-1')]
      const active = makeCard(1, 'Square', 'normal', 'c-active')
      const market = [
        makeCard(10, 'Star', 'normal', 'm-top'),
        makeCard(11, 'Triangle', 'normal', 'm-next'),
      ]

      let drawnEventEmitted = false
      eventBus.on('game:card:drawn', ({ userId, card }) => {
        if (userId === 'user-1') {
          drawnEventEmitted = true
          expect((card as Card).id).toBe('m-top')
        }
      })

      const p1 = makePlayer('user-1', 'Player One', p1Hand)
      const p2 = makePlayer('user-2', 'Player Two', p2Hand)
      setupTestGame([p1, p2], { 'user-1': p1Hand, 'user-2': p2Hand }, active, market)

      // Execute turn timeout directly (which runs logger.info and handleCardDraw)
      await handleTurnTimeout(TEST_GAME_ID, 'user-1')

      expect(drawnEventEmitted).toBe(true)
      const state = getGameState(TEST_GAME_ID)!
      expect(getPlayerHand(TEST_GAME_ID, 'user-1').length).toBe(2)
      expect(state.currentTurnPlayerId).toBe('user-2')
      expect(state.market.length).toBe(1)
    })
  })
})
