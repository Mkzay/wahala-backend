import type { Request, Response, NextFunction } from 'express'
import * as roomService from '../services/roomService'
import { success } from '../utils/response'
import {
  createRoomSchema,
  updateRoomSchema,
  roomQuerySchema,
  kickPlayerSchema,
} from '../schemas/rooms'

export async function listRooms(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = roomQuerySchema.parse(req.query)
    const result = await roomService.getRooms(params)
    res.json(success(result))
  } catch (err) {
    next(err)
  }
}

export async function createRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = createRoomSchema.parse(req.body)
    const room = await roomService.createRoom(req.user!.sub, data)
    res.status(201).json(success(room))
  } catch (err) {
    next(err)
  }
}

export async function getRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const room = await roomService.getRoom(req.params.roomId)
    res.json(success(room))
  } catch (err) {
    next(err)
  }
}

export async function updateRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = updateRoomSchema.parse(req.body)
    const room = await roomService.updateRoom(req.params.roomId, req.user!.sub, data)
    res.json(success(room))
  } catch (err) {
    next(err)
  }
}

export async function disbandRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await roomService.disbandRoom(req.params.roomId, req.user!.sub)
    res.json(success({ message: 'Room disbanded' }))
  } catch (err) {
    next(err)
  }
}

export async function joinRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await roomService.joinRoom(req.params.roomId, req.user!.sub)
    res.json(success({ message: 'Joined room' }))
  } catch (err) {
    next(err)
  }
}

export async function leaveRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await roomService.leaveRoom(req.params.roomId, req.user!.sub)
    res.json(success({ message: 'Left room' }))
  } catch (err) {
    next(err)
  }
}

export async function kickPlayer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { targetId } = kickPlayerSchema.parse(req.body)
    await roomService.kickPlayer(req.params.roomId, req.user!.sub, targetId)
    res.json(success({ message: 'Player kicked' }))
  } catch (err) {
    next(err)
  }
}

export async function setReady(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await roomService.setReady(req.params.roomId, req.user!.sub)
    res.json(success(result))
  } catch (err) {
    next(err)
  }
}

export async function startGame(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const game = await roomService.startGame(req.params.roomId, req.user!.sub)
    res.json(success(game))
  } catch (err) {
    next(err)
  }
}
