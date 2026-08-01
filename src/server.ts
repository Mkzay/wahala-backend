import 'dotenv/config'
import http from 'node:http'
import { app } from './app'
import { env } from './config/env'
import { logger } from './config/logger'
import { initializeSocket } from './config/socket'
import { startKeepAlive } from './db'

const httpServer = http.createServer(app)

initializeSocket(httpServer)

startKeepAlive()

httpServer.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Server started')
})

process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection')
})

process.on('uncaughtException', (err) => {
  logger.error({ err }, 'Uncaught exception')
  process.exit(1)
})
