import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form'

import type { BadgeProps } from '@/components/ui/badge'
import { getEmployeeErrorMessage } from '@/features/employees/hooks/useEmployees'
import type { EmployeeStatus, EmploymentStatus } from '@/features/employees/types/employee.types'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'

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
  if (!isoDate) {
    return '-'
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim())
  const parsed = match
    ? new Date(
        Number.parseInt(match[1], 10),
        Number.parseInt(match[2], 10) - 1,
        Number.parseInt(match[3], 10),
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

export function formatCurrencyIDR(amount: number | null | undefined): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(safe)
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
