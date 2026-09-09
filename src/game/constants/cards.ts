export const SUITS = ['Circle', 'Cross', 'Triangle', 'Square', 'Star'] as const
export type Suit = typeof SUITS[number] | 'Wild'

export const CARD_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const
export type CardNumber = typeof CARD_NUMBERS[number] | 20 | 50 | 51 | 52 | 53

export type ActionCardType =
  | 'normal'
  | 'hold_on'          // Number 1 - Same player plays again
  | 'pick_2'           // Number 2 - Next player draws 2
  | 'pick_3'           // Number 5 - Next player draws 3
  | 'suspension'       // Number 8 - Skip next player
  | 'general_market'   // Number 14 - All other players draw 1
  | 'whot'             // Number 20 - Wild card, declare new active shape
  | 'power_mirror'     // Power card - Reflect next effect
  | 'power_chaos_swap' // Power card - Swap hands with any player
  | 'power_time_freeze'// Power card - Skip all other players, play again
  | 'power_target_lock'// Power card - Target lock player for next 2 effects

export const ACTION_CARD_NUMBERS: Record<number, ActionCardType> = {
  1: 'hold_on',
  2: 'pick_2',
  5: 'pick_3',
  8: 'suspension',
  14: 'general_market',
  20: 'whot',
}

export function getDeckCount(playerCount: number): number {
  if (playerCount <= 5) return 1
  if (playerCount <= 10) return 2
  return 3
}
