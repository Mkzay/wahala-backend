export interface TenderPlayer {
  userId: string
  cardValueSum: number
  status: string
  turnOrderIndex: number
}

export interface TenderCalculation {
  positions: Array<{ userId: string; position: number; cardValueSum: number }>
  winnerId: string | null
  loserId: string | null
  endCondition: 'check_up' | 'market_exhausted'
}

export function calculateTender(players: TenderPlayer[]): TenderCalculation {
  const activePlayers = players
    .filter((p) => p.status === 'active')
    .map((p, index) => ({ ...p, turnOrderIndex: index }))

  if (activePlayers.length === 0) {
    return {
      positions: [],
      winnerId: null,
      loserId: null,
      endCondition: 'market_exhausted',
    }
  }

  const sorted = [...activePlayers].sort((a, b) => {
    const sumDiff = a.cardValueSum - b.cardValueSum

    if (sumDiff !== 0) return sumDiff

    return a.turnOrderIndex - b.turnOrderIndex
  })

  const positions = sorted.map((player, index) => ({
    userId: player.userId,
    position: index + 1,
    cardValueSum: player.cardValueSum,
  }))

  return {
    positions,
    winnerId: sorted[0]?.userId ?? null,
    loserId: sorted[sorted.length - 1]?.userId ?? null,
    endCondition: 'check_up',
  }
}
