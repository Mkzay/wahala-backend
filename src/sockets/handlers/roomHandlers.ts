import type { Server as SocketIOServer, Socket } from 'socket.io'
import { logger } from '../../config/logger'
import * as roomService from '../../services/roomService'

export function registerRoomHandlers(io: SocketIOServer, socket: Socket): void {
  socket.on('room:ready', async (data: { roomId: string }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      const result = await roomService.setReady(data.roomId, userId)
      io.to(`game:${data.roomId}`).emit('lobby:playerReady', result)
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'room:ready failed')
    }
  })

  socket.on('room:settings:update', async (data: { roomId: string; settings: Record<string, unknown> }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      const updated = await roomService.updateRoom(data.roomId, userId, data.settings as any)
      io.to(`game:${data.roomId}`).emit('lobby:settingsUpdated', updated)
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'room:settings:update failed')
    }
  })

  socket.on('room:start', async (data: { roomId: string }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      const game = await roomService.startGame(data.roomId, userId)
      io.to(`game:${data.roomId}`).emit('lobby:gameStarting', { gameId: game.gameId, countdown: 3 })
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'room:start failed')
    }
  })
}
