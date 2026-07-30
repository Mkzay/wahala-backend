import type { Card } from '../../utils/deck'
import type { Suit } from '../constants/cards'
import type { ActiveRuleState } from '../../types/game'

export interface CardPlayValidation {
  valid: boolean
  reason?: string
}

export function validateCardPlay(
  card: Card,
  activeCard: Card | null,
  declaredSuit: Suit | null,
  playerHand: Card[],
  activeRules: ActiveRuleState[],
): CardPlayValidation {
  const hasCard = playerHand.some((c) => c.id === card.id)

  if (!hasCard) {
    return { valid: false, reason: 'Card not in your hand' }
  }

  const activeRuleIds = activeRules.map((r) => r.ruleId)

  // Rule: no_wilds - Whot (20) and General Market (14) unplayable
  if (activeRuleIds.includes('no_wilds') && (card.type === 'whot' || card.type === 'general_market')) {
    return { valid: false, reason: 'No Wilds rule is active: Whot and General Market cards are disabled' }
  }

  // Rule: ace_freeze - Aces (1s) unplayable
  if (activeRuleIds.includes('ace_freeze') && card.number === 1) {
    return { valid: false, reason: 'Ace Freeze rule is active: Aces (1s) cannot be played' }
  }

  // If table is empty (first turn of round), any card is valid
  if (!activeCard) {
    return { valid: true }
  }

  // Wildcards and Power Cards can be played on anything
  if (card.type === 'whot' || card.suit === 'Wild' || card.number >= 20) {
    return { valid: true }
  }

  const currentActiveSuit = declaredSuit ?? activeCard.suit

  // Rule: suit_lock - Only active suit is playable unless playing Whot/Wild
  if (activeRuleIds.includes('suit_lock')) {
    if (card.suit !== currentActiveSuit) {
      return { valid: false, reason: `Suit Lock rule is active: You must play a ${currentActiveSuit} card` }
    }
    return { valid: true }
  }

  const matchesSuit = card.suit === currentActiveSuit
  const matchesNumber = card.number === activeCard.number

  if (!matchesSuit && !matchesNumber) {
    return { valid: false, reason: `Card must match suit (${currentActiveSuit}) or number (${activeCard.number})` }
  }

  return { valid: true }
}

export function calculateCardValueSum(cards: Card[]): number {
  return cards.reduce((sum, card) => sum + (card.number === 20 ? 20 : card.number), 0)
}
