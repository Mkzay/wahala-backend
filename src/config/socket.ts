import type { Server as HttpServer } from 'node:http'
import { Server } from 'socket.io'
import { env } from './env'
import { logger } from './logger'
import { verifyAccessToken } from '../utils/jwt'
import { registerSocketHandlers } from '../sockets/socketManager'

let io: Server | null = null

export function initializeSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        callback(null, true)
      },
      credentials: true,
      methods: ['GET', 'POST'],
    },
  })

  io.use((socket, next) => {
    const token = socket.handshake.auth.token as string | undefined

    if (!token) {
      return next(new Error('UNAUTHORIZED'))
    }

    try {
      const payload = verifyAccessToken(token)
      socket.data.user = payload
      next()
    } catch {
      next(new Error('UNAUTHORIZED'))
    }
  })

  io.on('connection', (socket) => {
    logger.info({ userId: socket.data.user?.sub }, 'Socket connected')

    socket.on('disconnect', () => {
      logger.info({ userId: socket.data.user?.sub }, 'Socket disconnected')
    })
  })

  registerSocketHandlers(io)

  return io
}

export function getIO(): Server {
  if (!io) {
    throw new Error('Socket.io not initialized')
  }

  return io
}
