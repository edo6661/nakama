import axios, {
  AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'

import type { ApiEnvelope, ApiErrorDetail } from '@/types/api'

const DEFAULT_API_BASE_URL = 'http://localhost:8080/api/v1'

export class ApiRequestError extends Error {
  readonly status: number | null
  readonly error: unknown | null
  readonly envelope: ApiEnvelope<null> | null

  constructor(
    message: string,
    options?: {
      status?: number | null
      error?: unknown | null
      envelope?: ApiEnvelope<null> | null
    },
  ) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = options?.status ?? null
    this.error = options?.error ?? null
    this.envelope = options?.envelope ?? null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isApiEnvelope(value: unknown): value is ApiEnvelope<unknown> {
  if (!isRecord(value)) {
    return false
  }
  return typeof value.success === 'boolean' && typeof value.message === 'string'
}

function toErrorEnvelope(payload: unknown, fallbackMessage: string): ApiEnvelope<null> {
  if (isApiEnvelope(payload)) {
    return {
      success: false,
      message: payload.message || fallbackMessage,
      data: null,
      error: payload.error ?? null,
    }
  }
  return {
    success: false,
    message: fallbackMessage,
    data: null,
    error: payload ?? null,
  }
}

export function isApiErrorDetail(value: unknown): value is ApiErrorDetail {
  return isRecord(value)
}

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL,
  timeout: 15_000,
  headers: {
    Accept: 'application/json',
  },
})

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  // let browser set multipart boundary automatically for FormData uploads
  if (config.data instanceof FormData) {
    config.headers.delete('Content-Type')
  }
  return config
})

apiClient.interceptors.response.use(
  (response: AxiosResponse<unknown>) => {
    // normalize backend envelopes and reject when backend signals success: false
    if (isApiEnvelope(response.data)) {
      if (!response.data.success) {
        const envelope = toErrorEnvelope(response.data, 'Request failed')
        return Promise.reject(
          new ApiRequestError(envelope.message, {
            status: response.status,
            error: envelope.error,
            envelope,
          }),
        )
      }
      return response
    }

    return response
  },
  (err: unknown) => {
    if (err instanceof ApiRequestError) {
      return Promise.reject(err)
    }

    if (err instanceof AxiosError) {
      const status = err.response?.status ?? null
      const fallbackMessage =
        err.response?.statusText || err.message || 'Network or server error occurred'
      const envelope = toErrorEnvelope(err.response?.data, fallbackMessage)

      return Promise.reject(
        new ApiRequestError(envelope.message, {
          status,
          error: envelope.error,
          envelope,
        }),
      )
    }

    const message = err instanceof Error ? err.message : 'Unexpected request error'
    return Promise.reject(new ApiRequestError(message))
  },
)

export async function apiGet<T>(
  url: string,
  config?: AxiosRequestConfig,
): Promise<ApiEnvelope<T>> {
  const response = await apiClient.get<ApiEnvelope<T>>(url, config)
  return response.data
}

export async function apiPost<T, TBody = unknown>(
  url: string,
  body?: TBody,
  config?: AxiosRequestConfig<TBody>,
): Promise<ApiEnvelope<T>> {
  const response = await apiClient.post<ApiEnvelope<T>>(url, body, config)
  return response.data
}

export async function apiPut<T, TBody = unknown>(
  url: string,
  body?: TBody,
  config?: AxiosRequestConfig<TBody>,
): Promise<ApiEnvelope<T>> {
  const response = await apiClient.put<ApiEnvelope<T>>(url, body, config)
  return response.data
}

export async function apiPatch<T, TBody = unknown>(
  url: string,
  body?: TBody,
  config?: AxiosRequestConfig<TBody>,
): Promise<ApiEnvelope<T>> {
  const response = await apiClient.patch<ApiEnvelope<T>>(url, body, config)
  return response.data
}

export async function apiDelete<T>(
  url: string,
  config?: AxiosRequestConfig,
): Promise<ApiEnvelope<T>> {
  const response = await apiClient.delete<ApiEnvelope<T>>(url, config)
  return response.data
}

