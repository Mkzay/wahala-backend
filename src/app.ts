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

export const app = express()

app.use(helmet())
app.use(cors({
  origin: env.FRONTEND_URL,
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
}))
app.use(express.json())
app.use(requestLogger)
app.use(apiLimiter)

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime() })
})

app.use('/v1/auth', authRoutes)
app.use('/v1/rooms', roomRoutes)
app.use('/v1/games', gameRoutes)
app.use('/v1/profile', profileRoutes)

app.use(globalErrorHandler)
