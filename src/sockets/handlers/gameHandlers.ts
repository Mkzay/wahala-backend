import type { Server as SocketIOServer, Socket } from 'socket.io'
import { logger } from '../../config/logger'
import * as gameService from '../../services/gameService'

export function registerGameHandlers(io: SocketIOServer, socket: Socket): void {
  socket.on('game:card:play', async (data: { gameId: string; cardId: string }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      const result = await gameService.handleCardPlay(data.gameId, userId, data.cardId)
      io.to(`game:${data.gameId}`).emit('game:card:played', result)
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'game:card:play failed')
    }
  })

  socket.on('game:card:draw', async (data: { gameId: string }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      const card = await gameService.handleCardDraw(data.gameId, userId)
      socket.emit('game:card:drawn', { card })
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'game:card:draw failed')
    }
  })

  socket.on('game:ability:use', async (data: { gameId: string; abilityId: string; targetId?: string }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      await gameService.handleAbilityUse(data.gameId, userId, data.abilityId, data.targetId)
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'game:ability:use failed')
    }
  })

  socket.on('round:class:select', async (data: { gameId: string; className: string }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      await gameService.handleClassSelection(data.gameId, userId, data.className)
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'round:class:select failed')
    }
  })

  socket.on('round:shop:purchase', async (data: { gameId: string; itemId: string }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      const result = await gameService.handleShopPurchase(data.gameId, userId, data.itemId)
      socket.emit('round:shop:purchased', result)
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'round:shop:purchase failed')
    }
  })

  socket.on('game:state:request', async (data: { gameId: string }) => {
    try {
      const userId = socket.data.user?.sub

      if (!userId) {
        return
      }

      const state = await gameService.getGameState(data.gameId)
      socket.emit('game:stateSnapshot', state)
    } catch (err) {
      logger.warn({ err, userId: socket.data.user?.sub }, 'game:state:request failed')
    }
  })

  socket.on('spectator:reaction', (data: { emoji: string }) => {
    const gameId = socket.handshake.query.gameId as string

    if (gameId) {
      io.to(`game:${gameId}`).emit('spectator:reaction', {
        userId: socket.data.user?.sub,
        emoji: data.emoji,
      })
    }
  })
}
