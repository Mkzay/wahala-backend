export const DECK_SIZE = 54
export const MAX_PLAYERS = 12

export const DECKS_PER_RANGE: Record<string, number> = {
  '2-5': 1,
  '6-10': 2,
  '11-12': 3,
}

export const SUITS = ['Circle', 'Cross', 'Triangle', 'Square', 'Star'] as const

export const CARD_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const

export type Suit = typeof SUITS[number]
export type CardNumber = typeof CARD_NUMBERS[number]
