import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, Loader2, SlidersHorizontal } from 'lucide-react'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  applyServerFormErrors,
  editCompanyFormSchema,
  type EditCompanyFormValues,
} from '@/features/superadmin/components/companyFormSchema'
import { CompanyPolicyFields } from '@/features/superadmin/components/CompanyPolicyFields'
import { useUpdateCompanyMutation } from '@/features/superadmin/hooks/useCompanies'
import type { Company } from '@/features/superadmin/types/superadmin.types'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'

export interface EditCompanyDialogProps {
  company: Company | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function EditCompanyDialog({ company, open, onOpenChange }: EditCompanyDialogProps) {
  const { t } = useTranslation('superadmin')
  const updateMutation = useUpdateCompanyMutation()

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    clearErrors,
    trigger,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<EditCompanyFormValues>({
    resolver: zodResolver(editCompanyFormSchema),
    mode: 'onBlur',
    defaultValues: {
      name: '',
      code: '',
      work_days_per_week: 5,
      face_similarity_threshold: 0.8,
      payroll_cutoff_day: 25,
      manpower_approval_policy: 'DIRECT_MANAGER',
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  useEffect(() => {
    if (open && company) {
      reset({
        name: company.name,
        code: company.code,
        work_days_per_week: company.settings?.work_days_per_week ?? 5,
        face_similarity_threshold: company.settings?.face_similarity_threshold ?? 0.8,
        payroll_cutoff_day: company.settings?.payroll_cutoff_day ?? 25,
        manpower_approval_policy: company.settings?.manpower_approval_policy ?? 'DIRECT_MANAGER',
      })
    }
  }, [company, open, reset])

  const isPending = isSubmitting || updateMutation.isPending
  const thresholdValue = watch('face_similarity_threshold')

  const onSubmit = async (values: EditCompanyFormValues) => {
    if (!company) {
      return
    }
    clearErrors('root')
    try {
      await updateMutation.mutateAsync({
        id: company.id,
        payload: {
          name: values.name.trim(),
          code: values.code.trim().toUpperCase(),
          logo_url: company.logo_url,
          work_days_per_week: values.work_days_per_week,
          face_similarity_threshold: Math.round(values.face_similarity_threshold * 100) / 100,
          payroll_cutoff_day: values.payroll_cutoff_day,
          manpower_approval_policy: values.manpower_approval_policy,
        },
      })
      onOpenChange(false)
    } catch (err) {
      applyServerFormErrors(
        err,
        setError,
        [
          'name',
          'code',
          'work_days_per_week',
          'face_similarity_threshold',
          'payroll_cutoff_day',
          'manpower_approval_policy',
        ],
        t('edit.fallback'),
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeOnOutsideClick={!isPending}
        className="max-h-[90dvh] max-w-xl overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('edit.title')}
          </DialogTitle>
          <DialogDescription>
            <Trans
              t={t}
              i18nKey="edit.description"
              values={{ name: company?.name ?? t('edit.thisTenant') }}
              components={{ name: <span className="font-medium text-foreground" /> }}
            />
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          {errors.root?.message ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errors.root.message}</span>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-company-name">
                {t('form.companyName')} <span aria-hidden="true" className="text-destructive">*</span>
              </Label>
              <Input
                id="edit-company-name"
                disabled={isPending}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'edit-company-name-error' : undefined}
                {...register('name', {
                  onChange: () => {
                    if (errors.root) clearErrors('root')
                  },
                })}
              />
              {errors.name?.message ? (
                <p id="edit-company-name-error" role="alert" className="text-xs text-destructive">
                  {errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="edit-company-code">
                {t('form.companyCode')} <span aria-hidden="true" className="text-destructive">*</span>
              </Label>
              <Input
                id="edit-company-code"
                autoCapitalize="characters"
                spellCheck={false}
                disabled={isPending}
                className="font-mono uppercase"
                aria-invalid={Boolean(errors.code)}
                aria-describedby={errors.code ? 'edit-company-code-error' : undefined}
                {...register('code', {
                  onChange: (e) => {
                    e.target.value = String(e.target.value).toUpperCase()
                    if (errors.root) clearErrors('root')
                  },
                })}
              />
              {errors.code?.message ? (
                <p id="edit-company-code-error" role="alert" className="text-xs text-destructive">
                  {errors.code.message}
                </p>
              ) : null}
            </div>
          </div>

          <CompanyPolicyFields
            idPrefix="edit"
            register={register}
            setValue={setValue}
            errors={errors}
            thresholdValue={thresholdValue}
            disabled={isPending}
          />

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              {t('edit.cancel')}
            </Button>
            <Button type="submit" disabled={isPending || !company}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('edit.submitting')}
                </>
              ) : (
                t('edit.submit')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
