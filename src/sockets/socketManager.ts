import type { Server as SocketIOServer } from 'socket.io'
import { registerRoomHandlers } from './handlers/roomHandlers'
import { registerGameHandlers } from './handlers/gameHandlers'
import { registerReactionHandlers } from './handlers/reactionHandlers'

export function registerSocketHandlers(io: SocketIOServer): void {
  io.on('connection', (socket) => {
    const gameId = socket.handshake.query.gameId as string | undefined

    if (gameId) {
      socket.join(`game:${gameId}`)
    }

    const userId = socket.data.user?.sub

    if (userId) {
      socket.join(`user:${userId}`)
    }

    registerRoomHandlers(io, socket)
    registerGameHandlers(io, socket)
    registerReactionHandlers(io, socket)
  })
}
