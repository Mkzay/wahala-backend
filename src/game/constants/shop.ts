export interface ShopItem {
  id: string
  name: string
  description: string
  cost: number
  type: 'utility' | 'defense' | 'offense'
}

export const SHOP_ITEMS: ShopItem[] = [
  {
    id: 'drawPeek',
    name: 'Draw Peek',
    description: 'See the next 2 market cards and rearrange them',
    cost: 30,
    type: 'utility',
  },
  {
    id: 'shieldToken',
    name: 'Shield Token',
    description: 'Auto-block one penalty targeting you this round',
    cost: 40,
    type: 'defense',
  },
  {
    id: 'comboBoost',
    name: 'Combo Boost',
    description: 'Your next combo\'s final card gains +1 to its effect',
    cost: 30,
    type: 'offense',
  },
]
