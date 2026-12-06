import { AxiosError } from 'axios'
import type { ParseKeys, TFunction } from 'i18next'

import i18n, { DEFAULT_LANGUAGE, getActiveLanguage } from '@/i18n'
import { ApiRequestError, isApiErrorDetail, isRecord } from '@/lib/apiError'

export type ErrorsKey = ParseKeys<'errors'>
export type ErrorTranslator =
  | TFunction<'errors'>
  | TFunction<readonly ['common', 'errors']>
  | TFunction

export interface GetApiErrorMessageOptions {
  fallback?: string
  t?: ErrorTranslator
}

interface ErrorsResourceShape {
  code?: Record<string, string>
}

const TECHNICAL_MESSAGE_PATTERNS: ReadonlyArray<RegExp> = [
  /\b(sql|postgres|pq:|sqlstate|pg_|gorm|select\s+.+\s+from|insert\s+into|update\s+.+\s+set|delete\s+from|violates\s+(?:foreign\s+key|unique|not-null)\s+constraint|relation\s+"[^"]+"\s+does\s+not\s+exist|syntax\s+error\s+at)\b/i,
  /\b(goroutine\s+\d+|panic:|runtime\s+error:|nil\s+pointer\s+dereference|stack\s+trace|\.go:\d+|TypeError:|ReferenceError:|SyntaxError:)\b/i,
  /^(Request failed with status code \d+|Network Error|timeout of \d+ms exceeded|ECONNREFUSED|ECONNABORTED|ERR_NETWORK|Network or server error occurred|Unexpected request error|Request failed)$/i,
  /^(Bad Request|Unauthorized|Forbidden|Not Found|Method Not Allowed|Conflict|Unprocessable Entity|Too Many Requests|Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout)$/i,
]

export function isTechnicalErrorMessage(message: string): boolean {
  const trimmed = message.trim()
  if (!trimmed) {
    return true
  }
  return TECHNICAL_MESSAGE_PATTERNS.some((pattern) => pattern.test(trimmed))
}

function translateKnownErrorKey(key: ErrorsKey, customT?: ErrorTranslator): string {
  if (customT) {
    // TFunction<'errors'> accepts unprefixed keys at compile time and at runtime
    return (customT as TFunction<'errors'>)(key)
  }
  return i18n.t(`errors:${key}`)
}

function lookupBackendCodeMessage(code: string): string | null {
  const activeBundle = i18n.getResourceBundle(
    getActiveLanguage(),
    'errors',
  ) as ErrorsResourceShape | undefined
  const activeText = activeBundle?.code?.[code]
  if (typeof activeText === 'string' && activeText.length > 0) {
    return activeText
  }

  const fallbackBundle = i18n.getResourceBundle(
    DEFAULT_LANGUAGE,
    'errors',
  ) as ErrorsResourceShape | undefined
  const fallbackText = fallbackBundle?.code?.[code]
  if (typeof fallbackText === 'string' && fallbackText.length > 0) {
    return fallbackText
  }

  return null
}

function formatFieldErrors(fields: Record<string, string> | undefined): string | null {
  if (!fields) {
    return null
  }
  const entries = Object.entries(fields)
    .filter(([, value]) => typeof value === 'string' && value.trim().length > 0)
    .map(([field, value]) => `${field}: ${value.trim()}`)
  return entries.length > 0 ? entries.join('; ') : null
}

function extractCodeAndFields(errorDetail: unknown): {
  code: string | null
  fields: Record<string, string> | undefined
} {
  if (!isApiErrorDetail(errorDetail)) {
    return { code: null, fields: undefined }
  }
  const code =
    typeof errorDetail.code === 'string' && errorDetail.code.trim().length > 0
      ? errorDetail.code.trim()
      : null
  const fields = isRecord(errorDetail.fields)
    ? (errorDetail.fields as Record<string, string>)
    : undefined
  return { code, fields }
}

function resolveHttpStatusFallback(
  status: number | null,
  customT?: ErrorTranslator,
): string | null {
  if (status === null) {
    return null
  }
  if (status >= 500) {
    return translateKnownErrorKey('serverError', customT)
  }
  if (status === 429) {
    return translateKnownErrorKey('rateLimited', customT)
  }
  if (status === 401) {
    return translateKnownErrorKey('unauthorized', customT)
  }
  if (status === 403) {
    return translateKnownErrorKey('forbidden', customT)
  }
  if (status === 404) {
    return translateKnownErrorKey('notFound', customT)
  }
  if (status === 400 || status === 422) {
    return translateKnownErrorKey('validation', customT)
  }
  return null
}

function resolveFromNormalizedError(params: {
  status: number | null
  message: string
  errorDetail: unknown
  isTimeout: boolean
  fallback?: string
  customT?: ErrorTranslator
}): string {
  const { status, message, errorDetail, isTimeout, fallback, customT } = params

  if (isTimeout) {
    return translateKnownErrorKey('timeout', customT)
  }

  if (status === null) {
    return translateKnownErrorKey('network', customT)
  }

  const { code, fields } = extractCodeAndFields(errorDetail)

  if (code === 'VALIDATION_ERROR') {
    const fieldSummary = formatFieldErrors(fields)
    if (fieldSummary) {
      return fieldSummary
    }
  }

  // distinguish draft deletion guard from finalized payroll lock
  if (code === 'PAYROLL_PERIOD_LOCKED' && message === 'Only draft periods can be deleted') {
    const draftMessage = lookupBackendCodeMessage('PAYROLL_PERIOD_NOT_DRAFT')
    if (draftMessage) {
      return draftMessage
    }
  }

  if (code) {
    const mapped = lookupBackendCodeMessage(code)
    if (mapped) {
      return mapped
    }
  }

  if (status >= 500) {
    return translateKnownErrorKey('serverError', customT)
  }

  if (status === 429) {
    return translateKnownErrorKey('rateLimited', customT)
  }

  if (message && !isTechnicalErrorMessage(message)) {
    return message
  }

  const statusFallback = resolveHttpStatusFallback(status, customT)
  if (statusFallback) {
    return statusFallback
  }

  return fallback || translateKnownErrorKey('generic', customT)
}

export function getApiErrorCode(err: unknown): string | null {
  if (err instanceof ApiRequestError) {
    return extractCodeAndFields(err.error).code
  }
  if (err instanceof AxiosError && isRecord(err.response?.data)) {
    return extractCodeAndFields(err.response.data.error).code
  }
  return null
}

export function getApiErrorMessage(
  err: unknown,
  tOrFallbackOrOptions?: ErrorTranslator | string | GetApiErrorMessageOptions,
  options?: GetApiErrorMessageOptions,
): string {
  let customT: ErrorTranslator | undefined = options?.t
  let fallback: string | undefined = options?.fallback

  if (typeof tOrFallbackOrOptions === 'function') {
    customT = tOrFallbackOrOptions
  } else if (typeof tOrFallbackOrOptions === 'string') {
    fallback = tOrFallbackOrOptions
  } else if (tOrFallbackOrOptions) {
    customT = tOrFallbackOrOptions.t ?? customT
    fallback = tOrFallbackOrOptions.fallback ?? fallback
  }

  if (err instanceof ApiRequestError) {
    const isTimeout =
      err.status === null && err.message.toLowerCase().includes('timeout')
    return resolveFromNormalizedError({
      status: err.status,
      message: err.message,
      errorDetail: err.error,
      isTimeout,
      fallback,
      customT,
    })
  }

  if (err instanceof AxiosError) {
    const status = err.response?.status ?? null
    const data = isRecord(err.response?.data) ? err.response.data : null
    const message =
      (data && typeof data.message === 'string' ? data.message : '') || err.message || ''
    const isTimeout =
      err.code === 'ECONNABORTED' || err.message.toLowerCase().includes('timeout')

    return resolveFromNormalizedError({
      status,
      message,
      errorDetail: data?.error ?? null,
      isTimeout,
      fallback,
      customT,
    })
  }

  if (err instanceof Error) {
    if (err.message.toLowerCase().includes('timeout')) {
      return translateKnownErrorKey('timeout', customT)
    }
    if (err.message === 'Network Error' || err.message === 'ERR_NETWORK') {
      return translateKnownErrorKey('network', customT)
    }
    if (err.message && !isTechnicalErrorMessage(err.message)) {
      return err.message
    }
    return fallback || translateKnownErrorKey('generic', customT)
  }

  return fallback || translateKnownErrorKey('generic', customT)
}
