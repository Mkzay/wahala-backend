import type { GameState, GamePlayer } from '../types/game'

export interface TenderResult {
  winnerId: string | null
  loserId: string | null
  positions: Array<{ userId: string; position: number }>
  endCondition: 'check_up' | 'market_exhausted'
}

export interface RoundResult {
  roundId: string
  gameId: string
  roundNumber: number
  tender: TenderResult
}

export async function endRound(gameId: string): Promise<RoundResult> {
  // TODO: Implement full round end flow
  // 1. Calculate tender
  // 2. Award XP and coins
  // 3. Check for game end
  // 4. Persist results to database
  // 5. Broadcast results via event bus

  return {
    roundId: '',
    gameId,
    roundNumber: 0,
    tender: {
      winnerId: null,
      loserId: null,
      positions: [],
      endCondition: 'check_up',
    },
  }
}

export function calculateTender(players: GamePlayer[]): TenderResult {
  const activePlayers = players.filter((p) => p.status === 'active')

  if (activePlayers.length === 0) {
    return {
      winnerId: null,
      loserId: null,
      positions: [],
      endCondition: 'market_exhausted',
    }
  }

  const sorted = [...activePlayers].sort((a, b) => a.cardValueSum - b.cardValueSum)

  const positions = sorted.map((player, index) => ({
    userId: player.userId,
    position: index + 1,
  }))

  const winnerId = sorted[0]?.userId ?? null
  const loserId = sorted[sorted.length - 1]?.userId ?? null

  return {
    winnerId,
    loserId,
    positions,
    endCondition: 'check_up',
  }
}

export async function awardXPAndCoins(gameId: string, roundResult: RoundResult): Promise<void> {
  // TODO: Calculate and apply XP/coins for each player
  // Use xpService for calculations
  // Update game_players and round_results tables
}

export async function checkGameEnd(gameId: string): Promise<boolean> {
  // TODO: Check if game should end based on game mode
  // Classic: only one player remaining
  // Progression: all rounds completed
  return false
}
