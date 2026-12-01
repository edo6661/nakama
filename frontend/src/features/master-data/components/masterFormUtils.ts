import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form'

import { getMasterMutationErrorMessage } from '@/features/master-data/hooks/useMasterData'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'

export function applyMasterServerErrors<TFormValues extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<TFormValues>,
  allowedFields: ReadonlyArray<FieldPath<TFormValues>>,
  entityLabel: string,
  fallbackMessage: string,
): void {
  if (err instanceof ApiRequestError && isApiErrorDetail(err.error) && err.error.fields) {
    let mappedField = false
    for (const [field, message] of Object.entries(err.error.fields)) {
      if (allowedFields.includes(field as FieldPath<TFormValues>)) {
        setError(field as FieldPath<TFormValues>, { message })
        mappedField = true
      }
    }
    if (mappedField) {
      return
    }
  }

  setError('root', {
    message: getMasterMutationErrorMessage(err, entityLabel, fallbackMessage),
  })
}

export function formatShortDate(isoDate: string): string {
  // parse date-only YYYY-MM-DD in local time so western timezones never shift the day backward
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  const parsed = dateOnlyMatch
    ? new Date(
        Number.parseInt(dateOnlyMatch[1], 10),
        Number.parseInt(dateOnlyMatch[2], 10) - 1,
        Number.parseInt(dateOnlyMatch[3], 10),
      )
    : new Date(isoDate)

  if (Number.isNaN(parsed.getTime())) {
    return '-'
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed)
}
