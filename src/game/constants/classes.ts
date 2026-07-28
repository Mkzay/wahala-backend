export type ClassName = 'joker' | 'wall' | 'striker' | 'mastermind'

export interface ClassDefinition {
  id: ClassName
  name: string
  description: string
  color: string
}

export const CLASSES: Record<ClassName, ClassDefinition> = {
  joker: {
    id: 'joker',
    name: 'Joker',
    description: 'Manipulates suits and forces reactions',
    color: '#E8500A',
  },
  wall: {
    id: 'wall',
    name: 'Wall',
    description: 'Defensive player with barriers and shields',
    color: '#378ADD',
  },
  striker: {
    id: 'striker',
    name: 'Striker',
    description: 'Aggressive player who controls opponents',
    color: '#E24B4A',
  },
  mastermind: {
    id: 'mastermind',
    name: 'Mastermind',
    description: 'Strategic player with information advantage',
    color: '#9B59B6',
  },
}

export const REACTION_WINDOW_MS = 5000
export const CLASS_COMMITMENT_BONUS = 0.10
export const MAX_ACTIVE_RULES = 2
export const CHAOTIC_RULE_COOLDOWN_ROUNDS = 2
