import type { ApiSuccessResponse, ApiErrorResponse } from '../types/api'

export function success<T>(data: T, meta?: Record<string, unknown>): ApiSuccessResponse<T> {
  const response: ApiSuccessResponse<T> = { success: true, data }

  if (meta) {
    response.meta = meta
  }

  return response
}

export function error(code: string, message: string, statusCode: number = 400): ApiErrorResponse {
  return {
    success: false,
    error: { code, message, statusCode },
  }
}
