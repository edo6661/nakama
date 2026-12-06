import axios, {
  AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios'

import type { ApiEnvelope, ApiErrorDetail } from '@/types/api'

const DEFAULT_API_BASE_URL = 'http://localhost:8080/api/v1'
const ACCESS_TOKEN_STORAGE_KEY = 'nakama_access_token'
const REFRESH_TOKEN_STORAGE_KEY = 'nakama_refresh_token'

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean
}

interface RefreshTokenPayload {
  access_token: string
  refresh_token: string
}

type SessionClearedListener = () => void
type TokensUpdatedListener = () => void

const sessionClearedListeners = new Set<SessionClearedListener>()
const tokensUpdatedListeners = new Set<TokensUpdatedListener>()

export function subscribeAuthSessionCleared(listener: SessionClearedListener): () => void {
  sessionClearedListeners.add(listener)
  return () => {
    sessionClearedListeners.delete(listener)
  }
}

export function subscribeAuthTokensUpdated(listener: TokensUpdatedListener): () => void {
  tokensUpdatedListeners.add(listener)
  return () => {
    tokensUpdatedListeners.delete(listener)
  }
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') {
    return null
  }
  try {
    return window.localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') {
    return null
  }
  try {
    return window.localStorage.getItem(REFRESH_TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setAuthTokens(accessToken: string, refreshToken: string): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, accessToken)
    window.localStorage.setItem(REFRESH_TOKEN_STORAGE_KEY, refreshToken)
  } catch {
    // ignore storage errors in restricted browsing modes
  }
  for (const listener of tokensUpdatedListeners) {
    listener()
  }
}

export function clearAuthTokens(): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY)
    window.localStorage.removeItem(REFRESH_TOKEN_STORAGE_KEY)
  } catch {
    // ignore storage errors in restricted browsing modes
  }
}

function handleUnauthorizedSessionClear(): void {
  clearAuthTokens()

  if (sessionClearedListeners.size > 0) {
    for (const listener of sessionClearedListeners) {
      listener()
    }
    return
  }

  if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    window.location.assign('/login')
  }
}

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

// validation errors carry per-field messages; null when the field is not part of the error
export function getApiFieldError(err: unknown, field: string): string | null {
  if (err instanceof ApiRequestError && isApiErrorDetail(err.error)) {
    const message = err.error.fields?.[field]
    return typeof message === 'string' && message.trim() ? message : null
  }
  return null
}

export function unwrapApiData<T>(
  data: T | null,
  fallbackMessage = 'Empty response from server',
): T {
  if (data === null) {
    throw new ApiRequestError(fallbackMessage)
  }
  return data
}

export function getApiErrorMessage(
  err: unknown,
  fallback = 'An unexpected error occurred. Please try again.',
): string {
  if (err instanceof ApiRequestError) {
    return err.status === null
      ? 'Unable to connect to the API server. Please ensure the backend is running.'
      : err.message || fallback
  }
  if (err instanceof Error && err.message) {
    return err.message
  }
  return fallback
}

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15_000,
  headers: {
    Accept: 'application/json',
  },
})

let refreshPromise: Promise<string | null> | null = null

function shouldSkipAuthRefresh(url?: string): boolean {
  if (!url) {
    return false
  }
  return (
    url.includes('/public/') ||
    url.includes('/auth/login') ||
    url.includes('/auth/refresh') ||
    url.includes('/auth/logout')
  )
}

async function performSingleFlightRefresh(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise
  }

  refreshPromise = (async () => {
    const refreshToken = getRefreshToken()
    if (!refreshToken) {
      handleUnauthorizedSessionClear()
      return null
    }

    try {
      // use a bare axios call so refresh failures never re-enter apiClient interceptors
      const response = await axios.post<ApiEnvelope<RefreshTokenPayload>>(
        `${API_BASE_URL}/auth/refresh`,
        { refresh_token: refreshToken },
        {
          timeout: 15_000,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
        },
      )

      const payload = response.data
      if (!payload.success || !payload.data?.access_token || !payload.data?.refresh_token) {
        handleUnauthorizedSessionClear()
        return null
      }

      setAuthTokens(payload.data.access_token, payload.data.refresh_token)
      return payload.data.access_token
    } catch {
      handleUnauthorizedSessionClear()
      return null
    }
  })().finally(() => {
    refreshPromise = null
  })

  return refreshPromise
}

apiClient.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken()
  if (token && !config.headers.Authorization && !config.url?.includes('/public/')) {
    config.headers.Authorization = `Bearer ${token}`
  }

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
  async (err: unknown) => {
    if (err instanceof ApiRequestError) {
      return Promise.reject(err)
    }

    if (err instanceof AxiosError) {
      const originalConfig = err.config as RetryableRequestConfig | undefined
      const status = err.response?.status ?? null

      if (
        status === 401 &&
        originalConfig &&
        !originalConfig._retry &&
        !shouldSkipAuthRefresh(originalConfig.url)
      ) {
        originalConfig._retry = true
        const nextAccessToken = await performSingleFlightRefresh()

        if (nextAccessToken) {
          originalConfig.headers.Authorization = `Bearer ${nextAccessToken}`
          return apiClient.request(originalConfig)
        }
      }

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
