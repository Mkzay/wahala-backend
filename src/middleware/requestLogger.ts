import type { Request, Response, NextFunction } from 'express'
import { logger } from '../config/logger'

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now()
  const { method, originalUrl } = req

  res.on('finish', () => {
    const duration = Date.now() - start
    const { statusCode } = res

    const logData = {
      method,
      url: originalUrl,
      status: statusCode,
      durationMs: duration,
    }

    if (statusCode >= 500) {
      logger.error(logData, `[HTTP] ${method} ${originalUrl} -> ${statusCode} (${duration}ms)`)
    } else if (statusCode >= 400) {
      logger.warn(logData, `[HTTP] ${method} ${originalUrl} -> ${statusCode} (${duration}ms)`)
    } else {
      logger.info(logData, `[HTTP] ${method} ${originalUrl} -> ${statusCode} (${duration}ms)`)
    }
  })

  next()
}
