import { describe, it, expect } from 'vitest'
import { validateCardPlay, calculateCardValueSum } from './cardEngine'
import { buildSingleDeck, buildScaledDeck } from '../../utils/deck'
import type { ActiveRuleState } from '../../types/game'
import type { Card } from '../../utils/deck'

describe('cardEngine & deck system', () => {
  it('builds a single deck of Whot cards with standard suits, action cards, Whot cards, and power cards', () => {
    const deck = buildSingleDeck()
    expect(deck.length).toBe(78) // 70 standard + 4 Whot + 4 Power

    const whotCards = deck.filter((c) => c.type === 'whot')
    expect(whotCards.length).toBe(4)

    const mirrorCards = deck.filter((c) => c.type === 'power_mirror')
    expect(mirrorCards.length).toBe(1)
  })

  it('scales deck count according to player count', () => {
    expect(buildScaledDeck(3).length).toBe(78) // 1 deck
    expect(buildScaledDeck(8).length).toBe(156) // 2 decks
    expect(buildScaledDeck(12).length).toBe(234) // 3 decks
  })

  it('validates card matching by suit or number', () => {
    const hand: Card[] = [
      { id: 'c1', number: 5, suit: 'Circle', type: 'normal' },
      { id: 'c2', number: 7, suit: 'Cross', type: 'normal' },
    ]
    const activeCard: Card = { id: 'a1', number: 5, suit: 'Cross', type: 'normal' }

    // c1 matches number (5)
    expect(validateCardPlay(hand[0], activeCard, null, hand, []).valid).toBe(true)

    // c2 matches suit (Cross)
    expect(validateCardPlay(hand[1], activeCard, null, hand, []).valid).toBe(true)
  })

  it('allows Whot (20) wildcard on any active card', () => {
    const hand: Card[] = [{ id: 'w1', number: 20, suit: 'Wild', type: 'whot' }]
    const activeCard: Card = { id: 'a1', number: 14, suit: 'Triangle', type: 'general_market' }

    expect(validateCardPlay(hand[0], activeCard, null, hand, []).valid).toBe(true)
  })

  it('enforces active rules like no_wilds and ace_freeze', () => {
    const hand: Card[] = [
      { id: 'w1', number: 20, suit: 'Wild', type: 'whot' },
      { id: 'a1', number: 1, suit: 'Circle', type: 'hold_on' },
      { id: 'n5', number: 5, suit: 'Circle', type: 'normal' },
    ]
    const activeCard: Card = { id: 'ac', number: 5, suit: 'Circle', type: 'normal' }

    const noWildsRule: ActiveRuleState = {
      ruleId: 'no_wilds',
      name: 'No Wilds',
      description: '',
      tier: 'moderate',
      activatedRound: 3,
      expiresRound: 4,
    }

    const aceFreezeRule: ActiveRuleState = {
      ruleId: 'ace_freeze',
      name: 'Ace Freeze',
      description: '',
      tier: 'light',
      activatedRound: 1,
      expiresRound: 3,
    }

    // Whot card blocked by no_wilds
    expect(validateCardPlay(hand[0], activeCard, null, hand, [noWildsRule]).valid).toBe(false)

    // Ace blocked by ace_freeze
    expect(validateCardPlay(hand[1], activeCard, null, hand, [aceFreezeRule]).valid).toBe(false)

    // Normal 5 is valid
    expect(validateCardPlay(hand[2], activeCard, null, hand, [noWildsRule, aceFreezeRule]).valid).toBe(true)
  })

  it('calculates sum of card values in hand and normalizes cards >= 20 to 20', () => {
    const hand: Card[] = [
      { id: 'c1', number: 3, suit: 'Circle', type: 'pick_3' },
      { id: 'c2', number: 14, suit: 'Star', type: 'general_market' },
      { id: 'c3', number: 20, suit: 'Wild', type: 'whot' },
      { id: 'c4', number: 50, suit: 'Wild', type: 'power_mirror' },
      { id: 'c5', number: 51, suit: 'Wild', type: 'power_chaos_swap' },
    ]

    // 3 + 14 + 20 + 20 + 20 = 77
    expect(calculateCardValueSum(hand)).toBe(3 + 14 + 20 + 20 + 20)
  })
})
