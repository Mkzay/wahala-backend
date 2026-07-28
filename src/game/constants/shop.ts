export interface ShopItem {
  id: string
  name: string
  description: string
  cost: number
  type: 'utility' | 'defense' | 'offense'
}

export const SHOP_ITEMS: ShopItem[] = [
  { id: 'drawPeek', name: 'Draw Peek', description: 'See the top card of the market before drawing', cost: 30, type: 'utility' },
  { id: 'shieldToken', name: 'Shield Token', description: 'Survive one elimination round', cost: 40, type: 'defense' },
  { id: 'comboBoost', name: 'Combo Boost', description: '+1 to max combo chain length this round', cost: 30, type: 'offense' },
]

export const SHOP_DRAW_PEEK = 30
export const SHOP_SHIELD_TOKEN = 40
export const SHOP_COMBO_BOOST = 30
