import type { Request, Response, NextFunction } from 'express'
import { verifyAccessToken } from '../utils/jwt'
import { error } from '../utils/response'

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization

  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json(error('UNAUTHORIZED', 'No token provided'))
    return
  }

  const token = header.split(' ')[1]

  try {
    const payload = verifyAccessToken(token)
    req.user = payload
    next()
  } catch {
    res.status(401).json(error('TOKEN_EXPIRED', 'Access token expired or invalid'))
  }
}
