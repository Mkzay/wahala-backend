import type { Server, Socket } from 'socket.io'
import { getGameState, updatePlayer } from '../game/state/gameState'
import { leaveGame } from '../services/gameDepartureService'
import { HOST_DISCONNECT_GRACE_MS } from '../game/constants/classes'
import { eventBus } from '../services/eventBus'
import { logger } from '../config/logger'

const reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>()
function cancelReconnect(key: string): void {
  const timer = reconnectTimers.get(key)
  if (timer) clearTimeout(timer)
  reconnectTimers.delete(key)
}

/** A lost transport reserves the seat for 60 seconds; explicit Leave forfeits immediately. */
export function registerGamePresence(io: Server, socket: Socket): void {
  const userId: string | undefined = socket.data.user?.sub
  if (!userId) return
  const tracked = new Set<string>()
  const observe = (gameId: unknown): void => {
    if (typeof gameId !== 'string') return
    const state = getGameState(gameId)
    const player = state?.players.find(p => p.userId === userId)
    if (!state || state.status === 'finished' || !player || player.status === 'spectating' || player.hasLeft) return
    tracked.add(gameId)
    const key = JSON.stringify([gameId, userId])
    if (player.connected === false && player.reconnectUntilMs && player.reconnectUntilMs <= Date.now()) {
      // A late connection cannot cancel a deadline while its departure is queued.
      cancelReconnect(key)
      void leaveGame(gameId, userId, player.reconnectUntilMs).catch(err => logger.error({ err, gameId, userId }, 'Disconnect forfeiture failed'))
      return
    }
    cancelReconnect(key)
    const wasDisconnected = player.connected === false
    updatePlayer(gameId, userId, { connected: true, reconnectUntilMs: null })
    if (wasDisconnected) io.to(`game:${gameId}`).emit('player:reconnected', { gameId, userId })
  }
  observe(socket.handshake.query.gameId)
  socket.on('game:join', (data: { gameId?: unknown } | undefined) => observe(data?.gameId))
  socket.on('game:state:request', (data: { gameId?: unknown } | undefined) => observe(data?.gameId))
  socket.on('disconnecting', () => {
    // A second tab for the same player still counts as present. Spectators never count.
    for (const gameId of tracked) {
      const another = Array.from(io.sockets.sockets.values()).some(other =>
        other.id !== socket.id && other.data.user?.sub === userId && other.rooms.has(`game:${gameId}`))
      const state = getGameState(gameId)
      if (another || !state || state.status === 'finished' || state.players.find(p => p.userId === userId)?.hasLeft) continue
      const player = state.players.find(p => p.userId === userId)
      if (!player || player.status !== 'active') continue
      const key = JSON.stringify([gameId, userId])
      const deadline = player.connected === false && player.reconnectUntilMs ? player.reconnectUntilMs : Date.now() + HOST_DISCONNECT_GRACE_MS
      cancelReconnect(key)
      updatePlayer(gameId, userId, { connected: false, reconnectUntilMs: deadline })
      const timer = setTimeout(() => {
        reconnectTimers.delete(key)
        void leaveGame(gameId, userId, deadline).catch(err => logger.error({ err, gameId, userId }, 'Disconnect forfeiture failed'))
      }, Math.max(0, deadline - Date.now()))
      timer.unref?.()
      reconnectTimers.set(key, timer)
      io.to(`game:${gameId}`).except(socket.id).emit('player:disconnected', { gameId, playerId: userId })
      eventBus.emit('player:disconnected', { gameId, userId })
    }
  })
}
