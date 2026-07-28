import type { Card } from '../../utils/deck'

export interface CardPlayValidation {
  valid: boolean
  reason?: string
}

export function validateCardPlay(
  card: Card,
  activeCard: Card,
  playerHand: Card[],
  activeRules: string[],
): CardPlayValidation {
  const hasCard = playerHand.some((c) => c.id === card.id)

  if (!hasCard) {
    return { valid: false, reason: 'Card not in hand' }
  }

  const matchesNumber = card.number === activeCard.number
  const matchesSuit = card.suit === activeCard.suit

  if (!matchesNumber && !matchesSuit) {
    return { valid: false, reason: 'Card does not match active card' }
  }

  return { valid: true }
}

export function calculateCardValueSum(cards: Card[]): number {
  return cards.reduce((sum, card) => sum + card.number, 0)
}

export function calculateDeckCount(playerCount: number): number {
  if (playerCount <= 5) return 1
  if (playerCount <= 10) return 2

  return 3
}
