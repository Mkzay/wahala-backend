import type { Request, Response, NextFunction } from 'express'
import * as gameService from '../services/gameService'
import { success } from '../utils/response'

export async function getGame(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const game = await gameService.getGameState(req.params.gameId)
    res.json(success(game))
  } catch (err) {
    next(err)
  }
}

export async function getGameState(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const state = await gameService.getGameState(req.params.gameId)
    res.json(success(state))
  } catch (err) {
    next(err)
  }
}

export async function getGameResults(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const results = await gameService.getGameResults(req.params.gameId)
    res.json(success(results))
  } catch (err) {
    next(err)
  }
}
