import type { Card } from '../utils/deck'
import type { Suit } from '../game/constants/cards'
import type { ClassName } from '../game/constants/classes'
import type { RuleTier } from '../game/constants/rules'

export type GameMode = 'classic' | 'progression'
export type GameStatus = 'active' | 'finished'
export type PlayerStatus = 'active' | 'eliminated' | 'spectating'
export type GamePhase = 'waiting' | 'classSelection' | 'shop' | 'roundActive' | 'roundEnded' | 'gameEnded'
export type TurnPhase = 'turnStart' | 'awaitingPlay' | 'reactionWindow'
export type ComboType = 'suitStreak' | 'numberMatch' | 'chaosCascade' | 'checkUpBurst'

export interface ActiveRuleState {
  ruleId: string
  name: string
  description: string
  tier: RuleTier
  activatedRound: number
  expiresRound: number
}

export interface ReactionWindow {
  targetUserId: string
  attackerUserId: string
  penaltyType: 'pick_2' | 'pick_3' | 'custom_effect'
  penaltyAmount: number
  expiresAtMs: number
}

export interface GamePlayer {
  reconnectUntilMs?: number | null
  hasLeft?: boolean
  connected?: boolean
  userId: string
  username: string
  cardCount: number
  status: PlayerStatus
  class: ClassName | null
  previousClass: ClassName | null
  abilityUsed: boolean
  activeShield: boolean
  comboBoostActive: boolean
  holdGroundActive?: boolean
  strikerDoubleDown?: boolean
  relentlessActive?: boolean
  mastermindComboBoost?: boolean
  cardValueSum: number
  cumulativeScore: number
}

export interface GameState {
  endReason?: 'last_player_remaining' | 'all_players_left'
  gameId: string
  roomId: string
  mode: GameMode
  round: number
  totalRounds: number | null
  phase: GamePhase
  turnPhase: TurnPhase
  status: GameStatus
  currentTurnPlayerId: string | null
  turnOrder: string[]
  isClockwise: boolean
  players: GamePlayer[]
  playerHands: Record<string, Card[]>
  market: Card[]
  discardPile: Card[]
  activeCard: Card | null
  declaredSuit: Suit | null
  activeRules: ActiveRuleState[]
  lastChaoticRound: number
  timerSeconds: number | null
  reactionWindow: ReactionWindow | null
  pendingPenalty?: number
  pendingPenaltyType?: 'pick_2' | 'pick_3' | null
  comboChainLength: number
  lastPlayedCard: Card | null
  winnerId: string | null
  roundWinnerId?: string | null
  exposedHandsTo?: Record<string, string[]>
}

export interface GameHistory {
  id: string
  gameId: string
  userId: string
  position: number
  gameMode: string
  playerCount: number
  xpEarned: number
  coinsEarned: number
  classMostUsed: string | null
  playedAt: string
}
