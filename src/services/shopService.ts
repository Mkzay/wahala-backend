import { db } from '../db/index'
import { users } from '../db/schema/users'
import { eq } from 'drizzle-orm'
import { AppError } from '../utils/appError'
import { SHOP_ITEMS, ShopItem } from '../game/constants/shop'
import { getGameState, updatePlayer } from '../game/state/gameState'
import { applyDrawPeek } from '../game/engine/shopEngine'
import type { Card } from '../utils/deck'

export interface PurchaseResult {
  itemId: string
  cost: number
  remainingCoins: number
  peekCards?: Card[]
}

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

  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!user) {
    throw new AppError('NOT_FOUND', 'User not found.', 404)
  }

  if (user.coins < item.cost) {
    throw new AppError('INSUFFICIENT_COINS', `You need ${item.cost} coins but only have ${user.coins}.`, 422)
  }

  const state = getGameState(gameId)
  if (!state) {
    throw new AppError('GAME_NOT_FOUND', 'Game not found.', 404)
  }

  if (state.phase !== 'shop') {
    throw new AppError('VALIDATION_ERROR', 'Shop purchases are only allowed during the shop phase.', 422)
  }

  // Deduct user coins
  const remainingCoins = user.coins - item.cost
  await db.update(users).set({ coins: remainingCoins }).where(eq(users.id, userId))

  let peekCards: Card[] | undefined

  if (itemId === 'shieldToken') {
    updatePlayer(gameId, userId, { activeShield: true })
  } else if (itemId === 'comboBoost') {
    updatePlayer(gameId, userId, { comboBoostActive: true })
  } else if (itemId === 'drawPeek') {
    const { topTwo } = applyDrawPeek(state.market)
    peekCards = topTwo
  }

  return {
    itemId: item.id,
    cost: item.cost,
    remainingCoins,
    peekCards,
  }
}
