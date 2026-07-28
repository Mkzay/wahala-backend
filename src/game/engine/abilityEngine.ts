export type ClassName = 'joker' | 'wall' | 'striker' | 'mastermind'

export interface Ability {
  id: string
  name: string
  className: ClassName
  description: string
  cooldownRounds: number
  levelRequired: number
}

const ABILITIES: Record<string, Ability> = {
  joker_shift: {
    id: 'joker_shift',
    name: 'Suit Shift',
    className: 'joker',
    description: 'Change the active card suit to any suit of your choice',
    cooldownRounds: 1,
    levelRequired: 1,
  },
  wall_barrier: {
    id: 'wall_barrier',
    name: 'Barrier',
    className: 'wall',
    description: 'Skip your next turn without drawing a penalty card',
    cooldownRounds: 2,
    levelRequired: 1,
  },
  striker_force: {
    id: 'striker_force',
    name: 'Force Play',
    className: 'striker',
    description: 'Force the next player to play a specific suit',
    cooldownRounds: 2,
    levelRequired: 1,
  },
  mastermind_peek: {
    id: 'mastermind_peek',
    name: 'Mind Peek',
    className: 'mastermind',
    description: 'View the next player\'s hand',
    cooldownRounds: 3,
    levelRequired: 1,
  },
}

export function getAbility(abilityId: string): Ability | null {
  return ABILITIES[abilityId] ?? null
}

export function getClassAbilities(className: ClassName): Ability[] {
  return Object.values(ABILITIES).filter((a) => a.className === className)
}

export function validateAbilityUse(
  abilityId: string,
  className: ClassName | null,
  classLevel: number,
  abilityAlreadyUsed: boolean,
): { valid: boolean; reason?: string } {
  const ability = ABILITIES[abilityId]

  if (!ability) {
    return { valid: false, reason: 'Ability not found' }
  }

  if (ability.className !== className) {
    return { valid: false, reason: 'Ability does not belong to your class' }
  }

  if (classLevel < ability.levelRequired) {
    return { valid: false, reason: 'Class level too low for this ability' }
  }

  if (abilityAlreadyUsed) {
    return { valid: false, reason: 'Ability already used this round' }
  }

  return { valid: true }
}
