import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form'

import type { BadgeProps } from '@/components/ui/badge'
import { getEmployeeErrorMessage } from '@/features/employees/hooks/useEmployees'
import type { EmployeeStatus, EmploymentStatus } from '@/features/employees/types/employee.types'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { formatIDR } from '@/lib/money'

export function applyEmployeeServerErrors<TFormValues extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<TFormValues>,
  allowedFields: ReadonlyArray<FieldPath<TFormValues>>,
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
    message: getEmployeeErrorMessage(err, fallbackMessage),
  })
}

export function formatEmployeeDate(isoDate: string | null | undefined): string {
  return formatDate(isoDate, { fallback: '-', day: 'numeric', englishLocale: 'en-US' })
}

/** salary tab display alias — same digits as formatIDR, no Rp prefix */
export function formatCurrencyIDR(amount: number | null | undefined): string {
  return formatIDR(amount)
}

export function getEmployeeStatusBadgeVariant(
  status: EmployeeStatus,
): NonNullable<BadgeProps['variant']> {
  switch (status) {
    case 'ACTIVE':
      return 'success'
    case 'INACTIVE':
      return 'warning'
    case 'RESIGNED':
      return 'secondary'
    case 'TERMINATED':
      return 'destructive'
    default:
      return 'outline'
  }
}

export function getEmploymentTypeLabel(status: EmploymentStatus): string {
  switch (status) {
    case 'PERMANENT':
      return 'Permanent'
    case 'CONTRACT':
      return 'Contract'
    case 'PROBATION':
      return 'Probation'
    case 'INTERN':
      return 'Intern'
    default:
      return status
  }
}
