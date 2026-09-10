import type { Server as SocketIOServer, Socket } from 'socket.io'
import { logger } from '../../config/logger'
import * as gameService from '../../services/gameService'
import * as shopService from '../../services/shopService'
import * as roundService from '../../services/roundService'
import { getGameState } from '../../game/state/gameState'
import type { Suit } from '../../game/constants/cards'
import type { ClassName } from '../../game/constants/classes'

export function registerGameHandlers(io: SocketIOServer, socket: Socket): void {
  socket.on('game:card:play', async (data: { gameId: string; cardId: string; declaredSuit?: Suit; targetId?: string }) => {
    try {
      const userId = socket.data.user?.sub
      if (!userId) return

      const result = await gameService.handleCardPlay(data.gameId, userId, data.cardId, data.declaredSuit, data.targetId)
      io.to(`game:${data.gameId}`).emit('game:card:played', result)
      await gameService.broadcastSanitizedStateToRoom(io, data.gameId)
    } catch (err: any) {
      logger.warn({ err: err?.message, userId: socket.data.user?.sub }, 'game:card:play failed')
      socket.emit('game:error', { message: err?.message ?? 'Card play failed' })
    }
  })

  socket.on('game:card:draw', async (data: { gameId: string }) => {
    try {
      const userId = socket.data.user?.sub
      if (!userId) return

      const result = await gameService.handleCardDraw(data.gameId, userId)
      if ('type' in result && result.type === 'round_ended') {
        // round:ended and state broadcast are already handled via eventBus in resolveRoundEnd
        return
      }
      socket.emit('game:card:drawn', { card: result })
      await gameService.broadcastSanitizedStateToRoom(io, data.gameId)
    } catch (err: any) {
      logger.warn({ err: err?.message, userId: socket.data.user?.sub }, 'game:card:draw failed')
      socket.emit('game:error', { message: err?.message ?? 'Card draw failed' })
    }
  })

  socket.on('round:next', async (data: { gameId: string }) => {
    try {
      if (!data?.gameId) return
      const state = getGameState(data.gameId)
      if (!state || state.phase !== 'roundEnded') {
        return
      }

      if (state.mode === 'progression' && state.totalRounds && state.round >= state.totalRounds) {
        logger.info({ gameId: data.gameId, round: state.round, totalRounds: state.totalRounds }, 'Match reached total rounds limit, ignoring round:next')
        return
      }

      await roundService.startNewRound(data.gameId)
      await gameService.broadcastSanitizedStateToRoom(io, data.gameId)
    } catch (err: any) {
      logger.warn({ err: err?.message, userId: socket.data.user?.sub }, 'round:next failed')
      socket.emit('game:error', { message: err?.message ?? 'Starting next round failed' })
    }
  })

  socket.on('game:ability:use', async (data: { gameId: string; abilityId: string; targetId?: string }) => {
    try {
      const userId = socket.data.user?.sub
      if (!userId) return

      await gameService.handleAbilityUse(data.gameId, userId, data.abilityId, data.targetId)
      io.to(`game:${data.gameId}`).emit('game:ability:activated', { gameId: data.gameId, userId, abilityId: data.abilityId })
      await gameService.broadcastSanitizedStateToRoom(io, data.gameId)
    } catch (err: any) {
      logger.warn({ err: err?.message, userId: socket.data.user?.sub }, 'game:ability:use failed')
      socket.emit('game:error', { message: err?.message ?? 'Ability use failed' })
    }
  })

  socket.on('round:class:select', async (data: { gameId: string; className: ClassName }) => {
    try {
      const userId = socket.data.user?.sub
      if (!userId) return

      await gameService.handleClassSelection(data.gameId, userId, data.className)
      io.to(`game:${data.gameId}`).emit('round:class:selected', { gameId: data.gameId, userId, className: data.className })
      await gameService.broadcastSanitizedStateToRoom(io, data.gameId)
    } catch (err: any) {
      logger.warn({ err: err?.message, userId: socket.data.user?.sub }, 'round:class:select failed')
      socket.emit('game:error', { message: err?.message ?? 'Class selection failed' })
    }
  })

  socket.on('round:shop:purchase', async (data: { gameId: string; itemId: string }) => {
    try {
      const userId = socket.data.user?.sub
      if (!userId) return

      const result = await shopService.purchaseItem(userId, data.gameId, data.itemId)
      socket.emit('round:shop:purchased', result)
      await gameService.broadcastSanitizedStateToRoom(io, data.gameId)
    } catch (err: any) {
      logger.warn({ err: err?.message, userId: socket.data.user?.sub }, 'round:shop:purchase failed')
      socket.emit('game:error', { message: err?.message ?? 'Shop purchase failed' })
    }
  })

  socket.on('round:rule:propose', async (data: { gameId: string; ruleId: string }) => {
    try {
      const userId = socket.data.user?.sub
      if (!userId) return

      await gameService.handleRuleProposal(data.gameId, userId, data.ruleId)
      await gameService.broadcastSanitizedStateToRoom(io, data.gameId)
    } catch (err: any) {
      logger.warn({ err: err?.message, userId: socket.data.user?.sub }, 'round:rule:propose failed')
      socket.emit('game:error', { message: err?.message ?? 'Rule proposal failed' })
    }
  })

  socket.on('game:join', async (data: { gameId: string }) => {
    try {
      if (!data?.gameId) return
      socket.join(`game:${data.gameId}`)
      const userId = socket.data.user?.sub ?? 'spectator'
      const rawState = getGameState(data.gameId)
      if (rawState && !rawState.players.some((p) => p.userId === userId)) {
        socket.join(`game:${data.gameId}:spectators`)
      }
      const state = await gameService.getGameStateSanitized(data.gameId, userId)
      socket.emit('game:stateSnapshot', state)
    } catch (err: any) {
      logger.warn({ err: err?.message, userId: socket.data.user?.sub }, 'game:join failed')
    }
  })

  socket.on('game:state:request', async (data: { gameId: string }) => {
    try {
      if (!data?.gameId) return
      const userId = socket.data.user?.sub ?? 'spectator'
      socket.join(`game:${data.gameId}`)

      const rawState = getGameState(data.gameId)
      if (rawState && !rawState.players.some((p) => p.userId === userId)) {
        socket.join(`game:${data.gameId}:spectators`)
      }

      const state = await gameService.getGameStateSanitized(data.gameId, userId)
      socket.emit('game:stateSnapshot', state)
    } catch (err: any) {
      logger.warn({ err: err?.message, userId: socket.data.user?.sub }, 'game:state:request failed')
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
