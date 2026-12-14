import type { GamePlayer, GameMode, ActiveRuleState } from '../../types/game'

export interface TenderPlayerResult {
  userId: string
  username: string
  cardValueSum: number
  position: number
  eliminated: boolean
  roundScoreAdded: number
  cumulativeScore: number
}

export interface TenderResolution {
  winnerId: string | null
  loserId: string | null
  endCondition: 'check_up' | 'market_exhausted' | 'last_player_remaining' | 'all_players_left'
  playerResults: TenderPlayerResult[]
}

export function resolveRoundTender(
  players: GamePlayer[],
  checkUpPlayerId: string | null,
  gameMode: GameMode,
  activeRules: ActiveRuleState[],
): TenderResolution {
  const activePlayers = players.filter((p) => p.status === 'active')

  if (activePlayers.length === 0) {
    return {
      winnerId: null,
      loserId: null,
      endCondition: 'market_exhausted',
      playerResults: [],
    }
  }

  const isFullChaosActive = activeRules.some((r) => r.ruleId === 'full_chaos')

  // Sort players by cardValueSum ascending (lowest score = best)
  const sorted = [...activePlayers].sort((a, b) => a.cardValueSum - b.cardValueSum)

  // Determine round winner & tender loser
  let winnerId = checkUpPlayerId
  let loserId: string | null = null

  if (isFullChaosActive) {
    if (!winnerId) {
      // Under Full Chaos when market exhausted, highest card score wins
      winnerId = sorted[sorted.length - 1].userId
    }
    if (activePlayers.length > 1) {
      // Loser is lowest non-winner
      const nonWinners = sorted.filter((p) => p.userId !== winnerId)
      loserId = nonWinners[0]?.userId ?? null
    }
  } else {
    if (!winnerId) {
      // Standard: lowest card score wins
      winnerId = sorted[0].userId
    }
    if (activePlayers.length > 1) {
      // Standard: highest card score non-winner loses
      const nonWinners = sorted.filter((p) => p.userId !== winnerId)
      loserId = nonWinners[nonWinners.length - 1]?.userId ?? null
    }
  }

  // Map player results & handle Classic vs Progression mode
  const playerResults: TenderPlayerResult[] = activePlayers.map((player) => {
    const isLoser = player.userId === loserId
    const shouldEliminate = gameMode === 'classic' && isLoser
    const pos = sorted.findIndex((p) => p.userId === player.userId) + 1

    return {
      userId: player.userId,
      username: player.username,
      cardValueSum: player.cardValueSum,
      position: pos,
      eliminated: shouldEliminate,
      roundScoreAdded: player.cardValueSum,
      cumulativeScore: player.cumulativeScore + player.cardValueSum,
    }
  })

  return {
    winnerId,
    loserId,
    endCondition: checkUpPlayerId ? 'check_up' : 'market_exhausted',
    playerResults,
  }
}
