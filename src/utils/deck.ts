import { SUITS, CARD_NUMBERS, ACTION_CARD_NUMBERS, ActionCardType, Suit, getDeckCount } from '../game/constants/cards'
import { randomBytes, randomInt } from 'node:crypto'

export interface Card {
  id: string
  number: number
  suit: Suit
  type: ActionCardType
}

let cardIdCounter = 0

function createCard(number: number, suit: Suit, type: ActionCardType): Card {
  cardIdCounter++
  return {
    id: `card-${cardIdCounter}-${randomBytes(4).toString('hex')}`,
    number,
    suit,
    type,
  }
}

export function buildSingleDeck(): Card[] {
  const deck: Card[] = []

  // Standard suit cards (1-14 for each of 5 suits)
  for (const suit of SUITS) {
    for (const number of CARD_NUMBERS) {
      const type = ACTION_CARD_NUMBERS[number] || 'normal'
      deck.push(createCard(number, suit, type))
    }
  }

  // 4 Whot 20 wildcards
  for (let i = 0; i < 4; i++) {
    deck.push(createCard(20, 'Wild', 'whot'))
  }

  // 4 Power cards (10-15% distribution overall)
  deck.push(createCard(50, 'Wild', 'power_mirror'))
  deck.push(createCard(51, 'Wild', 'power_chaos_swap'))
  deck.push(createCard(52, 'Wild', 'power_time_freeze'))
  deck.push(createCard(53, 'Wild', 'power_target_lock'))

  return deck
}

export function buildScaledDeck(playerCount: number): Card[] {
  const numDecks = getDeckCount(playerCount)
  let fullDeck: Card[] = []

  for (let i = 0; i < numDecks; i++) {
    fullDeck = fullDeck.concat(buildSingleDeck())
  }

  return shuffleDeck(fullDeck)
}

export function shuffleDeck(deck: Card[]): Card[] {
  const shuffled = [...deck]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }
  return shuffled
}

export function drawCards(deck: Card[], count: number): { drawn: Card[]; remaining: Card[] } {
  const drawn = deck.slice(0, count)
  const remaining = deck.slice(count)
  return { drawn, remaining }
}
