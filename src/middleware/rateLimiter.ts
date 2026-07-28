import rateLimit from 'express-rate-limit'
import { error } from '../utils/response'

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: error('RATE_LIMITED', 'Too many attempts. Try again in 15 minutes.'),
  standardHeaders: true,
  legacyHeaders: false,
})

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  message: error('RATE_LIMITED', 'Too many requests.'),
  standardHeaders: true,
  legacyHeaders: false,
})

export const roomCreateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  message: error('RATE_LIMITED', 'Too many rooms created. Try again later.'),
  standardHeaders: true,
  legacyHeaders: false,
})
