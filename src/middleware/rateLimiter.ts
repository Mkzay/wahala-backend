import rateLimit from 'express-rate-limit'
import { error } from '../utils/response'
import { env } from '../config/env'

const isDevOrTest = env.NODE_ENV !== 'production'

export const authLimiter = rateLimit({
  windowMs: isDevOrTest ? 60 * 1000 : env.RATE_LIMIT_WINDOW_MS,
  max: isDevOrTest ? 1000 : env.RATE_LIMIT_MAX_AUTH,
  message: error('RATE_LIMITED', 'Too many attempts. Try again in 15 minutes.'),
  standardHeaders: true,
  legacyHeaders: false,
})

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isDevOrTest ? 2000 : 100,
  message: error('RATE_LIMITED', 'Too many requests.'),
  standardHeaders: true,
  legacyHeaders: false,
})

export const roomCreateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isDevOrTest ? 500 : 5,
  message: error('RATE_LIMITED', 'Too many rooms created. Try again later.'),
  standardHeaders: true,
  legacyHeaders: false,
})
