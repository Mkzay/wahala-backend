export interface ShopItem {
  id: string
  name: string
  description: string
  cost: number
  type: 'utility' | 'defense' | 'offense'
}

const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'drawPeek',
    name: 'Draw Peek',
    description: 'See the top card of the market before drawing',
    cost: 30,
    type: 'utility',
  },
  {
    id: 'shieldToken',
    name: 'Shield Token',
    description: 'Survive one elimination round',
    cost: 40,
    type: 'defense',
  },
  {
    id: 'comboBoost',
    name: 'Combo Boost',
    description: '+1 to max combo chain length this round',
    cost: 30,
    type: 'offense',
  },
]

export function getAvailableItems(): ShopItem[] {
  return [...SHOP_ITEMS]
}

export function getItemById(itemId: string): ShopItem | undefined {
  return SHOP_ITEMS.find((item) => item.id === itemId)
}

export function applyItemEffect(itemId: string, playerState: Record<string, unknown>): Record<string, unknown> {
  switch (itemId) {
    case 'shieldToken':
      return { ...playerState, hasShield: true }
    case 'comboBoost':
      return { ...playerState, comboBoost: true }
    default:
      return playerState
  }
}
