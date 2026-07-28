const MAX_ACTIVE_RULES = 2
const CHAOTIC_RULE_COOLDOWN_ROUNDS = 2

export type RuleTier = 'light' | 'moderate' | 'chaotic'

export interface GameRule {
  id: string
  name: string
  description: string
  tier: RuleTier
}

const RULE_POOL: GameRule[] = [
  { id: 'reverse_order', name: 'Reverse Order', description: 'Turn order reverses', tier: 'light' },
  { id: 'skip_one', name: 'Skip One', description: 'Every second player is skipped', tier: 'light' },
  { id: 'double_draw', name: 'Double Draw', description: 'Drawing from market draws 2 cards', tier: 'moderate' },
  { id: 'wild_suit', name: 'Wild Suit', description: 'All suits are considered matching', tier: 'moderate' },
  { id: 'silent_round', name: 'Silent Round', description: 'No abilities can be used', tier: 'moderate' },
  { id: 'chaos_swap', name: 'Chaos Swap', description: 'All players pass one card left', tier: 'chaotic' },
  { id: 'blind_play', name: 'Blind Play', description: 'Cards are played face down', tier: 'chaotic' },
  { id: 'tender_double', name: 'Tender Double', description: 'Tender loser takes double penalty', tier: 'chaotic' },
]

export function getRandomRule(excludeIds: string[]): GameRule | null {
  const available = RULE_POOL.filter((r) => !excludeIds.includes(r.id))

  if (available.length === 0) {
    return null
  }

  return available[Math.floor(Math.random() * available.length)]
}

export function canActivateRule(
  activeRules: GameRule[],
  newRuleTier: RuleTier,
  lastChaoticRound: number,
  currentRound: number,
): { allowed: boolean; reason?: string } {
  if (activeRules.length >= MAX_ACTIVE_RULES) {
    return { allowed: false, reason: `Maximum ${MAX_ACTIVE_RULES} active rules` }
  }

  if (newRuleTier === 'chaotic' && currentRound - lastChaoticRound < CHAOTIC_RULE_COOLDOWN_ROUNDS) {
    return { allowed: false, reason: 'Chaotic rules are on cooldown' }
  }

  return { allowed: true }
}

export function removeExpiredRules(activeRules: GameRule[], currentRound: number): GameRule[] {
  return activeRules.filter((rule) => {
    if (rule.tier === 'chaotic') {
      return false
    }

    return true
  })
}

export { MAX_ACTIVE_RULES, CHAOTIC_RULE_COOLDOWN_ROUNDS }
