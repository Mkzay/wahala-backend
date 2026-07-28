import { Router } from 'express'
import * as authController from '../controllers/authController'
import { authLimiter } from '../middleware/rateLimiter'

export const authRoutes = Router()

authRoutes.post('/signup', authLimiter, authController.signup)
authRoutes.post('/login', authLimiter, authController.login)
authRoutes.post('/logout', authController.logout)
authRoutes.post('/refresh', authController.refresh)
authRoutes.post('/forgot-password', authLimiter, authController.forgotPassword)
authRoutes.post('/reset-password', authLimiter, authController.resetPassword)
authRoutes.post('/google', authLimiter, authController.googleAuth)
authRoutes.post('/apple', authLimiter, authController.appleAuth)
