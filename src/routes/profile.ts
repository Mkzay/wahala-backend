import { Router } from 'express'
import * as profileController from '../controllers/profileController'
import { requireAuth } from '../middleware/auth'

export const profileRoutes = Router()

profileRoutes.use(requireAuth)

profileRoutes.get('/me', profileController.getMyProfile)
profileRoutes.get('/:userId', profileController.getPublicProfile)
profileRoutes.patch('/me', profileController.updateProfile)
profileRoutes.patch('/me/password', profileController.changePassword)
profileRoutes.get('/me/game-history', profileController.getGameHistory)
