import type { Request, Response, NextFunction } from 'express'
import * as roomService from '../services/roomService'
import { success } from '../utils/response'
import {
  createRoomSchema,
  updateRoomSchema,
  roomQuerySchema,
  kickPlayerSchema,
  joinRoomByCodeSchema,
} from '../schemas/rooms'

function paramStr(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0] ?? ''
  return param ?? ''
}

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
    const room = await roomService.getRoom(paramStr(req.params.roomId))
    res.json(success(room))
  } catch (err) {
    next(err)
  }
}

export async function updateRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = updateRoomSchema.parse(req.body)
    const room = await roomService.updateRoom(paramStr(req.params.roomId), req.user!.sub, data)
    res.json(success(room))
  } catch (err) {
    next(err)
  }
}

export async function disbandRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await roomService.disbandRoom(paramStr(req.params.roomId), req.user!.sub)
    res.json(success({ message: 'Room disbanded' }))
  } catch (err) {
    next(err)
  }
}

export async function joinRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await roomService.joinRoom(paramStr(req.params.roomId), req.user!.sub)
    res.json(success({ message: 'Joined room' }))
  } catch (err) {
    next(err)
  }
}

export async function leaveRoom(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await roomService.leaveRoom(paramStr(req.params.roomId), req.user!.sub)
    res.json(success({ message: 'Left room' }))
  } catch (err) {
    next(err)
  }
}

export async function kickPlayer(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { targetId } = kickPlayerSchema.parse(req.body)
    await roomService.kickPlayer(paramStr(req.params.roomId), req.user!.sub, targetId)
    res.json(success({ message: 'Player kicked' }))
  } catch (err) {
    next(err)
  }
}

export async function setReady(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await roomService.setReady(paramStr(req.params.roomId), req.user!.sub)
    res.json(success(result))
  } catch (err) {
    next(err)
  }
}

export async function joinRoomByCode(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { code } = joinRoomByCodeSchema.parse(req.body)
    const room = await roomService.joinRoomByCode(code, req.user!.sub)
    res.json(success(room))
  } catch (err) {
    next(err)
  }
}

export async function getReadyState(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await roomService.getReadyState(paramStr(req.params.roomId))
    res.json(success(result))
  } catch (err) {
    next(err)
  }
}

export async function startGame(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const game = await roomService.startGame(paramStr(req.params.roomId), req.user!.sub)
    res.json(success(game))
  } catch (err) {
    next(err)
  }
}
