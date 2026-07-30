import type { Card } from '../../utils/deck'

export type ComboType = 'suitStreak' | 'numberMatch' | 'chaosCascade' | 'checkUpBurst'

export interface Combo {
  type: ComboType
  playerId: string
  chainLength: number
  bonusXp: number
}

export interface ComboContext {
  playedCard: Card
  previousCard: Card | null
  comboChainLength: number
  hasMastermindComboBoost?: boolean
}

const COMBO_XP_BONUS: Record<ComboType, number> = {
  suitStreak: 15,
  numberMatch: 10,
  chaosCascade: 25,
  checkUpBurst: 30,
}

export function detectCombo(context: ComboContext, playerId: string): Combo | null {
  if (!context.previousCard) {
    return null
  }

  // Same number played consecutively
  if (context.playedCard.number === context.previousCard.number && context.playedCard.number < 20) {
    const chainLength = context.comboChainLength + 1
    return {
      type: 'numberMatch',
      playerId,
      chainLength,
      bonusXp: COMBO_XP_BONUS.numberMatch,
    }
  }

  // Rapid same suit
  if (context.playedCard.suit === context.previousCard.suit && context.playedCard.suit !== 'Wild') {
    const chainLength = context.comboChainLength + 1
    if (chainLength >= 2) {
      return {
        type: 'suitStreak',
        playerId,
        chainLength,
        bonusXp: COMBO_XP_BONUS.suitStreak,
      }
    }
  }

  return null
}

export function calculateStackedPenalty(
  playedCardType: string,
  existingPenalty: number,
  isDoubleDown: boolean,
  isDoubleMarketRule: boolean,
  hasMastermindComboBoost: boolean,
): number {
  let baseAddition = 0
  if (playedCardType === 'pick_2') baseAddition = 2
  if (playedCardType === 'pick_3') baseAddition = 3

  if (isDoubleDown) {
    baseAddition *= 2
  }

  if (isDoubleMarketRule) {
    baseAddition *= 2
  }

  if (hasMastermindComboBoost && baseAddition > 0) {
    baseAddition += 1
  }

  return existingPenalty + baseAddition
}
