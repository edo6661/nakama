import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form'

import { getMasterMutationErrorMessage } from '@/features/master-data/hooks/useMasterData'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'
import { formatDate } from '@/lib/format'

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
  return formatDate(isoDate, { fallback: '-', day: 'numeric', englishLocale: 'en-US' })
}
