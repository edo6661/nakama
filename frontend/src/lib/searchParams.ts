import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

export type SearchParamValue = string | number

/** returns null when the raw value is invalid so callers fall back to their default */
export type SearchParamParser<T extends SearchParamValue> = (raw: string) => T | null

export type SearchParamsPatch = Record<string, SearchParamValue | null | undefined>

/**
 * typed url-backed state. missing/invalid values resolve to `defaultValue`, the default is
 * removed from the url, and writes use `replace` so filter tweaks don't flood history.
 */
export function useSearchParamState<T extends SearchParamValue>(
  key: string,
  parse: SearchParamParser<T>,
  defaultValue: T,
): [T, (next: T) => void] {
  const [searchParams, setSearchParams] = useSearchParams()
  const raw = searchParams.get(key)
  const value = raw === null ? defaultValue : (parse(raw) ?? defaultValue)

  const setValue = useCallback(
    (next: T) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev)
          if (next === defaultValue) {
            params.delete(key)
          } else {
            params.set(key, String(next))
          }
          return params
        },
        { replace: true },
      )
    },
    [defaultValue, key, setSearchParams],
  )

  return [value, setValue]
}

/**
 * multi-key url update in a single navigation; react-router's setter reads a render-time
 * snapshot, so two separate setters in one handler would overwrite each other.
 * null/undefined removes the key.
 */
export function useSearchParamsPatch(): (patch: SearchParamsPatch) => void {
  const [, setSearchParams] = useSearchParams()
  return useCallback(
    (patch: SearchParamsPatch) => {
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev)
          for (const [key, value] of Object.entries(patch)) {
            if (value === null || value === undefined) {
              params.delete(key)
            } else {
              params.set(key, String(value))
            }
          }
          return params
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )
}

export function parseEnumParam<T extends string>(
  allowed: ReadonlyArray<T>,
): SearchParamParser<T> {
  return (raw) => (allowed as ReadonlyArray<string>).includes(raw) ? (raw as T) : null
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const parseUuidParam: SearchParamParser<string> = (raw) =>
  UUID_PATTERN.test(raw) ? raw.toLowerCase() : null

// rejects impossible calendar days like 2026-02-31 that the regex alone would accept
export const parseIsoDateParam: SearchParamParser<string> = (raw) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return null
  }
  const [year, month, day] = raw.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
    ? raw
    : null
}

export function parseIntParam(min: number, max: number): SearchParamParser<number> {
  return (raw) => {
    if (!/^\d+$/.test(raw)) {
      return null
    }
    const value = Number(raw)
    return value >= min && value <= max ? value : null
  }
}
