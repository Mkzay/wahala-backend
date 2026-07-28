export type GameMode = 'classic' | 'progression'
export type GameStatus = 'active' | 'finished'
export type RuleType = 'light' | 'moderate' | 'chaotic'
export type PlayerStatus = 'active' | 'eliminated' | 'spectating'
export type GamePhase = 'waiting' | 'classSelection' | 'shop' | 'roundActive' | 'roundEnded' | 'gameEnded'
export type TurnPhase = 'turnStart' | 'awaitingPlay' | 'reactionWindow'
export type ComboType = 'suitStreak' | 'numberMatch' | 'chaosCascade' | 'checkUpBurst'

export interface GameState {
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
  players: GamePlayer[]
  activeRules: string[]
  marketCount: number
  deckCount: number
  timerSeconds: number | null
  reactionWindowEndsAtMs: number | null
  comboChainLength: number
  winnerId: string | null
}

export interface GamePlayer {
  userId: string
  username: string
  cardCount: number
  status: PlayerStatus
  class: string | null
  abilityUsed: boolean
  cardValueSum: number
}
