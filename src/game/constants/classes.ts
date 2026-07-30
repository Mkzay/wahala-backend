export type ClassName = 'joker' | 'wall' | 'striker' | 'mastermind'

export interface ClassDefinition {
  id: ClassName
  name: string
  personality: string
  description: string
  color: string
  hex: string
}

export const CLASSES: Record<ClassName, ClassDefinition> = {
  joker: {
    id: 'joker',
    name: 'The Joker',
    personality: 'Trickster / Chaos',
    description: 'Unpredictable, fast, playful. Uses Mirror Play to reflect attacks and Rule Twist to change conditions.',
    color: 'Electric Yellow',
    hex: '#E9B824',
  },
  wall: {
    id: 'wall',
    name: 'The Wall',
    personality: 'Nature / Support',
    description: 'Healing, balanced, tactical. Uses Block to negate penalties and Hold Ground to reduce draw penalties.',
    color: 'Palm Green',
    hex: '#3E8E63',
  },
  striker: {
    id: 'striker',
    name: 'The Striker',
    personality: 'Warrior / Aggro',
    description: 'Energetic, loud, aggressive. Uses Double Down to double attack cards and Relentless to chain plays.',
    color: 'Burnt Orange',
    hex: '#D96C2D',
  },
  mastermind: {
    id: 'mastermind',
    name: 'The Mastermind',
    personality: 'Mystic / Control',
    description: 'Intelligent, tactical. Uses Perfect Setup to swap with market and Combo Boost for extra card impact.',
    color: 'Lagoon Blue',
    hex: '#2F7CBB',
  },
}

export const REACTION_WINDOW_MS = 5000
export const TURN_TIMER_DEFAULT_MS = 20000
export const HOST_DISCONNECT_GRACE_MS = 60000
export const CLASS_COMMITMENT_BONUS = 0.10
export const MAX_ACTIVE_RULES = 2
export const CHAOTIC_RULE_COOLDOWN_ROUNDS = 2
