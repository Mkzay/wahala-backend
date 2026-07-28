import { Router } from 'express'
import * as gameController from '../controllers/gameController'
import { requireAuth } from '../middleware/auth'

export const gameRoutes = Router()

gameRoutes.use(requireAuth)

gameRoutes.get('/:gameId', gameController.getGame)
gameRoutes.get('/:gameId/state', gameController.getGameState)
gameRoutes.get('/:gameId/results', gameController.getGameResults)
