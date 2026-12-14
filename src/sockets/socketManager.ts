import type { Server as SocketIOServer } from 'socket.io'
import { registerRoomHandlers } from './handlers/roomHandlers'
import { registerGameHandlers } from './handlers/gameHandlers'
import { registerReactionHandlers } from './handlers/reactionHandlers'
import { logger } from '../config/logger'
import { eventBus } from '../services/eventBus'
import { broadcastSanitizedStateToRoom } from '../services/gameService'
import { registerGamePresence } from './gamePresence'

let eventBusSubscribed = false
let registeredIo: SocketIOServer | null = null

export function registerSocketHandlers(io: SocketIOServer): void {
  registeredIo = io

  if (!eventBusSubscribed) {
    eventBusSubscribed = true

    eventBus.on('game:started', async ({ gameId, roomId }) => {
      if (!registeredIo) return
      try {
        logger.info({ gameId, roomId }, '[WS] Broadcasting game:started to room and game channels')
        registeredIo.to(`room:${roomId}`).to(`game:${roomId}`).to(`game:${gameId}`).emit('lobby:gameStarting', { gameId, countdown: 3 })
        await broadcastSanitizedStateToRoom(registeredIo, gameId)
      } catch (err) {
        logger.error({ err, gameId, roomId }, '[WS] Failed to broadcast game:started')
      }
    })

    eventBus.on('game:card:played', async ({ gameId }) => {
      if (!registeredIo) return
      try {
        await broadcastSanitizedStateToRoom(registeredIo, gameId)
      } catch (err) {
        logger.error({ err, gameId }, '[WS] Failed to broadcast state after card play')
      }
    })

    eventBus.on('game:card:drawn', async ({ gameId, userId, card }) => {
      if (!registeredIo) return
      try {
        registeredIo.to(`user:${userId}`).emit('game:card:drawn', { card })
        await broadcastSanitizedStateToRoom(registeredIo, gameId)
      } catch (err) {
        logger.error({ err, gameId, userId }, '[WS] Failed to broadcast game:card:drawn')
      }
    })

    eventBus.on('game:turn:changed', async ({ gameId }) => {
      if (!registeredIo) return
      try {
        await broadcastSanitizedStateToRoom(registeredIo, gameId)
      } catch (err) {
        logger.error({ err, gameId }, '[WS] Failed to broadcast state after turn change')
      }
    })

    eventBus.on('game:reaction:window:opened', async ({ gameId }) => {
      if (!registeredIo) return
      try {
        await broadcastSanitizedStateToRoom(registeredIo, gameId)
      } catch (err) {
        logger.error({ err, gameId }, '[WS] Failed to broadcast state after reaction window open')
      }
    })

    eventBus.on('round:xp:awarded', (payload) => {
      registeredIo?.to(`user:${payload.userId}`).emit('round:xp:awarded', payload)
    })
    eventBus.on('player:disconnected', async ({ gameId }) => {
      if (!registeredIo) return
      try { await broadcastSanitizedStateToRoom(registeredIo, gameId) }
      catch (err) { logger.error({ err, gameId }, '[WS] Failed to broadcast departure') }
    })

    eventBus.on('round:ended', async ({ gameId, roundNumber, result }) => {
      if (!registeredIo) return
      try {
        registeredIo.to(`game:${gameId}`).emit('round:ended', { gameId, roundNumber, result })
        await broadcastSanitizedStateToRoom(registeredIo, gameId)
      } catch (err) {
        logger.error({ err, gameId }, '[WS] Failed to broadcast round:ended')
      }
    })

    eventBus.on('game:ended', async ({ gameId, winnerId, finalStandings }) => {
      if (!registeredIo) return
      try {
        registeredIo.to(`game:${gameId}`).emit('game:ended', { gameId, winnerId, finalStandings })
        await broadcastSanitizedStateToRoom(registeredIo, gameId)
      } catch (err) {
        logger.error({ err, gameId }, '[WS] Failed to broadcast game:ended')
      }
    })
  }

  io.on('connection', (socket) => {
    const gameId = socket.handshake.query.gameId as string | undefined
    const roomId = socket.handshake.query.roomId as string | undefined
    const userId = socket.data.user?.sub

    if (gameId) {
      socket.join(`game:${gameId}`)
    }

    if (roomId) {
      socket.join(`room:${roomId}`)
      socket.join(`game:${roomId}`)
    }

    if (userId) {
      socket.join(`user:${userId}`)
    }

    logger.info({ socketId: socket.id, userId, gameId, roomId }, `[WS] Client connected (User: ${userId ?? 'anonymous'}, Game: ${gameId ?? 'none'}, Room: ${roomId ?? 'none'})`)

    registerRoomHandlers(io, socket)
    registerGameHandlers(io, socket)
    registerReactionHandlers(io, socket)
    registerGamePresence(io, socket)

    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, userId, reason }, `[WS] Client disconnected (${reason})`)
    })
  })
}
