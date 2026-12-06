import type { ParseKeys, TFunction } from 'i18next'
import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form'

import { getMasterMutationErrorMessage } from '@/features/master-data/hooks/useMasterData'
import type { TenantRole } from '@/features/master-data/types/master.types'
import i18n from '@/i18n'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'
import { formatDate } from '@/lib/format'

type MasterDataKey = ParseKeys<'masterData'>
export type MasterDataTranslator = TFunction<'masterData'>

// lazy zod message so schema-level rules follow the active language at validation time
export function masterZodMessage(
  key: Extract<MasterDataKey, `validation.${string}`>,
  params?: Record<string, string | number>,
): { error: () => string } {
  return { error: () => i18n.t(key, { ns: 'masterData', ...params }) }
}

const TENANT_ROLE_KEYS = {
  ADMIN: 'roles.ADMIN',
  HC: 'roles.HC',
  KARYAWAN: 'roles.KARYAWAN',
} as const satisfies Record<TenantRole, MasterDataKey>

// unknown backend roles fall back to the raw value instead of crashing
export function getTenantRoleLabel(t: MasterDataTranslator, role: string): string {
  const key = TENANT_ROLE_KEYS[role as TenantRole]
  return key ? t(key) : role
}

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
