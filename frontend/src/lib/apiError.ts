import type { ApiEnvelope, ApiErrorDetail } from '@/types/api'

export class ApiRequestError extends Error {
  readonly status: number | null
  readonly error: unknown | null
  readonly envelope: ApiEnvelope<null> | null
  readonly retryAfterSeconds: number | null

  constructor(
    message: string,
    options?: {
      status?: number | null
      error?: unknown | null
      envelope?: ApiEnvelope<null> | null
      retryAfterSeconds?: number | null
    },
  ) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = options?.status ?? null
    this.error = options?.error ?? null
    this.envelope = options?.envelope ?? null
    this.retryAfterSeconds = options?.retryAfterSeconds ?? null
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isApiErrorDetail(value: unknown): value is ApiErrorDetail {
  return isRecord(value)
}
