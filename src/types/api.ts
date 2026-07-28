export interface ApiSuccessResponse<T> {
  success: true
  data: T
  meta?: Record<string, unknown>
}

export interface ApiErrorResponse {
  success: false
  error: {
    code: string
    message: string
    statusCode: number
    fields?: unknown[]
  }
}

export interface PaginatedMeta {
  page: number
  total: number
}

export interface PaginatedResult<T> {
  items: T[]
  meta: PaginatedMeta
}
