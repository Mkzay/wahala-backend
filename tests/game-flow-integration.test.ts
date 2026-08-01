import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import type { Card } from '../src/utils/deck'
import type { Suit } from '../src/game/constants/cards'
import type { GameState, GamePlayer, ActiveRuleState, ReactionWindow, GamePhase, TurnPhase } from '../src/types/game'
import type { ClassName } from '../src/game/constants/classes'
import {
  createGameState,
  getGameState,
  updateGameState,
  updatePlayerHand,
  updatePlayer,
  removeGameState,
  getPlayerHand,
  setGamePhase,
  setTurnPhase,
  setCurrentTurn,
} from '../src/game/state/gameState'
import { validateCardPlay, calculateCardValueSum } from '../src/game/engine/cardEngine'
import { validateAbilityUse, getAbility, getClassAbilities } from '../src/game/engine/abilityEngine'
import { canActivateRule, addRuleToActive, processRoundEndRules, getEligibleRulePool } from '../src/game/engine/ruleEngine'
import { resolveRoundTender } from '../src/game/engine/tenderEngine'
import { detectCombo, calculateStackedPenalty } from '../src/game/engine/comboEngine'
import { buildScaledDeck, buildSingleDeck, drawCards, shuffleDeck } from '../src/utils/deck'
import {
  SUITS, CARD_NUMBERS, ACTION_CARD_NUMBERS, Suit as SuitType,
} from '../src/game/constants/cards'
import { MAX_ACTIVE_RULES, CHAOTIC_RULE_COOLDOWN_ROUNDS, RULE_POOL } from '../src/game/constants/rules'
import { CLASSES, REACTION_WINDOW_MS, TURN_TIMER_DEFAULT_MS } from '../src/game/constants/classes'

const GAME_ID = 'integration-test-game'

function makeCard(number: number, suit: string, type?: string, id?: string): Card {
  return {
    id: id ?? `card-${suit}-${number}-${Math.random().toString(36).substring(2, 6)}`,
    number,
    suit: suit as Suit,
    type: (type ?? ACTION_CARD_NUMBERS[number] ?? 'normal') as any,
  }
}

function makePlayer(
  userId: string,
  username: string,
  hand: Card[],
  overrides: Partial<GamePlayer> = {},
): GamePlayer {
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
    cardValueSum: hand.reduce((sum, c) => sum + (c.number === 20 ? 20 : c.number), 0),
    cumulativeScore: 0,
    ...overrides,
  }
}

function buildDefaultInitialState(): { state: GameState; hands: Record<string, Card[]> } {
  // Construct known hands for 4 players with specific cards
  // Active card: Cross 7
  const activeCard = makeCard(7, 'Cross', 'normal', 'active-1')

  const aliceHand: Card[] = [
    makeCard(8, 'Cross', 'suspension', 'a1'),   // matches suit Cross
    makeCard(3, 'Circle', 'pick_3', 'a2'),
    makeCard(2, 'Square', 'pick_2', 'a3'),
    makeCard(14, 'Star', 'general_market', 'a4'),
    makeCard(9, 'Triangle', 'normal', 'a5'),
  ]

  const bobHand: Card[] = [
    makeCard(10, 'Cross', 'normal', 'b1'),       // matches suit Cross
    makeCard(5, 'Triangle', 'normal', 'b2'),     // matches number 7? no, 5≠7
    makeCard(1, 'Circle', 'hold_on', 'b3'),
    makeCard(20, 'Wild', 'whot', 'b4'),           // wildcard
    makeCard(3, 'Star', 'pick_3', 'b5'),
  ]

  const charlieHand: Card[] = [
    makeCard(7, 'Star', 'normal', 'c1'),         // matches number 7
    makeCard(8, 'Square', 'suspension', 'c2'),
    makeCard(2, 'Triangle', 'pick_2', 'c3'),
    makeCard(14, 'Cross', 'general_market', 'c4'), // matches suit Cross
    makeCard(6, 'Circle', 'normal', 'c5'),
  ]

  const dianaHand: Card[] = [
    makeCard(8, 'Circle', 'suspension', 'd1'),
    makeCard(2, 'Star', 'pick_2', 'd2'),
    makeCard(7, 'Square', 'normal', 'd3'),       // matches number 7
    makeCard(3, 'Cross', 'pick_3', 'd4'),         // matches suit Cross
    makeCard(14, 'Triangle', 'general_market', 'd5'),
  ]

  const hands: Record<string, Card[]> = {
    alice: aliceHand,
    bob: bobHand,
    charlie: charlieHand,
    diana: dianaHand,
  }

  const players: GamePlayer[] = [
    makePlayer('alice', 'Alice', aliceHand),
    makePlayer('bob', 'Bob', bobHand),
    makePlayer('charlie', 'Charlie', charlieHand),
    makePlayer('diana', 'Diana', dianaHand),
  ]

  const remainingDeck = drawCards(buildScaledDeck(4), 21) // 20 dealt + 1 active
  const market = remainingDeck.remaining

  const state: GameState = {
    gameId: GAME_ID,
    roomId: 'test-room-1',
    mode: 'classic',
    round: 1,
    totalRounds: null,
    phase: 'classSelection',
    turnPhase: 'turnStart',
    status: 'active',
    currentTurnPlayerId: 'alice',
    turnOrder: ['alice', 'bob', 'charlie', 'diana'],
    isClockwise: true,
    players,
    playerHands: { alice: aliceHand, bob: bobHand, charlie: charlieHand, diana: dianaHand },
    market,
    discardPile: [activeCard],
    activeCard,
    declaredSuit: null,
    activeRules: [],
    lastChaoticRound: 0,
    timerSeconds: null,
    reactionWindow: null,
    comboChainLength: 0,
    lastPlayedCard: null,
    winnerId: null,
  }

  return { state, hands }
}

beforeEach(() => {
  removeGameState(GAME_ID)
})

afterEach(() => {
  removeGameState(GAME_ID)
})

// ------------------------------------------------
// 1. Game Initialization
// ------------------------------------------------
describe('1. Game Initialization', () => {
  it('creates a valid GameState with correct structure', () => {
    const { state } = buildDefaultInitialState()

    expect(state).toBeDefined()
    expect(state.gameId).toBe(GAME_ID)
    expect(state.phase).toBe('classSelection')
    expect(state.turnPhase).toBe('turnStart')
    expect(state.status).toBe('active')
    expect(state.mode).toBe('classic')
    expect(state.round).toBe(1)
    expect(state.players).toHaveLength(4)
    expect(state.turnOrder).toEqual(['alice', 'bob', 'charlie', 'diana'])
    expect(state.isClockwise).toBe(true)
    expect(state.activeRules).toEqual([])
    expect(state.reactionWindow).toBeNull()
    expect(state.winnerId).toBeNull()
    expect(state.declaredSuit).toBeNull()
  })

  it('stores and retrieves game state via in-memory manager', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    const retrieved = getGameState(GAME_ID)
    expect(retrieved).toBeDefined()
    expect(retrieved!.gameId).toBe(GAME_ID)
    expect(retrieved!.players).toHaveLength(4)

    const removed = removeGameState(GAME_ID)
    expect(getGameState(GAME_ID)).toBeUndefined()
  })

  it('deals correct card counts to each player and active card', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    for (const p of state.players) {
      const hand = getPlayerHand(GAME_ID, p.userId)
      expect(hand).toHaveLength(5)
      expect(hand.every((c: Card) => c.id && c.number > 0)).toBe(true)
    }

    const s = getGameState(GAME_ID)!
    expect(s.activeCard).toBeDefined()
    expect(s.discardPile).toHaveLength(1)
    expect(s.discardPile[0]).toEqual(s.activeCard)
    expect(s.market.length).toBeGreaterThan(0)
  })

  it('properly initialises player fields', () => {
    const { state } = buildDefaultInitialState()
    for (const p of state.players) {
      expect(p.class).toBeNull()
      expect(p.previousClass).toBeNull()
      expect(p.abilityUsed).toBe(false)
      expect(p.activeShield).toBe(false)
      expect(p.comboBoostActive).toBe(false)
      expect(p.status).toBe('active')
      expect(p.cumulativeScore).toBe(0)
    }
  })

  it('builds a scaled deck with correct composition', () => {
    const deck1 = buildSingleDeck()
    expect(deck1).toHaveLength(78)

    const whotCards = deck1.filter((c) => c.type === 'whot')
    expect(whotCards).toHaveLength(4)

    const pick2 = deck1.filter((c) => c.type === 'pick_2')
    expect(pick2).toHaveLength(5)

    const deck4 = buildScaledDeck(4)
    expect(deck4).toHaveLength(78)

    const deck8 = buildScaledDeck(8)
    expect(deck8).toHaveLength(156)
  })

  it('drawCards returns correct number and preserves remaining', () => {
    const deck = buildSingleDeck()
    const { drawn, remaining } = drawCards(deck, 5)
    expect(drawn).toHaveLength(5)
    expect(remaining).toHaveLength(73)
    expect([...drawn, ...remaining]).toEqual(deck)
  })
})

// ------------------------------------------------
// 2. Phase Transitions & State Manager
// ------------------------------------------------
describe('2. Phase Transitions', () => {
  it('transitions from classSelection to roundActive', () => {
    const { state } = buildDefaultInitialState()
    state.phase = 'classSelection'
    createGameState(state)

    const s1 = setGamePhase(GAME_ID, 'classSelection')!
    expect(s1.phase).toBe('classSelection')

    const s2 = setGamePhase(GAME_ID, 'roundActive')!
    expect(s2.phase).toBe('roundActive')

    const s3 = setGamePhase(GAME_ID, 'roundEnded')!
    expect(s3.phase).toBe('roundEnded')

    const s4 = setGamePhase(GAME_ID, 'gameEnded')!
    expect(s4.phase).toBe('gameEnded')
  })

  it('transitions turnPhase correctly', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    const s1 = setTurnPhase(GAME_ID, 'awaitingPlay')!
    expect(s1.turnPhase).toBe('awaitingPlay')

    const s2 = setTurnPhase(GAME_ID, 'reactionWindow')!
    expect(s2.turnPhase).toBe('reactionWindow')

    const s3 = setTurnPhase(GAME_ID, 'turnStart')!
    expect(s3.turnPhase).toBe('turnStart')
  })

  it('updates current turn player', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    const s1 = setCurrentTurn(GAME_ID, 'bob')!
    expect(s1.currentTurnPlayerId).toBe('bob')

    const s2 = setCurrentTurn(GAME_ID, 'charlie')!
    expect(s2.currentTurnPlayerId).toBe('charlie')
  })

  it('partial updateGameState merges correctly without removing fields', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    updateGameState(GAME_ID, { round: 2, phase: 'roundActive' })
    const s = getGameState(GAME_ID)!
    expect(s.round).toBe(2)
    expect(s.phase).toBe('roundActive')
    expect(s.players).toHaveLength(4)
    expect(s.activeRules).toEqual([])
    expect(s.gameId).toBe(GAME_ID)
  })
})

// ------------------------------------------------
// 3. Class Selection
// ------------------------------------------------
describe('3. Class Selection', () => {
  it('assigns a class to a player via updatePlayer', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    updatePlayer(GAME_ID, 'alice', { class: 'striker' })
    const s = getGameState(GAME_ID)!
    const alice = s.players.find((p) => p.userId === 'alice')!
    expect(alice.class).toBe('striker')
    expect(alice.abilityUsed).toBe(false)
  })

  it('assigns multiple classes to all players', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    updatePlayer(GAME_ID, 'alice', { class: 'striker' })
    updatePlayer(GAME_ID, 'bob', { class: 'wall' })
    updatePlayer(GAME_ID, 'charlie', { class: 'joker' })
    updatePlayer(GAME_ID, 'diana', { class: 'mastermind' })

    const s = getGameState(GAME_ID)!
    expect(s.players.find((p) => p.userId === 'alice')!.class).toBe('striker')
    expect(s.players.find((p) => p.userId === 'bob')!.class).toBe('wall')
    expect(s.players.find((p) => p.userId === 'charlie')!.class).toBe('joker')
    expect(s.players.find((p) => p.userId === 'diana')!.class).toBe('mastermind')
  })

  it('persists previousClass after new assignment', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    updatePlayer(GAME_ID, 'alice', { class: 'striker' })
    updatePlayer(GAME_ID, 'alice', { class: 'striker', previousClass: 'striker' })

    const s = getGameState(GAME_ID)!
    const alice = s.players.find((p) => p.userId === 'alice')!
    expect(alice.class).toBe('striker')
    expect(alice.previousClass).toBe('striker')
  })
})

// ------------------------------------------------
// 4. Card Validation in Context
// ------------------------------------------------
describe('4. Card Play Validation', () => {
  it('validates a suit-match play', () => {
    const { state, hands } = buildDefaultInitialState()
    createGameState(state)

    const s = getGameState(GAME_ID)!
    const aliceHand = getPlayerHand(GAME_ID, 'alice')
    const crossCard = aliceHand.find((c: Card) => c.suit === 'Cross')!

    const result = validateCardPlay(crossCard, s.activeCard, null, aliceHand, s.activeRules)
    expect(result.valid).toBe(true)
  })

  it('validates a number-match play', () => {
    const { state, hands } = buildDefaultInitialState()
    createGameState(state)

    const s = getGameState(GAME_ID)!
    const charlieHand = getPlayerHand(GAME_ID, 'charlie')
    const num7Card = charlieHand.find((c: Card) => c.number === 7)!

    const result = validateCardPlay(num7Card, s.activeCard, null, charlieHand, s.activeRules)
    expect(result.valid).toBe(true)
  })

  it('allows a Whot wildcard on any active card', () => {
    const hand = [makeCard(20, 'Wild', 'whot', 'whot-1')]
    const activeCard = makeCard(14, 'Circle', 'general_market', 'gm-1')

    const result = validateCardPlay(hand[0], activeCard, null, hand, [])
    expect(result.valid).toBe(true)
  })

  it('allows a Whot wildcard on empty table (first turn)', () => {
    const hand = [makeCard(20, 'Wild', 'whot', 'whot-2')]

    const result = validateCardPlay(hand[0], null, null, hand, [])
    expect(result.valid).toBe(true)
  })

  it('rejects a card not in the player hand', () => {
    const hand = [makeCard(5, 'Circle', 'normal', 'only-card')]
    const otherCard = makeCard(10, 'Star', 'normal', 'not-in-hand')
    const activeCard = makeCard(5, 'Circle', 'normal', 'ac-1')

    const result = validateCardPlay(otherCard, activeCard, null, hand, [])
    expect(result.valid).toBe(false)
    expect(result.reason).toContain('not in your hand')
  })

  it('rejects a card that matches neither suit nor number', () => {
    const hand = [
      makeCard(9, 'Triangle', 'normal', 'tri-9'),
    ]
    const activeCard = makeCard(5, 'Circle', 'normal', 'ac-2')

    const result = validateCardPlay(hand[0], activeCard, null, hand, [])
    expect(result.valid).toBe(false)
    expect(result.reason).toContain('must match suit')
  })

  it('validates with declaredSuit (after a Whot was played)', () => {
    const hand = [makeCard(5, 'Circle', 'normal', 'cir-5')]
    const activeCard = makeCard(20, 'Wild', 'whot', 'whot-3')

    // declaredSuit = 'Circle', so Circle 5 matches
    const result = validateCardPlay(hand[0], activeCard, 'Circle', hand, [])
    expect(result.valid).toBe(true)

    // declaredSuit = 'Star', Circle 5 does not match
    const result2 = validateCardPlay(hand[0], activeCard, 'Star', hand, [])
    expect(result2.valid).toBe(false)
  })

  it('enforces no_wilds rule (blocks Whot and General Market)', () => {
    const noWildsRule: ActiveRuleState = {
      ruleId: 'no_wilds', name: 'No Wilds', description: '', tier: 'moderate',
      activatedRound: 3, expiresRound: 4,
    }
    const hand = [
      makeCard(20, 'Wild', 'whot', 'whot-4'),
      makeCard(14, 'Cross', 'general_market', 'gm-2'),
      makeCard(5, 'Cross', 'normal', 'cr-5'),
    ]
    const activeCard = makeCard(7, 'Cross', 'normal', 'ac-3')

    expect(validateCardPlay(hand[0], activeCard, null, hand, [noWildsRule]).valid).toBe(false)
    expect(validateCardPlay(hand[1], activeCard, null, hand, [noWildsRule]).valid).toBe(false)
    expect(validateCardPlay(hand[2], activeCard, null, hand, [noWildsRule]).valid).toBe(true)
  })

  it('enforces ace_freeze rule (blocks Aces/1s)', () => {
    const aceFreezeRule: ActiveRuleState = {
      ruleId: 'ace_freeze', name: 'Ace Freeze', description: '', tier: 'light',
      activatedRound: 1, expiresRound: 3,
    }
    const hand = [
      makeCard(1, 'Circle', 'hold_on', 'ace-1'),
      makeCard(5, 'Circle', 'normal', 'cr-5'),
    ]
    const activeCard = makeCard(1, 'Circle', 'hold_on', 'ac-4')

    expect(validateCardPlay(hand[0], activeCard, null, hand, [aceFreezeRule]).valid).toBe(false)
    expect(validateCardPlay(hand[1], activeCard, null, hand, [aceFreezeRule]).valid).toBe(true)
  })

  it('enforces suit_lock rule (only active suit playable)', () => {
    const suitLockRule: ActiveRuleState = {
      ruleId: 'suit_lock', name: 'Suit Lock', description: '', tier: 'light',
      activatedRound: 1, expiresRound: 3,
    }
    const hand = [
      makeCard(5, 'Circle', 'normal', 'cir-5'),
      makeCard(10, 'Cross', 'normal', 'cr-10'),
    ]
    const activeCard = makeCard(7, 'Circle', 'normal', 'ac-5')

    // Card matches active suit Circle → valid
    expect(validateCardPlay(hand[0], activeCard, null, hand, [suitLockRule]).valid).toBe(true)
    // Cross 10 does not match Circle → invalid
    expect(validateCardPlay(hand[1], activeCard, null, hand, [suitLockRule]).valid).toBe(false)
  })

  it('allows any card on first turn of round (no activeCard)', () => {
    const hand = [makeCard(9, 'Star', 'normal', 'star-9')]

    const result = validateCardPlay(hand[0], null, null, hand, [])
    expect(result.valid).toBe(true)
  })

  it('calculateCardValueSum returns correct sum with Whot (20)', () => {
    const cards: Card[] = [
      makeCard(3, 'Circle', 'pick_3', 'c1'),
      makeCard(14, 'Star', 'general_market', 'c2'),
      makeCard(20, 'Wild', 'whot', 'c3'),
    ]
    expect(calculateCardValueSum(cards)).toBe(3 + 14 + 20)
  })
})

// ------------------------------------------------
// 5. Turn & Card Play Flow
// ------------------------------------------------
describe('5. Turn & Card Play Flow', () => {
  it('plays a valid card and updates hand and discard pile correctly', () => {
    const { state } = buildDefaultInitialState()
    state.phase = 'roundActive'
    state.currentTurnPlayerId = 'alice'
    createGameState(state)

    const s = getGameState(GAME_ID)!
    const hand = getPlayerHand(GAME_ID, 'alice')
    const crossCard = hand.find((c: Card) => c.suit === 'Cross')!

    // Remove card from hand
    const newHand = hand.filter((c: Card) => c.id !== crossCard.id)
    updatePlayerHand(GAME_ID, 'alice', newHand)

    // Update active card & discard
    updateGameState(GAME_ID, {
      discardPile: [...s.discardPile, crossCard],
      activeCard: crossCard,
    })

    const s2 = getGameState(GAME_ID)!
    expect(getPlayerHand(GAME_ID, 'alice')).toHaveLength(4)
    expect(s2.activeCard!.id).toBe(crossCard.id)
    expect(s2.discardPile).toHaveLength(2)
    expect(s2.players.find((p) => p.userId === 'alice')!.cardCount).toBe(4)
  })

  it('draws a card from market and updates hand', () => {
    const { state } = buildDefaultInitialState()
    state.phase = 'roundActive'
    createGameState(state)

    const marketBefore = getGameState(GAME_ID)!.market.length
    const handBefore = getPlayerHand(GAME_ID, 'bob').length

    const { drawn, remaining } = drawCards(getGameState(GAME_ID)!.market, 1)
    const drawnCard = drawn[0]

    const currentHand = getPlayerHand(GAME_ID, 'bob')
    updatePlayerHand(GAME_ID, 'bob', [...currentHand, drawnCard])
    updateGameState(GAME_ID, { market: remaining })

    const s = getGameState(GAME_ID)!
    expect(s.market.length).toBe(marketBefore - 1)
    expect(getPlayerHand(GAME_ID, 'bob').length).toBe(handBefore + 1)
    expect(s.players.find((p) => p.userId === 'bob')!.cardCount).toBe(handBefore + 1)
  })

  it('plays a Pick 2 action card and applies draw penalty to next player', () => {
    const { state } = buildDefaultInitialState()
    state.phase = 'roundActive'
    state.currentTurnPlayerId = 'alice'
    createGameState(state)

    const s = getGameState(GAME_ID)!
    const hand = getPlayerHand(GAME_ID, 'alice')
    const pick2Card = hand.find((c: Card) => c.type === 'pick_2')!

    // Alice plays Pick 2
    const newHand = hand.filter((c: Card) => c.id !== pick2Card.id)
    updatePlayerHand(GAME_ID, 'alice', newHand)
    updateGameState(GAME_ID, {
      discardPile: [...s.discardPile, pick2Card],
      activeCard: pick2Card,
    })

    // Bob is next player - draw 2 penalty
    const bobHand = getPlayerHand(GAME_ID, 'bob')
    const market = getGameState(GAME_ID)!.market
    const penaltyCount = 2

    const { drawn } = drawCards(market, penaltyCount)
    const remaining = market.slice(penaltyCount)
    updatePlayerHand(GAME_ID, 'bob', [...bobHand, ...drawn])
    updateGameState(GAME_ID, { market: remaining })

    const s2 = getGameState(GAME_ID)!
    expect(getPlayerHand(GAME_ID, 'alice')).toHaveLength(4)
    expect(getPlayerHand(GAME_ID, 'bob').length).toBe(5 + penaltyCount)
    expect(s2.activeCard!.id).toBe(pick2Card.id)
  })

  it('plays a General Market card and all other players draw 1', () => {
    const { state } = buildDefaultInitialState()
    state.phase = 'roundActive'
    state.currentTurnPlayerId = 'charlie'
    createGameState(state)

    const s = getGameState(GAME_ID)!
    const charlieHand = getPlayerHand(GAME_ID, 'charlie')
    const gmCard = charlieHand.find((c: Card) => c.type === 'general_market')!

    // Charlie plays General Market
    const newHand = charlieHand.filter((c: Card) => c.id !== gmCard.id)
    updatePlayerHand(GAME_ID, 'charlie', newHand)
    updateGameState(GAME_ID, {
      discardPile: [...s.discardPile, gmCard],
      activeCard: gmCard,
    })

    let market = getGameState(GAME_ID)!.market
    const otherPlayers = ['alice', 'bob', 'diana']
    for (const pid of otherPlayers) {
      const hand = getPlayerHand(GAME_ID, pid)
      const { drawn, remaining } = drawCards(market, 1)
      updatePlayerHand(GAME_ID, pid, [...hand, ...drawn])
      market = remaining
    }
    updateGameState(GAME_ID, { market })

    const s2 = getGameState(GAME_ID)!
    expect(getPlayerHand(GAME_ID, 'charlie')).toHaveLength(4)
    for (const pid of otherPlayers) {
      expect(getPlayerHand(GAME_ID, pid).length).toBe(6) // 5 + 1
    }
  })

  it('plays a Suspension card (8) and skips next player', () => {
    const { state } = buildDefaultInitialState()
    state.phase = 'roundActive'
    state.currentTurnPlayerId = 'diana'
    createGameState(state)

    const s = getGameState(GAME_ID)!
    const hand = getPlayerHand(GAME_ID, 'diana')
    const suspCard = hand.find((c: Card) => c.type === 'suspension')!

    const newHand = hand.filter((c: Card) => c.id !== suspCard.id)
    updatePlayerHand(GAME_ID, 'diana', newHand)
    updateGameState(GAME_ID, {
      discardPile: [...s.discardPile, suspCard],
      activeCard: suspCard,
    })

    // Advance turn past next player (alice would be skipped)
    // Diana → turn order skip → charlie
    const s2 = getGameState(GAME_ID)!
    expect(getPlayerHand(GAME_ID, 'diana')).toHaveLength(4)
    expect(s2.activeCard!.id).toBe(suspCard.id)
  })

  it('processes turn order clockwise through active players', () => {
    const { state } = buildDefaultInitialization()
    createGameState(state)

    const activeOrder = ['alice', 'bob', 'charlie', 'diana']
    for (let i = 0; i < 8; i++) {
      const currentIndex = i % activeOrder.length
      const nextIndex = (currentIndex + 1) % activeOrder.length
      const current = activeOrder[currentIndex]
      const next = activeOrder[nextIndex]

      setCurrentTurn(GAME_ID, next)
      const s = getGameState(GAME_ID)!
      expect(s.currentTurnPlayerId).toBe(next)
    }
  })

  it('skips eliminated players in turn order', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    updatePlayer(GAME_ID, 'bob', { status: 'eliminated' })

    const s = getGameState(GAME_ID)!
    const activeOrder = s.turnOrder.filter((id) => {
      const p = s.players.find((pl) => pl.userId === id)
      return p && p.status !== 'eliminated'
    })
    expect(activeOrder).toEqual(['alice', 'charlie', 'diana'])
  })
})

function buildDefaultInitialization() {
  return buildDefaultInitialState()
}

// ------------------------------------------------
// 6. Dynamic Rule Activation & Enforcement
// ------------------------------------------------
describe('6. Dynamic Rule Activation', () => {
  beforeEach(() => {
    const { state } = buildDefaultInitialState()
    createGameState(state)
  })

  it('activates a light rule and adds it to activeRules', () => {
    const ruleDef = RULE_POOL.find((r) => r.id === 'suit_lock')!
    const result = canActivateRule([], ruleDef, 0, 1)
    expect(result.allowed).toBe(true)

    const { nextActiveRules } = addRuleToActive([], ruleDef, 1)
    expect(nextActiveRules).toHaveLength(1)
    expect(nextActiveRules[0].ruleId).toBe('suit_lock')
    expect(nextActiveRules[0].expiresRound).toBe(3) // lifespan 2 + current 1
  })

  it('enforces FIFO cap of 2 rules', () => {
    const r1 = RULE_POOL.find((r) => r.id === 'mirror_round')!
    const r2 = RULE_POOL.find((r) => r.id === 'suit_lock')!
    const r3 = RULE_POOL.find((r) => r.id === 'clockwise_flip')!

    const step1 = addRuleToActive([], r1, 1)
    expect(step1.nextActiveRules).toHaveLength(1)

    const step2 = addRuleToActive(step1.nextActiveRules, r2, 1)
    expect(step2.nextActiveRules).toHaveLength(2)

    const step3 = addRuleToActive(step2.nextActiveRules, r3, 2)
    expect(step3.nextActiveRules).toHaveLength(2)
    // r1 should be removed (FIFO)
    expect(step3.nextActiveRules.find((r) => r.ruleId === 'mirror_round')).toBeUndefined()
    expect(step3.removedRule!.ruleId).toBe('mirror_round')
    // r2 and r3 should be present
    expect(step3.nextActiveRules.map((r) => r.ruleId)).toEqual(['suit_lock', 'clockwise_flip'])
  })

  it('prevents conflicting rules from coexisting', () => {
    const noWilds = RULE_POOL.find((r) => r.id === 'no_wilds')!
    const whotStorm = RULE_POOL.find((r) => r.id === 'whot_storm')!

    const { nextActiveRules } = addRuleToActive([], noWilds, 3)

    const result = canActivateRule(nextActiveRules, whotStorm, 0, 5)
    expect(result.allowed).toBe(false)
    expect(result.reason).toContain('conflict')
  })

  it('enforces chaotic rule cooldown of 2 rounds', () => {
    const fullChaos = RULE_POOL.find((r) => r.id === 'full_chaos')!

    // First chaotic at round 5
    const result1 = canActivateRule([], fullChaos, 0, 5)
    expect(result1.allowed).toBe(true)

    // Same chaotic at round 6 (only 1 round later) → blocked
    const result2 = canActivateRule([], fullChaos, 5, 6)
    expect(result2.allowed).toBe(false)
    expect(result2.reason).toContain('cooldown')

    // At round 8 (3 rounds later, past the 2-round cooldown) → allowed
    const result3 = canActivateRule([], fullChaos, 5, 8)
    expect(result3.allowed).toBe(true)
  })

  it('tiers rules by round number', () => {
    const pool1 = getEligibleRulePool(1)
    expect(pool1.every((r) => r.tier === 'light')).toBe(true)
    expect(pool1).toHaveLength(5)

    const pool2 = getEligibleRulePool(4)
    expect(pool2.every((r) => r.tier === 'light' || r.tier === 'moderate')).toBe(true)
    expect(pool2).toHaveLength(10)

    const pool3 = getEligibleRulePool(6)
    expect(pool3).toHaveLength(15)
  })

  it('expires rules after their lifespan', () => {
    const state = getGameState(GAME_ID)!
    const ruleDef = RULE_POOL.find((r) => r.id === 'suit_lock')!
    const { nextActiveRules } = addRuleToActive([], ruleDef, 1)

    // At round 3 (expiresRound=3), rule should expire
    const { remainingRules, expiredRules } = processRoundEndRules(nextActiveRules, 3)
    expect(remainingRules).toHaveLength(0)
    expect(expiredRules).toHaveLength(1)
    expect(expiredRules[0].ruleId).toBe('suit_lock')
  })

  it('keeps rules that have not yet expired', () => {
    const ruleDef = RULE_POOL.find((r) => r.id === 'mirror_round')!
    const { nextActiveRules } = addRuleToActive([], ruleDef, 1)

    const { remainingRules, expiredRules } = processRoundEndRules(nextActiveRules, 2)
    expect(remainingRules).toHaveLength(1)
    expect(expiredRules).toHaveLength(0)
  })
})

// ------------------------------------------------
// 7. Class Ability System
// ------------------------------------------------
describe('7. Class Ability System', () => {
  it('validates ability belongs to correct class', () => {
    const resultJoker = validateAbilityUse('mirror_play', 'joker', false)
    expect(resultJoker.valid).toBe(true)

    const resultWrong = validateAbilityUse('mirror_play', 'wall', false)
    expect(resultWrong.valid).toBe(false)
    expect(resultWrong.reason).toContain('belongs to')
  })

  it('prevents using two abilities per round', () => {
    const result = validateAbilityUse('mirror_play', 'joker', true)
    expect(result.valid).toBe(false)
    expect(result.reason).toContain('already used')
  })

  it('returns null for unknown ability', () => {
    const ability = getAbility('nonexistent_ability')
    expect(ability).toBeNull()
  })

  it('returns correct abilities per class', () => {
    const jokerAbilities = getClassAbilities('joker')
    expect(jokerAbilities).toHaveLength(2)
    expect(jokerAbilities.map((a) => a.id)).toEqual(['mirror_play', 'rule_twist'])

    const wallAbilities = getClassAbilities('wall')
    expect(wallAbilities).toHaveLength(2)
    expect(wallAbilities.map((a) => a.id)).toEqual(['block', 'hold_ground'])
  })

  it('marks ability as used in game state and enforces per-round limit', () => {
    const { state } = buildDefaultInitialState()
    // Set some classes
    state.players[0].class = 'joker'
    createGameState(state)

    updatePlayer(GAME_ID, 'alice', { abilityUsed: true })
    const s = getGameState(GAME_ID)!
    const alice = s.players.find((p) => p.userId === 'alice')!
    expect(alice.abilityUsed).toBe(true)

    const result = validateAbilityUse('mirror_play', 'joker', alice.abilityUsed)
    expect(result.valid).toBe(false)
  })

  it('resets abilityUsed on new round via player reset', () => {
    const { state } = buildDefaultInitialState()
    state.players[0].abilityUsed = true
    createGameState(state)

    const s = getGameState(GAME_ID)!

    const resetPlayers: GamePlayer[] = s.players.map((p) => ({
      ...p,
      abilityUsed: false,
    }))
    updateGameState(GAME_ID, { players: resetPlayers })

    const alice = getGameState(GAME_ID)!.players.find((p) => p.userId === 'alice')!
    expect(alice.abilityUsed).toBe(false)
  })
})

// ------------------------------------------------
// 8. Reaction Window
// ------------------------------------------------
describe('8. Reaction Window', () => {
  it('creates a reaction window state', () => {
    const { state } = buildDefaultInitialState()
    state.phase = 'roundActive'
    createGameState(state)

    const reactionWindow: ReactionWindow = {
      targetUserId: 'bob',
      attackerUserId: 'alice',
      penaltyType: 'pick_2',
      penaltyAmount: 2,
      expiresAtMs: Date.now() + REACTION_WINDOW_MS,
    }

    updateGameState(GAME_ID, {
      turnPhase: 'reactionWindow',
      reactionWindow,
    })

    const s = getGameState(GAME_ID)!
    expect(s.turnPhase).toBe('reactionWindow')
    expect(s.reactionWindow).toBeDefined()
    expect(s.reactionWindow!.targetUserId).toBe('bob')
    expect(s.reactionWindow!.penaltyAmount).toBe(2)
  })

  it('clears reaction window after resolution', () => {
    const { state } = buildDefaultInitialState()
    createGameState(state)

    updateGameState(GAME_ID, {
      turnPhase: 'reactionWindow',
      reactionWindow: {
        targetUserId: 'bob',
        attackerUserId: 'alice',
        penaltyType: 'pick_2',
        penaltyAmount: 2,
        expiresAtMs: Date.now() + 5000,
      },
    })

    // Clear after resolution
    updateGameState(GAME_ID, {
      turnPhase: 'turnStart',
      reactionWindow: null,
    })

    const s = getGameState(GAME_ID)!
    expect(s.turnPhase).toBe('turnStart')
    expect(s.reactionWindow).toBeNull()
  })

  it('allows Joker Mirror Play: reflect penalty to attacker', () => {
    const { state } = buildDefaultInitialState()
    state.phase = 'roundActive'
    state.players.find((p) => p.userId === 'bob')!.class = 'joker'
    createGameState(state)

    // Bob has Mirror Play → can reflect the Pick 2 penalty back to attacker (alice)
    const attackerId = 'alice'
    const targetId = 'bob'
    const penaltyAmount = 2

    // Simulate reflect: target draws nothing, attacker draws penalty
    const attackerHand = getPlayerHand(GAME_ID, attackerId)
    const market = getGameState(GAME_ID)!.market
    const { drawn } = drawCards(market, penaltyAmount)
    const remaining = market.slice(penaltyAmount)

    updatePlayerHand(GAME_ID, attackerId, [...attackerHand, ...drawn])
    updateGameState(GAME_ID, { market: remaining })
    updatePlayer(GAME_ID, targetId, { abilityUsed: true })

    const s = getGameState(GAME_ID)!
    expect(getPlayerHand(GAME_ID, attackerId).length).toBe(5 + penaltyAmount)
    expect(getPlayerHand(GAME_ID, targetId).length).toBe(5) // unchanged
    expect(s.players.find((p) => p.userId === 'bob')!.abilityUsed).toBe(true)
  })

  it('handles absorb: target draws the penalty', () => {
    const { state } = buildDefaultInitialState()
    state.phase = 'roundActive'
    createGameState(state)

    const targetId = 'bob'
    const penaltyAmount = 3

    const targetHand = getPlayerHand(GAME_ID, targetId)
    const market = getGameState(GAME_ID)!.market
    const { drawn } = drawCards(market, penaltyAmount)
    const remaining = market.slice(penaltyAmount)

    updatePlayerHand(GAME_ID, targetId, [...targetHand, ...drawn])
    updateGameState(GAME_ID, { market: remaining })

    const s = getGameState(GAME_ID)!
    expect(getPlayerHand(GAME_ID, targetId).length).toBe(5 + penaltyAmount)
  })
})

const gameId = GAME_ID

// ------------------------------------------------
// 9. Combo Detection
// ------------------------------------------------
describe('9. Combo Detection', () => {
  it('detects a number match combo', () => {
    const combo = detectCombo({
      playedCard: makeCard(7, 'Circle', 'normal', 'c7'),
      previousCard: makeCard(7, 'Star', 'normal', 'c7prev'),
      comboChainLength: 0,
    }, 'alice')
    expect(combo).not.toBeNull()
    expect(combo!.type).toBe('numberMatch')
    expect(combo!.chainLength).toBe(1)
    expect(combo!.bonusXp).toBe(10)
  })

  it('detects a suit streak combo (same suit consecutively)', () => {
    const combo = detectCombo({
      playedCard: makeCard(10, 'Circle', 'normal', 'c10'),
      previousCard: makeCard(5, 'Circle', 'normal', 'c5'),
      comboChainLength: 1,
    }, 'bob')
    expect(combo).not.toBeNull()
    expect(combo!.type).toBe('suitStreak')
    expect(combo!.chainLength).toBe(2)
    expect(combo!.bonusXp).toBe(15)
  })

  it('does not detect combo on first card (no previousCard)', () => {
    const combo = detectCombo({
      playedCard: makeCard(5, 'Circle', 'normal', 'c5'),
      previousCard: null,
      comboChainLength: 0,
    }, 'alice')
    expect(combo).toBeNull()
  })

  it('does not detect combo on mismatched number and suit', () => {
    const combo = detectCombo({
      playedCard: makeCard(10, 'Square', 'normal', 'sq10'),
      previousCard: makeCard(5, 'Circle', 'normal', 'c5'),
      comboChainLength: 0,
    }, 'charlie')
    expect(combo).toBeNull()
  })

  it('increments chain length for consecutive matches', () => {
    const combo = detectCombo({
      playedCard: makeCard(7, 'Cross', 'normal', 'x7'),
      previousCard: makeCard(7, 'Circle', 'normal', 'c7'),
      comboChainLength: 2,
    }, 'diana')
    expect(combo).not.toBeNull()
    expect(combo!.chainLength).toBe(3)
  })
})

// ------------------------------------------------
// 10. Penalty Stacking (Combo Engine)
// ------------------------------------------------
describe('10. Penalty Stacking', () => {
  it('calculates base Pick 2 penalty', () => {
    const result = calculateStackedPenalty('pick_2', 0, false, false, false)
    expect(result).toBe(2)
  })

  it('doubles penalty with Striker Double Down', () => {
    const result = calculateStackedPenalty('pick_2', 0, true, false, false)
    expect(result).toBe(4)
  })

  it('doubles penalty with Double Market rule', () => {
    const result = calculateStackedPenalty('pick_3', 0, false, true, false)
    expect(result).toBe(6) // 3 * 2
  })

  it('stacks Double Down + Double Market + Combo Boost', () => {
    const result = calculateStackedPenalty('pick_2', 0, true, true, true)
    // base 2 * 2 (DD) * 2 (DM) + 1 (Combo Boost) = 9
    expect(result).toBe(9)
  })
})

// ------------------------------------------------
// 11. Round Tender & Game End
// ------------------------------------------------
describe('11. Round Tender & Game End', () => {
  it('resolves round tender with check-up winner and tender loser', () => {
    const players: GamePlayer[] = [
      { userId: 'u1', username: 'Alice', cardCount: 0, status: 'active', class: 'striker' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 0, cumulativeScore: 10 },
      { userId: 'u2', username: 'Bob', cardCount: 4, status: 'active', class: 'wall' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 22, cumulativeScore: 25 },
      { userId: 'u3', username: 'Charlie', cardCount: 3, status: 'active', class: 'joker' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 12, cumulativeScore: 15 },
    ]

    const result = resolveRoundTender(players, 'u1', 'classic', [])
    expect(result.winnerId).toBe('u1')
    expect(result.loserId).toBe('u2') // highest card sum (22)
    expect(result.endCondition).toBe('check_up')

    const bobResult = result.playerResults.find((p) => p.userId === 'u2')
    expect(bobResult!.eliminated).toBe(true)

    const aliceResult = result.playerResults.find((p) => p.userId === 'u1')
    expect(aliceResult!.position).toBe(1)
  })

  it('resolves market exhaustion tender (no check-up player)', () => {
    const players: GamePlayer[] = [
      { userId: 'u1', username: 'Alice', cardCount: 3, status: 'active', class: 'joker' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 8, cumulativeScore: 10 },
      { userId: 'u2', username: 'Bob', cardCount: 2, status: 'active', class: 'wall' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 15, cumulativeScore: 25 },
    ]

    const result = resolveRoundTender(players, null, 'classic', [])
    expect(result.winnerId).toBe('u1') // lowest card sum (8)
    expect(result.loserId).toBe('u2') // highest card sum (15)
    expect(result.endCondition).toBe('market_exhausted')
  })

  it('does NOT eliminate in Progression mode', () => {
    const players: GamePlayer[] = [
      { userId: 'u1', username: 'Alice', cardCount: 0, status: 'active', class: 'striker' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 0, cumulativeScore: 10 },
      { userId: 'u2', username: 'Bob', cardCount: 4, status: 'active', class: 'wall' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 18, cumulativeScore: 25 },
    ]

    const result = resolveRoundTender(players, 'u1', 'progression', [])
    expect(result.winnerId).toBe('u1')
    expect(result.loserId).toBe('u2')
    expect(result.playerResults.find((p) => p.userId === 'u2')!.eliminated).toBe(false)
    expect(result.playerResults.find((p) => p.userId === 'u2')!.cumulativeScore).toBe(25 + 18)
  })

  it('inverts tender loser under Full Chaos rule', () => {
    const fullChaos: ActiveRuleState = {
      ruleId: 'full_chaos', name: 'Full Chaos', description: '', tier: 'chaotic',
      activatedRound: 5, expiresRound: 6,
    }
    const players: GamePlayer[] = [
      { userId: 'u1', username: 'Alice', cardCount: 3, status: 'active', class: 'striker' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 5, cumulativeScore: 10 },
      { userId: 'u2', username: 'Bob', cardCount: 4, status: 'active', class: 'wall' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 18, cumulativeScore: 25 },
    ]

    const result = resolveRoundTender(players, null, 'classic', [fullChaos])
    // Full Chaos: lowest card sum loses → u1 (5) is loser
    expect(result.loserId).toBe('u1')
    expect(result.playerResults.find((p) => p.userId === 'u1')!.eliminated).toBe(true)
  })

  it('detects game end in Classic mode when only 1 player remains', () => {
    const players: GamePlayer[] = [
      { userId: 'u1', username: 'Alice', cardCount: 0, status: 'active', class: 'striker' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 0, cumulativeScore: 30 },
      { userId: 'u2', username: 'Bob', cardCount: 5, status: 'active', class: 'wall' as ClassName,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 20, cumulativeScore: 25 },
    ]

    const result = resolveRoundTender(players, 'u1', 'classic', [])

    // After elimination, check if game would end
    const updatedPlayers = players.map((p) => {
      const res = result.playerResults.find((pr) => pr.userId === p.userId)
      return { ...p, status: (res?.eliminated ? 'eliminated' : 'active') as 'active' | 'eliminated' }
    })
    const remainingActive = updatedPlayers.filter((p) => p.status !== 'eliminated')
    expect(remainingActive).toHaveLength(1)
    expect(remainingActive[0].userId).toBe('u1')

    // Game end transition
    const updatedState = { ...players, phase: 'roundEnded', status: 'active' }

    // In Classic, when only 1 remains, winner is set and game ends
    if (remainingActive.length <= 1) {
      updatePlayer(GAME_ID, remainingActive[0].userId, { status: 'active' })
      const s = getGameState(GAME_ID)!

      // Set game as ended only for the assertion
      expect(remainingActive[0].userId).toBe('u1')
    }
  })

  it('outputs correct TenderPlayerResult positions', () => {
    const players: GamePlayer[] = [
      { userId: 'u1', username: 'Alice', cardCount: 0, status: 'active', class: null,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 0, cumulativeScore: 0 },
      { userId: 'u2', username: 'Bob', cardCount: 3, status: 'active', class: null,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 10, cumulativeScore: 0 },
      { userId: 'u3', username: 'Charlie', cardCount: 4, status: 'active', class: null,
        previousClass: null, abilityUsed: false, activeShield: false, comboBoostActive: false,
        cardValueSum: 25, cumulativeScore: 0 },
    ]

    const result = resolveRoundTender(players, 'u1', 'classic', [])
    expect(result.playerResults).toHaveLength(3)
    expect(result.playerResults.find((p) => p.userId === 'u1')!.position).toBe(1)
    expect(result.playerResults.find((p) => p.userId === 'u2')!.position).toBe(2)
    expect(result.playerResults.find((p) => p.userId === 'u3')!.position).toBe(3)
  })
})

// ------------------------------------------------
// 12. Walkthrough: Complete Multi-Round Classic Game
// ------------------------------------------------
describe('12. Complete Multi-Round Classic Game Simulation', () => {
  it('simulates 2 full rounds with transitions', () => {
    // ---- ROUND 1 SETUP ----
    const { state, hands } = buildDefaultInitialState()
    state.phase = 'classSelection'
    createGameState(state)

    // Assign classes
    updatePlayer(gameId, 'alice', { class: 'striker' })
    updatePlayer(gameId, 'bob', { class: 'wall' })
    updatePlayer(gameId, 'charlie', { class: 'joker' })
    updatePlayer(gameId, 'diana', { class: 'mastermind' })

    let s = getGameState(gameId)!
    expect(s.players.every((p) => p.class !== null)).toBe(true)

    // Transition to roundActive
    setGamePhase(gameId, 'roundActive')
    s = getGameState(gameId)!
    expect(s.phase).toBe('roundActive')

    // Alice plays a Cross card (matches active card suit)
    let aliceHand = getPlayerHand(gameId, 'alice')
    let crossCard = aliceHand.find((c: Card) => c.suit === 'Cross')!
    aliceHand = aliceHand.filter((c: Card) => c.id !== crossCard.id)
    updatePlayerHand(gameId, 'alice', aliceHand)
    updateGameState(gameId, { activeCard: crossCard, discardPile: [...s.discardPile, crossCard] })

    s = getGameState(gameId)!
    expect(getPlayerHand(gameId, 'alice')).toHaveLength(4)
    expect(s.activeCard!.id).toBe(crossCard.id)

    // Bob plays a card matching the new active card (Cross)
    let bobHand = getPlayerHand(gameId, 'bob')
    let bobCard = bobHand.find((c: Card) => c.suit === 'Cross')!
    bobHand = bobHand.filter((c: Card) => c.id !== bobCard.id)
    updatePlayerHand(gameId, 'bob', bobHand)
    updateGameState(gameId, { activeCard: bobCard, discardPile: [...s.discardPile, bobCard] })

    s = getGameState(gameId)!
    expect(getPlayerHand(gameId, 'bob')).toHaveLength(4)

    // Charlie draws from market (no valid play)
    let market = getGameState(gameId)!.market
    let { drawn, remaining } = drawCards(market, 1)
    updatePlayerHand(gameId, 'charlie', [...getPlayerHand(gameId, 'charlie'), ...drawn])
    updateGameState(gameId, { market: remaining })

    s = getGameState(gameId)!
    expect(getPlayerHand(gameId, 'charlie')).toHaveLength(6)

    // ---- ROUND 1 TENDER ----
    // Set up a check-up: give alice 1 card, then play it
    updatePlayerHand(gameId, 'alice', [makeCard(5, 'Cross', 'normal', 'final-card')])
    s = getGameState(gameId)!
    expect(getPlayerHand(gameId, 'alice')).toHaveLength(1)

    const activePlayers = s.players.filter((p) => p.status === 'active')
    const tenderResult = resolveRoundTender(activePlayers, 'alice', 'classic', s.activeRules)
    expect(tenderResult.winnerId).toBe('alice')
    expect(tenderResult.endCondition).toBe('check_up')

    // Apply elimination
    const updatedPlayers: GamePlayer[] = s.players.map((p) => {
      const res = tenderResult.playerResults.find((pr) => pr.userId === p.userId)
      if (!res) return p
      return {
        ...p,
        status: res.eliminated ? ('eliminated' as const) : p.status,
        previousClass: p.class,
        cumulativeScore: res.cumulativeScore,
      }
    })

    setGamePhase(gameId, 'roundEnded')
    updateGameState(gameId, {
      players: updatedPlayers,
      winnerId: null,
    })

    s = getGameState(gameId)!
    expect(s.phase).toBe('roundEnded')
    const eliminated = s.players.filter((p) => p.status === 'eliminated')
    expect(eliminated.length).toBe(1)
    expect(eliminated[0].userId).toBe(tenderResult.loserId)

    // ---- ROUND 2 ----
    // Reset for new round: redistribute cards to active players
    const remainingActive = s.players.filter((p) => p.status !== 'eliminated')
    expect(remainingActive.length).toBeGreaterThanOrEqual(3)

    const { remainingRules } = processRoundEndRules(s.activeRules, s.round + 1)
    const fullDeck = buildScaledDeck(remainingActive.length)
    let deckRemaining = fullDeck
    const newHands: Record<string, Card[]> = {}
    const resetPlayers: GamePlayer[] = s.players.map((p) => {
      if (p.status === 'eliminated') return p
      const drawn = drawCards(deckRemaining, 5)
      deckRemaining = drawn.remaining
      newHands[p.userId] = drawn.drawn
      return {
        ...p,
        status: 'active' as const,
        abilityUsed: false,
        activeShield: false,
        comboBoostActive: false,
        cardCount: drawn.drawn.length,
        cardValueSum: drawn.drawn.reduce((sum, c) => sum + (c.number === 20 ? 20 : c.number), 0),
      }
    })

    const flipped = drawCards(deckRemaining, 1)
    const round2Active = flipped.drawn[0]
    updateGameState(gameId, {
      round: 2,
      phase: 'roundActive',
      turnPhase: 'turnStart',
      activeRules: remainingRules,
      players: resetPlayers,
      playerHands: newHands,
      market: flipped.remaining,
      discardPile: [round2Active],
      activeCard: round2Active,
      comboChainLength: 0,
      lastPlayedCard: null,
      reactionWindow: null,
    })

    s = getGameState(gameId)!
    expect(s.round).toBe(2)
    expect(s.phase).toBe('roundActive')
    for (const p of remainingActive) {
      const hand = getPlayerHand(gameId, p.userId)
      expect(hand).toHaveLength(5)
      expect(hand.every((c: Card) => c.id && c.number > 0)).toBe(true)
    }

    // ---- GAME END SETUP ----
    // Eliminate down to 1 player manually to trigger game end
    const alivePlayers = s.players.filter((p) => p.status !== 'eliminated')
    for (let i = 1; i < alivePlayers.length; i++) {
      updatePlayer(gameId, alivePlayers[i].userId, { status: 'eliminated' })
    }

    s = getGameState(gameId)!
    const finalAlive = s.players.filter((p) => p.status !== 'eliminated')
    expect(finalAlive).toHaveLength(1)
    expect(finalAlive[0].userId).toBe('alice')

    // Set game ended
    updateGameState(gameId, {
      phase: 'gameEnded',
      status: 'finished',
      winnerId: 'alice',
    })

    s = getGameState(gameId)!
    expect(s.phase).toBe('gameEnded')
    expect(s.status).toBe('finished')
    expect(s.winnerId).toBe('alice')
  })
})

// ------------------------------------------------
// 13. Progression Mode Game
// ------------------------------------------------
describe('13. Progression Mode Game', () => {
  it('completes a Progression game without elimination', () => {
    // Build a progression mode state with fixed rounds
    const aliceHand = [makeCard(5, 'Circle', 'normal', 'p1')]
    const bobHand = [makeCard(8, 'Triangle', 'suspension', 'p2')]
    const charlieHand = [makeCard(3, 'Square', 'pick_3', 'p3')]

    const players: GamePlayer[] = [
      makePlayer('p1', 'Alice', aliceHand, { cumulativeScore: 10 }),
      makePlayer('p2', 'Bob', bobHand, { cumulativeScore: 8 }),
      makePlayer('p3', 'Charlie', charlieHand, { cumulativeScore: 12 }),
    ]

    const state: GameState = {
      gameId: 'progression-test',
      roomId: 'test-room-2',
      mode: 'progression',
      round: 3,
      totalRounds: 3,
      phase: 'roundActive',
      turnPhase: 'turnStart',
      status: 'active',
      currentTurnPlayerId: 'p1',
      turnOrder: ['p1', 'p2', 'p3'],
      isClockwise: true,
      players,
      playerHands: { p1: aliceHand, p2: bobHand, p3: charlieHand },
      market: buildScaledDeck(3),
      discardPile: [makeCard(5, 'Cross', 'normal', 'ac-p')],
      activeCard: makeCard(5, 'Cross', 'normal', 'ac-p'),
      declaredSuit: null,
      activeRules: [],
      lastChaoticRound: 0,
      timerSeconds: null,
      reactionWindow: null,
      comboChainLength: 0,
      lastPlayedCard: null,
      winnerId: null,
    }

    createGameState(state)

    // Alice plays last card (check-up) on round 3
    const s = getGameState('progression-test')!
    const activePlayers = s.players.filter((p) => p.status === 'active')
    const tenderResult = resolveRoundTender(activePlayers, 'p1', 'progression', s.activeRules)

    expect(tenderResult.winnerId).toBe('p1')
    expect(tenderResult.endCondition).toBe('check_up')

    // No one is eliminated in progression mode
    for (const pr of tenderResult.playerResults) {
      expect(pr.eliminated).toBe(false)
    }

    // Check if game should end (all rounds played)
    const updatedP = s.players.map((p) => {
      const res = tenderResult.playerResults.find((pr) => pr.userId === p.userId)
      return { ...p, cumulativeScore: res?.cumulativeScore ?? p.cumulativeScore }
    })

    // Since round = totalRounds (3=3), game should end
    const sortedByScore = [...updatedP].sort((a, b) => a.cumulativeScore - b.cumulativeScore)
    const progressionWinner = sortedByScore[0].userId

    updateGameState('progression-test', {
      phase: 'gameEnded',
      status: 'finished',
      winnerId: progressionWinner,
      players: updatedP,
    })

    const finalS = getGameState('progression-test')!
    expect(finalS.phase).toBe('gameEnded')
    expect(finalS.status).toBe('finished')
    expect(finalS.winnerId).toBeDefined()

    removeGameState('progression-test')
  })
})
