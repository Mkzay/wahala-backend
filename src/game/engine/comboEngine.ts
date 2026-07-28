export type ComboType = 'suitStreak' | 'numberMatch' | 'chaosCascade' | 'checkUpBurst'

export interface Combo {
  type: ComboType
  playerId: string
  chainLength: number
  bonusXp: number
}

export interface ComboDetectionContext {
  playedCard: { number: number; suit: string }
  previousCard: { number: number; suit: string } | null
  comboChainLength: number
  activeRules: string[]
}

const SUIT_STREAK_MIN = 3
const NUMBER_MATCH_MIN = 2
const MAX_CHAIN_LENGTH = 3
const CHAOS_CASCADE_MAX = 3

const COMBO_BONUS_XP: Record<ComboType, number> = {
  suitStreak: 15,
  numberMatch: 10,
  chaosCascade: 25,
  checkUpBurst: 30,
}

export function detectCombo(context: ComboDetectionContext): Combo | null {
  if (!context.previousCard) {
    return null
  }

  if (context.comboChainLength >= MAX_CHAIN_LENGTH) {
    return null
  }

  const suitStreakCombo = detectSuitStreak(context)

  if (suitStreakCombo) {
    return suitStreakCombo
  }

  const numberMatchCombo = detectNumberMatch(context)

  if (numberMatchCombo) {
    return numberMatchCombo
  }

  if (context.activeRules.includes('chaos_swap') && context.comboChainLength < CHAOS_CASCADE_MAX) {
    return {
      type: 'chaosCascade',
      playerId: '',
      chainLength: context.comboChainLength + 1,
      bonusXp: COMBO_BONUS_XP.chaosCascade,
    }
  }

  return null
}

function detectSuitStreak(context: ComboDetectionContext): Combo | null {
  if (context.playedCard.suit !== context.previousCard?.suit) {
    return null
  }

  const streakLength = context.comboChainLength + 1

  if (streakLength < SUIT_STREAK_MIN) {
    return null
  }

  return {
    type: 'suitStreak',
    playerId: '',
    chainLength: streakLength,
    bonusXp: COMBO_BONUS_XP.suitStreak,
  }
}

function detectNumberMatch(context: ComboDetectionContext): Combo | null {
  if (context.playedCard.number !== context.previousCard?.number) {
    return null
  }

  const matchLength = context.comboChainLength + 1

  if (matchLength < NUMBER_MATCH_MIN) {
    return null
  }

  return {
    type: 'numberMatch',
    playerId: '',
    chainLength: matchLength,
    bonusXp: COMBO_BONUS_XP.numberMatch,
  }
}

export function resolveCombo(combo: Combo, activeRules: string[]): { applyImmediate: boolean; bonusMultiplier: number } {
  switch (combo.type) {
    case 'checkUpBurst':
      return { applyImmediate: true, bonusMultiplier: 2.0 }
    case 'chaosCascade':
      return { applyImmediate: true, bonusMultiplier: 1.5 }
    default:
      return { applyImmediate: false, bonusMultiplier: 1.0 }
  }
}

export { MAX_CHAIN_LENGTH, SUIT_STREAK_MIN, NUMBER_MATCH_MIN, CHAOS_CASCADE_MAX }
