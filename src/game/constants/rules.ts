export type RuleTier = 'light' | 'moderate' | 'chaotic'

export const MAX_ACTIVE_RULES = 2
export const CHAOTIC_RULE_COOLDOWN_ROUNDS = 2

export interface RuleDefinition {
  id: string
  name: string
  description: string
  tier: RuleTier
  lifespanRounds: number // Light: 2, Moderate: 1, Chaotic: 1
}

export const RULE_POOL: RuleDefinition[] = [
  // Light rules (Round 1-2+)
  { id: 'mirror_round', name: 'Mirror Round', description: 'Penalties reverse direction', tier: 'light', lifespanRounds: 2 },
  { id: 'suit_lock', name: 'Suit Lock', description: 'Only active suit is playable until broken', tier: 'light', lifespanRounds: 2 },
  { id: 'silent_market', name: 'Silent Market', description: 'No drawing more than once per turn', tier: 'light', lifespanRounds: 2 },
  { id: 'ace_freeze', name: 'Ace Freeze', description: 'Aces (1s) are unplayable', tier: 'light', lifespanRounds: 2 },
  { id: 'clockwise_flip', name: 'Clockwise Flip', description: 'Turn order reverses', tier: 'light', lifespanRounds: 2 },

  // Moderate rules (Round 3-4+)
  { id: 'double_market', name: 'Double Market', description: 'Draw penalty card effects are doubled', tier: 'moderate', lifespanRounds: 1 },
  { id: 'no_wilds', name: 'No Wilds', description: 'Whot (20) and General cards are unplayable', tier: 'moderate', lifespanRounds: 1 },
  { id: 'exposed_hand', name: 'Exposed Hand', description: 'All player hands are visible', tier: 'moderate', lifespanRounds: 1 },
  { id: 'one_card_max', name: 'One Card Max', description: 'Must play immediately after drawing', tier: 'moderate', lifespanRounds: 1 },
  { id: 'debt_round', name: 'Debt Round', description: 'Skipped or blocked penalties double next turn', tier: 'moderate', lifespanRounds: 1 },

  // Chaotic rules (Round 5+)
  { id: 'anarchy', name: 'Anarchy', description: 'Random turn order each turn', tier: 'chaotic', lifespanRounds: 1 },
  { id: 'full_chaos', name: 'Full Chaos', description: 'Tender inverted: lowest card value sum loses instead of highest', tier: 'chaotic', lifespanRounds: 1 },
  { id: 'whot_storm', name: 'Whot Storm', description: 'Playing a Whot card triggers a new rule spin', tier: 'chaotic', lifespanRounds: 1 },
  { id: 'swap_hands', name: 'Swap Hands', description: 'All player hands pass one position to the left', tier: 'chaotic', lifespanRounds: 1 },
  { id: 'dead_market', name: 'Dead Market', description: 'Drawing from market is disabled', tier: 'chaotic', lifespanRounds: 1 },
]

export const RULE_CONFLICTS: Array<[string, string]> = [
  ['no_wilds', 'whot_storm'],
  ['dead_market', 'double_market'],
  ['silent_market', 'one_card_max'],
]

// XP and Coin Rewards
export const XP_FIRST_PLACE = 100
export const XP_SECOND_PLACE = 60
export const XP_TENDER_LOSER = 20
export const XP_MOST_COMBOS_BONUS = 20
export const XP_MOST_CHAOS_BONUS = 20
export const CLASS_COMMITMENT_XP_BONUS = 0.10 // +10% for same class

export const COINS_WIN = 50
export const COINS_SURVIVE = 20
export const COINS_ACTION_MIN = 10
export const COINS_ACTION_MAX = 20

export const CLASS_LEVEL_THRESHOLDS = [0, 100, 250, 450, 700]
