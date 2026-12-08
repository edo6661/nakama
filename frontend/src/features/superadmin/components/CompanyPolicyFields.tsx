import type { FieldErrors, UseFormRegister, UseFormSetValue } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { getManpowerPolicyLabel } from '@/features/superadmin/components/companyFormSchema'
import type { ManpowerApprovalPolicy } from '@/features/superadmin/types/superadmin.types'

interface CompanyPolicyFieldShape {
  work_days_per_week: number
  face_similarity_threshold: number
  payroll_cutoff_day: number
  manpower_approval_policy: ManpowerApprovalPolicy
}

export interface CompanyPolicyFieldsProps<TFormValues extends CompanyPolicyFieldShape> {
  idPrefix: string
  register: UseFormRegister<TFormValues>
  setValue: UseFormSetValue<TFormValues>
  errors: FieldErrors<TFormValues>
  thresholdValue: number
  disabled?: boolean
}

export function CompanyPolicyFields<TFormValues extends CompanyPolicyFieldShape>({
  idPrefix,
  register,
  setValue,
  errors,
  thresholdValue,
  disabled = false,
}: CompanyPolicyFieldsProps<TFormValues>) {
  const { t } = useTranslation('superadmin')
  const safeThreshold = Number.isFinite(thresholdValue)
    ? Math.min(0.99, Math.max(0.5, thresholdValue))
    : 0.8

  // cast field names once so shared component works cleanly with both create & edit form types
  const workDaysRegister = register('work_days_per_week' as never, { valueAsNumber: true })
  const thresholdRegister = register('face_similarity_threshold' as never, { valueAsNumber: true })
  const cutoffRegister = register('payroll_cutoff_day' as never, { valueAsNumber: true })
  const policyRegister = register('manpower_approval_policy' as never)

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border bg-muted/30 p-4">
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-semibold text-foreground">{t('policyFields.title')}</p>
        <p className="text-xs text-muted-foreground">{t('policyFields.description')}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-work-days`}>{t('policyFields.workDays')}</Label>
          <Select
            id={`${idPrefix}-work-days`}
            disabled={disabled}
            aria-invalid={Boolean(errors.work_days_per_week)}
            aria-describedby={errors.work_days_per_week ? `${idPrefix}-work-days-error` : undefined}
            {...workDaysRegister}
          >
            <option value={5}>{t('policyFields.workDays5')}</option>
            <option value={6}>{t('policyFields.workDays6')}</option>
          </Select>
          {errors.work_days_per_week?.message ? (
            <p id={`${idPrefix}-work-days-error`} role="alert" className="text-xs text-destructive-text">
              {String(errors.work_days_per_week.message)}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-cutoff-day`}>{t('policyFields.cutoffDay')}</Label>
          <Input
            id={`${idPrefix}-cutoff-day`}
            type="number"
            min={1}
            max={28}
            step={1}
            disabled={disabled}
            aria-invalid={Boolean(errors.payroll_cutoff_day)}
            aria-describedby={errors.payroll_cutoff_day ? `${idPrefix}-cutoff-day-error` : undefined}
            {...cutoffRegister}
          />
          {errors.payroll_cutoff_day?.message ? (
            <p id={`${idPrefix}-cutoff-day-error`} role="alert" className="text-xs text-destructive-text">
              {String(errors.payroll_cutoff_day.message)}
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`${idPrefix}-face-threshold`}>{t('policyFields.faceThreshold')}</Label>
          <span className="rounded-md border border-border bg-card px-2 py-0.5 font-mono text-xs font-medium text-foreground">
            {safeThreshold.toFixed(2)}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <input
            aria-label={t('policyFields.faceThresholdSlider')}
            type="range"
            min={0.5}
            max={0.99}
            step={0.01}
            disabled={disabled}
            value={safeThreshold}
            onChange={(e) => {
              const parsed = Number.parseFloat(e.target.value)
              setValue('face_similarity_threshold' as never, parsed as never, {
                shouldValidate: true,
                shouldDirty: true,
              })
            }}
            className="h-2 w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
          />
          <Input
            id={`${idPrefix}-face-threshold`}
            type="number"
            min={0.5}
            max={0.99}
            step={0.01}
            disabled={disabled}
            className="w-24 shrink-0 font-mono"
            aria-invalid={Boolean(errors.face_similarity_threshold)}
            aria-describedby={
              errors.face_similarity_threshold ? `${idPrefix}-face-threshold-error` : undefined
            }
            {...thresholdRegister}
          />
        </div>
        <p className="text-xs text-muted-foreground">{t('policyFields.faceThresholdHelp')}</p>
        {errors.face_similarity_threshold?.message ? (
          <p
            id={`${idPrefix}-face-threshold-error`}
            role="alert"
            className="text-xs text-destructive-text"
          >
            {String(errors.face_similarity_threshold.message)}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${idPrefix}-manpower-policy`}>{t('policyFields.manpowerPolicy')}</Label>
        <Select
          id={`${idPrefix}-manpower-policy`}
          disabled={disabled}
          aria-invalid={Boolean(errors.manpower_approval_policy)}
          aria-describedby={
            errors.manpower_approval_policy ? `${idPrefix}-manpower-policy-error` : undefined
          }
          {...policyRegister}
        >
          <option value="DIRECT_MANAGER">
            {t('policy.option', {
              label: getManpowerPolicyLabel(t, 'DIRECT_MANAGER'),
              code: 'DIRECT_MANAGER',
            })}
          </option>
          <option value="HC_DEPARTMENT">
            {t('policy.option', {
              label: getManpowerPolicyLabel(t, 'HC_DEPARTMENT'),
              code: 'HC_DEPARTMENT',
            })}
          </option>
        </Select>
        <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
          <li>{t('policy.help.DIRECT_MANAGER')}</li>
          <li>{t('policy.help.HC_DEPARTMENT')}</li>
        </ul>
        {errors.manpower_approval_policy?.message ? (
          <p
            id={`${idPrefix}-manpower-policy-error`}
            role="alert"
            className="text-xs text-destructive-text"
          >
            {String(errors.manpower_approval_policy.message)}
          </p>
        ) : null}
      </div>
    </div>
  )
}
