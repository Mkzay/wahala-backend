import { Router } from 'express'
import * as roomController from '../controllers/roomController'
import { requireAuth } from '../middleware/auth'
import { roomCreateLimiter } from '../middleware/rateLimiter'

export const roomRoutes = Router()

roomRoutes.use(requireAuth)

roomRoutes.get('/', roomController.listRooms)
roomRoutes.post('/', roomCreateLimiter, roomController.createRoom)
roomRoutes.get('/:roomId', roomController.getRoom)
roomRoutes.patch('/:roomId', roomController.updateRoom)
roomRoutes.delete('/:roomId', roomController.disbandRoom)
roomRoutes.post('/:roomId/join', roomController.joinRoom)
roomRoutes.post('/:roomId/leave', roomController.leaveRoom)
roomRoutes.post('/:roomId/kick', roomController.kickPlayer)
roomRoutes.post('/:roomId/ready', roomController.setReady)
roomRoutes.post('/:roomId/start', roomController.startGame)
