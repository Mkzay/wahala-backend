import { logger } from '../../config/logger'
import { TURN_TIMER_DEFAULT_MS, REACTION_WINDOW_MS, HOST_DISCONNECT_GRACE_MS } from '../constants/classes'

interface TimerEntry {
  key: string
  timeout: ReturnType<typeof setTimeout>
  startedAt: number
  durationMs: number
}

const activeTimers = new Map<string, TimerEntry>()

export function startTurnTimer(
  gameId: string,
  playerId: string,
  onTimeout: (gameId: string, playerId: string) => void,
  durationMs: number = TURN_TIMER_DEFAULT_MS,
): void {
  const key = `turn:${gameId}`
  cancelTimer(key)

  const timeout = setTimeout(() => {
    activeTimers.delete(key)
    logger.info({ gameId, playerId }, 'Turn timer expired')
    onTimeout(gameId, playerId)
  }, durationMs)

  activeTimers.set(key, {
    key,
    timeout,
    startedAt: Date.now(),
    durationMs,
  })
}

export function startReactionTimer(
  gameId: string,
  targetUserId: string,
  onTimeout: (gameId: string, targetUserId: string) => void,
  durationMs: number = REACTION_WINDOW_MS,
): void {
  const key = `reaction:${gameId}`
  cancelTimer(key)

  const timeout = setTimeout(() => {
    activeTimers.delete(key)
    logger.info({ gameId, targetUserId }, 'Reaction window expired')
    onTimeout(gameId, targetUserId)
  }, durationMs)

  activeTimers.set(key, {
    key,
    timeout,
    startedAt: Date.now(),
    durationMs,
  })
}

export function startHostDisconnectTimer(
  gameId: string,
  hostUserId: string,
  onTimeout: (gameId: string, hostUserId: string) => void,
  durationMs: number = HOST_DISCONNECT_GRACE_MS,
): void {
  const key = `host_dc:${gameId}`
  cancelTimer(key)

  const timeout = setTimeout(() => {
    activeTimers.delete(key)
    logger.info({ gameId, hostUserId }, 'Host disconnect grace period expired')
    onTimeout(gameId, hostUserId)
  }, durationMs)

  activeTimers.set(key, {
    key,
    timeout,
    startedAt: Date.now(),
    durationMs,
  })
}

export function cancelTimer(key: string): void {
  const existing = activeTimers.get(key)
  if (existing) {
    clearTimeout(existing.timeout)
    activeTimers.delete(key)
  }
}

export function cancelTurnTimer(gameId: string): void {
  cancelTimer(`turn:${gameId}`)
}

export function cancelReactionTimer(gameId: string): void {
  cancelTimer(`reaction:${gameId}`)
}

export function cancelHostDisconnectTimer(gameId: string): void {
  cancelTimer(`host_dc:${gameId}`)
}

export function getRemainingTime(key: string): number | null {
  const timer = activeTimers.get(key)
  if (!timer) return null
  const elapsed = Date.now() - timer.startedAt
  return Math.max(0, timer.durationMs - elapsed)
}
