import type { Request, Response, NextFunction } from 'express'
import * as authService from '../services/authService'
import { success, error } from '../utils/response'
import {
  signupSchema,
  loginSchema,
  refreshSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  googleAuthSchema,
  appleAuthSchema,
} from '../schemas/auth'

export async function signup(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = signupSchema.parse(req.body)
    const result = await authService.signupWithEmail(data)
    res.status(201).json(success(result))
  } catch (err) {
    next(err)
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = loginSchema.parse(req.body)
    const result = await authService.loginWithEmail(data)
    res.json(success(result))
  } catch (err) {
    next(err)
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { refreshToken } = refreshSchema.parse(req.body)
    await authService.logout(req.user?.sub ?? '', refreshToken)
    res.json(success({ message: 'Logged out successfully' }))
  } catch (err) {
    next(err)
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { refreshToken } = refreshSchema.parse(req.body)
    const result = await authService.refreshAccessToken(refreshToken)
    res.json(success(result))
  } catch (err) {
    next(err)
  }
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = forgotPasswordSchema.parse(req.body)
    await authService.sendPasswordResetEmail(data.email)
    res.json(success({ message: 'Password reset email sent' }))
  } catch (err) {
    next(err)
  }
}

export async function resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = resetPasswordSchema.parse(req.body)
    await authService.resetPassword(data.token, data.password)
    res.json(success({ message: 'Password reset successfully' }))
  } catch (err) {
    next(err)
  }
}

export async function googleAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = googleAuthSchema.parse(req.body)
    const result = await authService.verifyGoogleToken(data.idToken)
    res.json(success(result))
  } catch (err) {
    next(err)
  }
}

export async function appleAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = appleAuthSchema.parse(req.body)
    const result = await authService.verifyAppleToken(data.idToken)
    res.json(success(result))
  } catch (err) {
    next(err)
  }
}
