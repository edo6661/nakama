import type { ParseKeys, TFunction } from 'i18next'
import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form'

import type { BadgeProps } from '@/components/ui/badge'
import { getEmployeeErrorMessage } from '@/features/employees/hooks/useEmployees'
import type {
  EmployeeGender,
  EmployeeStatus,
  EmploymentStatus,
} from '@/features/employees/types/employee.types'
import i18n from '@/i18n'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { formatIDR } from '@/lib/money'

type EmployeesKey = ParseKeys<'employees'>
export type EmployeesTranslator = TFunction<'employees'>

const EMPLOYEE_STATUS_KEYS = {
  ACTIVE: 'status.active',
  INACTIVE: 'status.inactive',
  RESIGNED: 'status.resigned',
  TERMINATED: 'status.terminated',
} as const satisfies Record<EmployeeStatus, EmployeesKey>

const EMPLOYMENT_TYPE_KEYS = {
  PERMANENT: 'employmentType.permanent',
  CONTRACT: 'employmentType.contract',
  PROBATION: 'employmentType.probation',
  INTERN: 'employmentType.intern',
} as const satisfies Record<EmploymentStatus, EmployeesKey>

const GENDER_KEYS = {
  MALE: 'gender.male',
  FEMALE: 'gender.female',
} as const satisfies Record<EmployeeGender, EmployeesKey>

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
        // server type keeps these out of the language-change revalidation
        setError(field as FieldPath<TFormValues>, { type: 'server', message })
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

// unknown backend enums fall back to the raw value instead of crashing
export function getEmployeeStatusLabel(t: EmployeesTranslator, status: string): string {
  const key = EMPLOYEE_STATUS_KEYS[status as EmployeeStatus]
  return key ? t(key) : status
}

export function getEmploymentTypeLabel(t: EmployeesTranslator, status: string): string {
  const key = EMPLOYMENT_TYPE_KEYS[status as EmploymentStatus]
  return key ? t(key) : status
}

export function getGenderLabel(t: EmployeesTranslator, gender: string | null | undefined): string {
  if (!gender) {
    return ''
  }
  const key = GENDER_KEYS[gender as EmployeeGender]
  return key ? t(key) : gender
}

// lazy zod message so schema-level rules follow the active language at validation time
export function employeesZodMessage(key: EmployeesKey): { error: () => string } {
  return { error: () => i18n.t(key, { ns: 'employees' }) }
}

export function employeeFieldName(key: Extract<EmployeesKey, `fieldNames.${string}`>): () => string {
  return () => i18n.t(key, { ns: 'employees' })
}
