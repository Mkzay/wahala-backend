import type { Server as SocketIOServer } from 'socket.io'
import { registerRoomHandlers } from './handlers/roomHandlers'
import { registerGameHandlers } from './handlers/gameHandlers'
import { registerReactionHandlers } from './handlers/reactionHandlers'
import { logger } from '../config/logger'

export function registerSocketHandlers(io: SocketIOServer): void {
  io.on('connection', (socket) => {
    const gameId = socket.handshake.query.gameId as string | undefined
    const userId = socket.data.user?.sub

    if (gameId) {
      socket.join(`game:${gameId}`)
    }

    if (userId) {
      socket.join(`user:${userId}`)
    }

    logger.info({ socketId: socket.id, userId, gameId }, `[WS] Client connected (User: ${userId ?? 'anonymous'}, Game: ${gameId ?? 'none'})`)

    registerRoomHandlers(io, socket)
    registerGameHandlers(io, socket)
    registerReactionHandlers(io, socket)

    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, userId, reason }, `[WS] Client disconnected (${reason})`)
    })
  })
}
