export interface ApiErrorDetail {
  code?: string
  details?: string
  fields?: Record<string, string>
}

export interface ApiEnvelope<T> {
  success: boolean
  message: string
  data: T | null
  error: unknown | null
}

export interface HealthStatus {
  status: string
  database: string
  timezone: string
  timestamp: string
}

