import { describe, it, expect } from 'vitest'
import { getShopItem, applyDrawPeek, reorderMarketTop } from './shopEngine'
import type { Card } from '../../utils/deck'

describe('shopEngine', () => {
  it('retrieves shop item by ID', () => {
    const item = getShopItem('drawPeek')
    expect(item?.cost).toBe(30)
    expect(item?.type).toBe('utility')
  })

  it('peeks top 2 market cards for Draw Peek item', () => {
    const market: Card[] = [
      { id: 'c1', number: 1, suit: 'Circle', type: 'hold_on' },
      { id: 'c2', number: 2, suit: 'Cross', type: 'pick_2' },
      { id: 'c3', number: 3, suit: 'Triangle', type: 'pick_3' },
    ]

    const { topTwo, remainingMarket } = applyDrawPeek(market)
    expect(topTwo.map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(remainingMarket.map((c) => c.id)).toEqual(['c3'])
  })

  it('reorders market top cards correctly', () => {
    const topTwo: Card[] = [
      { id: 'c2', number: 2, suit: 'Cross', type: 'pick_2' },
      { id: 'c1', number: 1, suit: 'Circle', type: 'hold_on' },
    ]
    const remainingMarket: Card[] = [
      { id: 'c3', number: 3, suit: 'Triangle', type: 'pick_3' },
    ]

    const reordered = reorderMarketTop(topTwo, remainingMarket)
    expect(reordered.map((c) => c.id)).toEqual(['c2', 'c1', 'c3'])
  })
})
