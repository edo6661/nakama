import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form'
import { z } from 'zod'

import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'

// matches backend companyCodePattern: uppercase alphanumeric slug separated by - or _
export const COMPANY_CODE_PATTERN = /^[A-Z0-9]+(?:[-_][A-Z0-9]+)*$/

export const companySettingsFormSchema = z.object({
  work_days_per_week: z
    .number({ message: 'Work days must be 5 or 6' })
    .int('Work days must be 5 or 6')
    .min(5, 'Work days per week must be 5 or 6')
    .max(6, 'Work days per week must be 5 or 6'),
  face_similarity_threshold: z
    .number({ message: 'Face similarity threshold must be a valid number' })
    .min(0.5, 'Threshold must be at least 0.50')
    .max(0.99, 'Threshold must be at most 0.99'),
  payroll_cutoff_day: z
    .number({ message: 'Payroll cutoff day must be a valid number' })
    .int('Payroll cutoff day must be a whole number')
    .min(1, 'Cutoff day must be between 1 and 28')
    .max(28, 'Cutoff day must be between 1 and 28'),
  manpower_approval_policy: z.enum(['DIRECT_MANAGER', 'HC_DEPARTMENT'], {
    message: 'Select a valid manpower approval policy',
  }),
})

export const companyIdentityFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Company name is required')
    .max(150, 'Company name must be at most 150 characters'),
  code: z
    .string()
    .trim()
    .transform((val) => val.toUpperCase())
    .pipe(
      z
        .string()
        .min(1, 'Company code is required')
        .max(50, 'Company code must be at most 50 characters')
        .regex(
          COMPANY_CODE_PATTERN,
          'Use uppercase letters, numbers, hyphens, or underscores (e.g. NAKAMA-01)',
        ),
    ),
})

export const createCompanyFormSchema = companyIdentityFormSchema
  .extend({
    admin_email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, 'Initial admin email is required')
      .max(150, 'Email must be at most 150 characters')
      .email('Please enter a valid email address'),
    admin_password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(72, 'Password must be at most 72 characters'),
  })
  .merge(companySettingsFormSchema)

export const editCompanyFormSchema = companyIdentityFormSchema.merge(companySettingsFormSchema)

export type CreateCompanyFormValues = z.infer<typeof createCompanyFormSchema>
export type EditCompanyFormValues = z.infer<typeof editCompanyFormSchema>

export function applyServerFormErrors<TFormValues extends FieldValues>(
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

  setError('root', { message: getApiErrorMessage(err, fallbackMessage) })
}
