import type { Request, Response, NextFunction } from 'express'
import { ZodError } from 'zod'
import { AppError } from '../utils/appError'
import { logger } from '../config/logger'

export function globalErrorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const context = {
    method: req.method,
    url: req.originalUrl,
  }

  if (err instanceof ZodError) {
    const fieldErrors = err.errors.map((e) => `${e.path.join('.')}: ${e.message}`)
    logger.warn({ ...context, errors: fieldErrors }, `[VALIDATION_ERROR] ${req.method} ${req.originalUrl} - ${fieldErrors.join('; ')}`)

    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        statusCode: 400,
        fields: err.errors,
      },
    })
    return
  }

  if (err instanceof AppError) {
    logger.warn({ ...context, code: err.code, statusCode: err.statusCode }, `[APP_ERROR] ${err.code} (${err.statusCode}): ${err.message}`)

    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        statusCode: err.statusCode,
      },
    })
    return
  }

  logger.error({ ...context, err }, `[INTERNAL_ERROR] ${req.method} ${req.originalUrl}: ${err.message}`)

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
      statusCode: 500,
    },
  })
}
