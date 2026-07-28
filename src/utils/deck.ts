export interface Card {
  id: string
  number: number
  suit: string
  type: string
}

const SUITS = ['Circle', 'Cross', 'Triangle', 'Square', 'Star']
const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]

let cardIdCounter = 0

function createCard(number: number, suit: string): Card {
  cardIdCounter++

  return {
    id: `card-${cardIdCounter}`,
    number,
    suit,
    type: 'normal',
  }
}

export function buildDeck(): Card[] {
  cardIdCounter = 0
  const deck: Card[] = []

  for (const suit of SUITS) {
    for (const number of NUMBERS) {
      deck.push(createCard(number, suit))
    }
  }

  return deck
}

export function shuffleDeck(deck: Card[]): Card[] {
  const shuffled = [...deck]

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))

    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }

  return shuffled
}

export function drawCards(deck: Card[], count: number): { drawn: Card[]; remaining: Card[] } {
  const drawn = deck.slice(0, count)
  const remaining = deck.slice(count)

  return { drawn, remaining }
}
