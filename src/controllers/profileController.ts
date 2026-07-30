import type { Request, Response, NextFunction } from 'express'
import * as profileService from '../services/profileService'
import { success } from '../utils/response'
import { updateProfileSchema, changePasswordSchema, historyQuerySchema } from '../schemas/profile'

function paramStr(param: string | string[] | undefined): string {
  if (Array.isArray(param)) return param[0] ?? ''
  return param ?? ''
}

export async function getMyProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const profile = await profileService.getMyProfile(req.user!.sub)
    res.json(success(profile))
  } catch (err) {
    next(err)
  }
}

export async function getPublicProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const profile = await profileService.getPublicProfile(paramStr(req.params.userId))
    res.json(success(profile))
  } catch (err) {
    next(err)
  }
}

export async function updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = updateProfileSchema.parse(req.body)
    const profile = await profileService.updateProfile(req.user!.sub, data)
    res.json(success(profile))
  } catch (err) {
    next(err)
  }
}

export async function changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = changePasswordSchema.parse(req.body)
    await profileService.changePassword(req.user!.sub, data.currentPassword, data.newPassword)
    res.json(success({ message: 'Password changed successfully' }))
  } catch (err) {
    next(err)
  }
}

export async function getGameHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = historyQuerySchema.parse(req.query)
    const history = await profileService.getGameHistory(req.user!.sub, query.page, query.limit)
    res.json(success(history))
  } catch (err) {
    next(err)
  }
}
