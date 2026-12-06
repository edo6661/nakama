import type { ParseKeys, TFunction } from 'i18next'
import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form'
import { z } from 'zod'

import type { ManpowerApprovalPolicy } from '@/features/superadmin/types/superadmin.types'
import i18n from '@/i18n'
import { getApiErrorCode } from '@/i18n/errors'
import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'

type SuperadminKey = ParseKeys<'superadmin'>
export type SuperadminTranslator = TFunction<'superadmin'>

// lazy zod message so schema-level rules follow the active language at validation time
function superadminZodMessage(
  key: Extract<SuperadminKey, `validation.${string}`>,
  params?: Record<string, string | number>,
): { error: () => string } {
  return { error: () => i18n.t(key, { ns: 'superadmin', ...params }) }
}

const MANPOWER_POLICY_LABEL_KEYS = {
  DIRECT_MANAGER: 'policy.label.DIRECT_MANAGER',
  HC_DEPARTMENT: 'policy.label.HC_DEPARTMENT',
} as const satisfies Record<ManpowerApprovalPolicy, SuperadminKey>

// unknown backend policies fall back to the raw value instead of crashing
export function getManpowerPolicyLabel(t: SuperadminTranslator, policy: string): string {
  const key = MANPOWER_POLICY_LABEL_KEYS[policy as ManpowerApprovalPolicy]
  return key ? t(key) : policy
}

// matches backend companyCodePattern: uppercase alphanumeric slug separated by - or _
export const COMPANY_CODE_PATTERN = /^[A-Z0-9]+(?:[-_][A-Z0-9]+)*$/

export const companySettingsFormSchema = z.object({
  work_days_per_week: z
    .number(superadminZodMessage('validation.workDaysInvalid'))
    .int(superadminZodMessage('validation.workDaysInvalid'))
    .min(5, superadminZodMessage('validation.workDaysRange'))
    .max(6, superadminZodMessage('validation.workDaysRange')),
  face_similarity_threshold: z
    .number(superadminZodMessage('validation.thresholdInvalid'))
    .min(0.5, superadminZodMessage('validation.thresholdMin', { min: '0.50' }))
    .max(0.99, superadminZodMessage('validation.thresholdMax', { max: '0.99' })),
  payroll_cutoff_day: z
    .number(superadminZodMessage('validation.cutoffInvalid'))
    .int(superadminZodMessage('validation.cutoffWhole'))
    .min(1, superadminZodMessage('validation.cutoffRange', { min: 1, max: 28 }))
    .max(28, superadminZodMessage('validation.cutoffRange', { min: 1, max: 28 })),
  manpower_approval_policy: z.enum(['DIRECT_MANAGER', 'HC_DEPARTMENT'], {
    error: () => i18n.t('validation.policyInvalid', { ns: 'superadmin' }),
  }),
})

export const companyIdentityFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, superadminZodMessage('validation.nameRequired'))
    .max(150, superadminZodMessage('validation.nameMax', { max: 150 })),
  code: z
    .string()
    .trim()
    .transform((val) => val.toUpperCase())
    .pipe(
      z
        .string()
        .min(1, superadminZodMessage('validation.codeRequired'))
        .max(50, superadminZodMessage('validation.codeMax', { max: 50 }))
        .regex(COMPANY_CODE_PATTERN, superadminZodMessage('validation.codePattern')),
    ),
})

export const createCompanyFormSchema = companyIdentityFormSchema
  .extend({
    admin_email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, superadminZodMessage('validation.adminEmailRequired'))
      .max(150, superadminZodMessage('validation.emailMax', { max: 150 }))
      .email(superadminZodMessage('validation.emailInvalid')),
    admin_password: z
      .string()
      .min(8, superadminZodMessage('validation.passwordMin', { min: 8 }))
      .max(72, superadminZodMessage('validation.passwordMax', { max: 72 })),
  })
  .merge(companySettingsFormSchema)

export const editCompanyFormSchema = companyIdentityFormSchema.merge(companySettingsFormSchema)

export type CreateCompanyFormValues = z.infer<typeof createCompanyFormSchema>
export type EditCompanyFormValues = z.infer<typeof editCompanyFormSchema>

const TRANSLATED_FIELD_ERROR_CODES: ReadonlySet<string> = new Set([
  'COMPANY_CODE_CONFLICT',
  'USER_EMAIL_CONFLICT',
])

export function applyServerFormErrors<TFormValues extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<TFormValues>,
  allowedFields: ReadonlyArray<FieldPath<TFormValues>>,
  fallbackMessage: string,
): void {
  if (err instanceof ApiRequestError && isApiErrorDetail(err.error) && err.error.fields) {
    // conflict codes carry english field text ("already exists"); show the code-mapped copy instead
    const isConflict = TRANSLATED_FIELD_ERROR_CODES.has(getApiErrorCode(err) ?? '')
    let mappedField = false
    for (const [field, message] of Object.entries(err.error.fields)) {
      if (allowedFields.includes(field as FieldPath<TFormValues>)) {
        setError(field as FieldPath<TFormValues>, {
          message: isConflict ? getApiErrorMessage(err, message) : message,
        })
        mappedField = true
      }
    }
    if (mappedField) {
      return
    }
  }

  setError('root', { message: getApiErrorMessage(err, fallbackMessage) })
}
