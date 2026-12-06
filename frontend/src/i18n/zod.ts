import type { ParseKeys } from 'i18next'
import { useEffect, useRef } from 'react'
import type { FieldErrors, FieldPath, FieldValues, UseFormTrigger } from 'react-hook-form'
import { z } from 'zod'
import type { $ZodRawIssue } from 'zod/v4/core'

import i18n from '@/i18n'

type ValidationKey = Exclude<ParseKeys<'validation'>, `fields.${string}`>
type ValidationParamValue = string | number | (() => string | number)
export type ValidationParams = Record<string, ValidationParamValue>

function translateValidation(key: ValidationKey, params?: Record<string, string | number>): string {
  const fullKey: `validation:${ValidationKey}` = `validation:${key}`
  return params ? i18n.t(fullKey, params) : i18n.t(fullKey)
}

function resolveValidationParams(
  params?: ValidationParams,
): Record<string, string | number> | undefined {
  if (!params) {
    return undefined
  }
  const resolved: Record<string, string | number> = {}
  for (const [key, value] of Object.entries(params)) {
    resolved[key] = typeof value === 'function' ? value() : value
  }
  return resolved
}

/**
 * Lazy Zod 4 error option (`{ error: () => ... }`) evaluated at validation time
 * using the active i18next language.
 */
export function zodMessage(key: ValidationKey, params?: ValidationParams): { error: () => string } {
  return {
    error: () => translateValidation(key, resolveValidationParams(params)),
  }
}

export function zodCustomErrorMap(issue: $ZodRawIssue): string | undefined {
  switch (issue.code) {
    case 'too_small': {
      const origin = issue.origin
      const minStr = String(issue.minimum)
      if (origin === 'string') {
        if (issue.exact) {
          return translateValidation('exactLength', { length: minStr })
        }
        if (Number(issue.minimum) === 1 && issue.inclusive !== false) {
          return translateValidation('required')
        }
        return translateValidation('minLength', { min: minStr })
      }
      if (origin === 'number' || origin === 'int' || origin === 'bigint') {
        if (Number(issue.minimum) === 0 && issue.inclusive === false) {
          return translateValidation('positive')
        }
        if (Number(issue.minimum) === 0 && issue.inclusive !== false) {
          return translateValidation('nonNegative')
        }
        if (issue.inclusive === false) {
          return translateValidation('minExclusive', { min: minStr })
        }
        return translateValidation('min', { min: minStr })
      }
      if (origin === 'array' || origin === 'set') {
        return translateValidation('minItems', { min: minStr })
      }
      if (origin === 'file') {
        return translateValidation('minFileSize')
      }
      return translateValidation('invalidInput')
    }

    case 'too_big': {
      const origin = issue.origin
      const maxStr = String(issue.maximum)
      if (origin === 'string') {
        if (issue.exact) {
          return translateValidation('exactLength', { length: maxStr })
        }
        return translateValidation('maxLength', { max: maxStr })
      }
      if (origin === 'number' || origin === 'int' || origin === 'bigint') {
        if (issue.inclusive === false) {
          return translateValidation('maxExclusive', { max: maxStr })
        }
        return translateValidation('max', { max: maxStr })
      }
      if (origin === 'array' || origin === 'set') {
        return translateValidation('maxItems', { max: maxStr })
      }
      if (origin === 'file') {
        return translateValidation('maxFileSize')
      }
      return translateValidation('invalidInput')
    }

    case 'invalid_format': {
      switch (issue.format) {
        case 'email':
          return translateValidation('email')
        case 'uuid':
        case 'uuidv4':
        case 'uuidv6':
          return translateValidation('uuid')
        case 'date':
          return translateValidation('date')
        case 'time':
          return translateValidation('time')
        case 'datetime':
          return translateValidation('datetime')
        case 'url':
          return translateValidation('url')
        case 'regex':
          return translateValidation('pattern')
        default:
          return translateValidation('invalidFormat')
      }
    }

    case 'invalid_type': {
      if (issue.input === undefined || issue.input === null || issue.input === '') {
        return translateValidation('required')
      }
      if (
        issue.expected === 'number' ||
        issue.expected === 'int' ||
        issue.expected === 'bigint'
      ) {
        return translateValidation('invalidNumber')
      }
      if (issue.expected === 'date') {
        return translateValidation('date')
      }
      if (issue.expected === 'boolean') {
        return translateValidation('invalidBoolean')
      }
      return translateValidation('invalidInput')
    }

    case 'invalid_value':
      return translateValidation('invalidOption')

    case 'not_multiple_of':
      return translateValidation('multipleOf', { divisor: String(issue.divisor) })

    default:
      return translateValidation('invalidInput')
  }
}

let isZodI18nConfigured = false

export function configureZodI18n(): void {
  if (isZodI18nConfigured) {
    return
  }
  z.config({ customError: zodCustomErrorMap })
  isZodI18nConfigured = true
}

function isFieldErrorLeaf(value: unknown): value is { type?: unknown; message?: unknown } {
  if (typeof value !== 'object' || value === null) {
    return false
  }
  const record = value as Record<string, unknown>
  return 'message' in record || 'type' in record
}

function collectRevalidatableErrorPaths(
  errors: FieldErrors<FieldValues>,
  prefix = '',
  out: string[] = [],
): string[] {
  for (const [key, value] of Object.entries(errors)) {
    if (!value || key === 'root') {
      continue
    }
    const path = prefix ? `${prefix}.${key}` : key
    if (isFieldErrorLeaf(value)) {
      if (value.type !== 'server') {
        out.push(path)
      }
      continue
    }
    if (typeof value === 'object') {
      collectRevalidatableErrorPaths(value as FieldErrors<FieldValues>, path, out)
    }
  }
  return out
}

/**
 * Re-validates currently errored client fields whenever the UI language changes so
 * visible Zod validation messages update immediately without touching pristine fields.
 */
export function useRevalidateOnLanguageChange<TFieldValues extends FieldValues>(
  errors: FieldErrors<TFieldValues>,
  trigger: UseFormTrigger<TFieldValues>,
): void {
  const errorsRef = useRef(errors)
  const triggerRef = useRef(trigger)

  useEffect(() => {
    errorsRef.current = errors
    triggerRef.current = trigger
  })

  useEffect(() => {
    const handleLanguageChanged = () => {
      const paths = collectRevalidatableErrorPaths(errorsRef.current as FieldErrors<FieldValues>)
      if (paths.length > 0) {
        void triggerRef.current(paths as FieldPath<TFieldValues>[])
      }
    }

    i18n.on('languageChanged', handleLanguageChanged)
    return () => {
      i18n.off('languageChanged', handleLanguageChanged)
    }
  }, [])
}
