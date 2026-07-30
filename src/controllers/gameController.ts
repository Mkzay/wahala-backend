import type { Request, Response, NextFunction } from 'express'
import * as gameService from '../services/gameService'
import { success } from '../utils/response'

function paramStr(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0] ?? ''
  return param ?? ''
}

export async function getGame(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const game = await gameService.getGameStateSanitized(paramStr(req.params.gameId), req.user?.sub ?? '')
    res.json(success(game))
  } catch (err) {
    next(err)
  }
}

export async function getGameState(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const state = await gameService.getGameStateSanitized(paramStr(req.params.gameId), req.user?.sub ?? '')
    res.json(success(state))
  } catch (err) {
    next(err)
  }
}

export async function getGameResults(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const results = await gameService.getGameStateSanitized(paramStr(req.params.gameId), req.user?.sub ?? '')
    res.json(success(results))
  } catch (err) {
    next(err)
  }
}
