import 'dotenv/config'
import http from 'node:http'
import { app } from './app'
import { env } from './config/env'
import { logger } from './config/logger'
import { initializeSocket } from './config/socket'

const httpServer = http.createServer(app)

initializeSocket(httpServer)

httpServer.listen(env.PORT, () => {
  logger.info({ port: env.PORT }, 'Server started')
})
