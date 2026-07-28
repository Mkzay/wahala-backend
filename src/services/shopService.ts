import { AppError } from '../utils/appError'
import type { ShopItem } from '../game/constants/shop'

export interface PurchaseResult {
  itemId: string
  cost: number
  remainingCoins: number
}

const SHOP_ITEMS: ShopItem[] = [
  { id: 'drawPeek', name: 'Draw Peek', description: 'See the top card of the market before drawing', cost: 30, type: 'utility' },
  { id: 'shieldToken', name: 'Shield Token', description: 'Survive one elimination round', cost: 40, type: 'defense' },
  { id: 'comboBoost', name: 'Combo Boost', description: '+1 to max combo chain length this round', cost: 30, type: 'offense' },
]

export function getShopItems(): ShopItem[] {
  return SHOP_ITEMS
}

export async function purchaseItem(
  userId: string,
  gameId: string,
  itemId: string,
): Promise<PurchaseResult> {
  const item = SHOP_ITEMS.find((i) => i.id === itemId)

  if (!item) {
    throw new AppError('VALIDATION_ERROR', 'Invalid shop item.', 400)
  }

  // TODO: Check user coins and deduct
  // TODO: Apply item effect via shopEngine

  return {
    itemId: item.id,
    cost: item.cost,
    remainingCoins: 0,
  }
}

export function validatePurchase(userId: string, itemId: string): boolean {
  const item = SHOP_ITEMS.find((i) => i.id === itemId)

  return item !== undefined
}
