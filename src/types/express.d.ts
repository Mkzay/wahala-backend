import type { JWTPayload } from './user'

declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload
    }
  }
}

export {}
