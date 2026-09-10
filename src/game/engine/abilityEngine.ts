import type { ClassName } from '../constants/classes'

export interface Ability {
  id: string
  name: string
  className: ClassName
  description: string
  tier: 'moderate'
}

export const ABILITIES: Record<string, Ability> = {
  // Joker abilities
  mirror_play: {
    id: 'mirror_play',
    name: 'Mirror Play',
    className: 'joker',
    description: 'When targeted by a penalty, reflect it to the original attacker or chosen player (1 per round).',
    tier: 'moderate',
  },
  rule_twist: {
    id: 'rule_twist',
    name: 'Rule Twist',
    className: 'joker',
    description: 'Temporarily change the active suit or number for the next player only.',
    tier: 'moderate',
  },
  // Wall abilities
  block: {
    id: 'block',
    name: 'Block',
    className: 'wall',
    description: 'Negate any one incoming penalty or effect targeting you.',
    tier: 'moderate',
  },
  hold_ground: {
    id: 'hold_ground',
    name: 'Hold Ground',
    className: 'wall',
    description: 'When forced to draw cards, reduce the amount by half (rounded up).',
    tier: 'moderate',
  },
  // Striker abilities
  double_down: {
    id: 'double_down',
    name: 'Double Down',
    className: 'striker',
    description: 'Double the effect of penalty cards you play (Pick 2 -> Pick 4, Pick 3 -> Pick 6).',
    tier: 'moderate',
  },
  relentless: {
    id: 'relentless',
    name: 'Relentless',
    className: 'striker',
    description: 'After a successful attack on another player, immediately play one more valid card.',
    tier: 'moderate',
  },
  // Mastermind abilities
  perfect_setup: {
    id: 'perfect_setup',
    name: 'Perfect Setup',
    className: 'mastermind',
    description: 'Swap one card in your hand with one blind draw from the market.',
    tier: 'moderate',
  },
  combo_boost: {
    id: 'combo_boost',
    name: 'Combo Boost',
    className: 'mastermind',
    description: 'When you play a combo, the final card in the sequence gains +1 to its effect.',
    tier: 'moderate',
  },
  mind_read: {
    id: 'mind_read',
    name: 'Mind Read',
    className: 'mastermind',
    description: 'Clairvoyance: peek at an opponent\'s secret hand cards for this turn.',
    tier: 'moderate',
  },
}

export const ALIASES: Record<string, string> = {
  // Joker
  'mirror_play': 'mirror_play',
  'rule_twist': 'rule_twist',
  'chaos leap': 'mirror_play',
  'joker': 'mirror_play',
  // Wall
  'block': 'block',
  'hold_ground': 'hold_ground',
  'iron block': 'block',
  'wall': 'block',
  // Striker
  'double_down': 'double_down',
  'relentless': 'relentless',
  'double strike': 'double_down',
  'striker': 'double_down',
  // Mastermind
  'perfect_setup': 'perfect_setup',
  'combo_boost': 'combo_boost',
  'mind_read': 'mind_read',
  'mind read': 'mind_read',
  'clairvoyance': 'mind_read',
  'mastermind': 'perfect_setup',
}

export function getAbility(abilityId: string): Ability | null {
  const normalizedKey = abilityId.toLowerCase().replace(/_/g, ' ').trim()
  const mappedId = ALIASES[abilityId] ?? ALIASES[normalizedKey] ?? abilityId
  return ABILITIES[mappedId] ?? null
}

export function getClassAbilities(className: ClassName): Ability[] {
  return Object.values(ABILITIES).filter((a) => a.className === className)
}

export function validateAbilityUse(
  abilityId: string,
  className: ClassName | null,
  abilityAlreadyUsed: boolean,
): { valid: boolean; reason?: string } {
  const ability = getAbility(abilityId)

  if (!ability) {
    if (className) {
      const classAbilities = getClassAbilities(className)
      if (classAbilities.length > 0) {
        if (abilityAlreadyUsed) {
          return { valid: false, reason: 'You have already used your class ability for this round' }
        }
        return { valid: true }
      }
    }
    return { valid: false, reason: 'Ability not found' }
  }

  if (ability.className !== className) {
    return { valid: false, reason: `Ability ${ability.name} belongs to ${ability.className}, but you are a ${className ?? 'none'}` }
  }

  if (abilityAlreadyUsed) {
    return { valid: false, reason: 'You have already used your class ability for this round' }
  }

  return { valid: true }
}
