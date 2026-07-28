import type { Server as SocketIOServer, Socket } from 'socket.io'
import { logger } from '../../config/logger'
import * as gameService from '../../services/gameService'

export function registerReactionHandlers(io: SocketIOServer, socket: Socket): void {
  socket.on('game:reaction:respond', async (data: {
    gameId: string
    action: 'reflect' | 'absorb'
    targetId?: string
  }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      await gameService.handleReactionResponse(data.gameId, userId, data.action, data.targetId)

      io.to(`game:${data.gameId}`).emit('game:reaction:window:closed', {
        userId,
        action: data.action,
      })
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'game:reaction:respond failed')
    }
  })
}
