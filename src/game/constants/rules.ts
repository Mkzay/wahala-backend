export type RuleTier = 'light' | 'moderate' | 'chaotic'

export interface RuleDefinition {
  id: string
  name: string
  description: string
  tier: RuleTier
}

export const RULE_POOL: RuleDefinition[] = [
  { id: 'reverse_order', name: 'Reverse Order', description: 'Turn order reverses', tier: 'light' },
  { id: 'skip_one', name: 'Skip One', description: 'Every second player is skipped', tier: 'light' },
  { id: 'double_draw', name: 'Double Draw', description: 'Drawing from market draws 2 cards', tier: 'moderate' },
  { id: 'wild_suit', name: 'Wild Suit', description: 'All suits are considered matching', tier: 'moderate' },
  { id: 'silent_round', name: 'Silent Round', description: 'No abilities can be used', tier: 'moderate' },
  { id: 'chaos_swap', name: 'Chaos Swap', description: 'All players pass one card left', tier: 'chaotic' },
  { id: 'blind_play', name: 'Blind Play', description: 'Cards are played face down', tier: 'chaotic' },
  { id: 'tender_double', name: 'Tender Double', description: 'Tender loser takes double penalty', tier: 'chaotic' },
]

export const XP_FIRST_PLACE = 100
export const XP_SECOND_PLACE = 60
export const XP_TENDER_LOSER = 20
export const XP_MOST_COMBOS_BONUS = 20
export const XP_MOST_CHAOS_BONUS = 20

export const COINS_WIN = 50
export const COINS_SURVIVE = 20
export const COINS_ACTION_MIN = 10
export const COINS_ACTION_MAX = 20

export const SHOP_DRAW_PEEK = 30
export const SHOP_SHIELD_TOKEN = 40
export const SHOP_COMBO_BOOST = 30

export const CLASS_LEVEL_THRESHOLDS = [0, 100, 250, 450, 700, 1000]

export const MAX_COMBO_CHAIN_LENGTH = 3
export const COMBO_SUIT_STREAK_MIN = 3
export const COMBO_NUMBER_MATCH_MIN = 2
export const COMBO_CHAOS_CASCADE_MAX = 3
