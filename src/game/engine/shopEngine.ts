import { SHOP_ITEMS, ShopItem } from '../constants/shop'
import type { Card } from '../../utils/deck'

export function getShopItem(itemId: string): ShopItem | undefined {
  return SHOP_ITEMS.find((item) => item.id === itemId)
}

export function applyDrawPeek(market: Card[]): { topTwo: Card[]; remainingMarket: Card[] } {
  const topTwo = market.slice(0, 2)
  const remainingMarket = market.slice(2)
  return { topTwo, remainingMarket }
}

export function reorderMarketTop(topTwo: Card[], remainingMarket: Card[]): Card[] {
  return [...topTwo, ...remainingMarket]
}
