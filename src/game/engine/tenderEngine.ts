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
  endCondition: 'check_up' | 'market_exhausted'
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

  // Determine round winner
  let winnerId = checkUpPlayerId
  if (!winnerId) {
    // If market exhausted, lowest card score wins
    winnerId = sorted[0].userId
  }

  // Determine tender loser
  let loserId: string | null = null
  if (activePlayers.length > 1) {
    if (isFullChaosActive) {
      // Inverted: lowest card score loses
      loserId = sorted[0].userId
    } else {
      // Standard: highest card score loses
      loserId = sorted[sorted.length - 1].userId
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
