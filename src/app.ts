import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { env } from './config/env'
import { requestLogger } from './middleware/requestLogger'
import { globalErrorHandler } from './middleware/errorHandler'
import { apiLimiter } from './middleware/rateLimiter'
import { authRoutes } from './routes/auth'
import { roomRoutes } from './routes/rooms'
import { gameRoutes } from './routes/game'
import { profileRoutes } from './routes/profile'
import { AppError } from './utils/appError'

export const app = express()

app.use(helmet())
app.use(cors({
  origin: (origin, callback) => {
    // Allow server-to-server, curl, health-checks, or any web client origin
    callback(null, true)
  },
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'],
}))
app.use(express.json())
app.use(requestLogger)
app.use(apiLimiter)

// Root & Health check endpoints (supports GET and HEAD for Render health checks)
app.all(['/', '/health'], (_req, res) => {
  res.status(200).json({
    status: 'ok',
    name: 'Wahala Game Server',
    version: '0.0.1',
    revision: /^[a-f0-9]{40}$/i.test(process.env.RENDER_GIT_COMMIT ?? '')
      ? process.env.RENDER_GIT_COMMIT
      : 'local',
    uptime: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  })
})

// Browser favicon placeholder
app.get('/favicon.ico', (_req, res) => {
  res.status(204).end()
})

// Support both /v1/* and /* route paths for compatibility
app.use(['/v1/auth', '/auth'], authRoutes)
app.use(['/v1/rooms', '/rooms'], roomRoutes)
app.use(['/v1/games', '/games'], gameRoutes)
app.use(['/v1/profile', '/profile'], profileRoutes)

// 404 Catch-All Middleware
app.use((req, _res, next) => {
  next(new AppError('NOT_FOUND', `Route ${req.method} ${req.originalUrl} not found`, 404))
})

app.use(globalErrorHandler)
