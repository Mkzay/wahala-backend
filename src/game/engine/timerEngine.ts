import { logger } from '../../config/logger'

interface TimerEntry {
  gameId: string
  playerId: string
  timeout: ReturnType<typeof setTimeout>
  startedAt: number
  durationMs: number
}

const activeTimers = new Map<string, TimerEntry>()

export function startTurnTimer(
  gameId: string,
  playerId: string,
  durationMs: number,
  onTimeout: (gameId: string, playerId: string) => void,
): void {
  cancelTurnTimer(gameId)

  const timeout = setTimeout(() => {
    activeTimers.delete(gameId)
    logger.warn({ gameId, playerId }, 'Turn timer expired')
    onTimeout(gameId, playerId)
  }, durationMs)

  activeTimers.set(gameId, {
    gameId,
    playerId,
    timeout,
    startedAt: Date.now(),
    durationMs,
  })
}

export function cancelTurnTimer(gameId: string): void {
  const existing = activeTimers.get(gameId)

  if (existing) {
    clearTimeout(existing.timeout)
    activeTimers.delete(gameId)
  }
}

export function getRemainingTime(gameId: string): number | null {
  const timer = activeTimers.get(gameId)

  if (!timer) {
    return null
  }

  const elapsed = Date.now() - timer.startedAt

  return Math.max(0, timer.durationMs - elapsed)
}

export function hasActiveTimer(gameId: string): boolean {
  return activeTimers.has(gameId)
}
