import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, Building2, Eye, EyeOff, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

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
  createCompanyFormSchema,
  type CreateCompanyFormValues,
} from '@/features/superadmin/components/companyFormSchema'
import { CompanyPolicyFields } from '@/features/superadmin/components/CompanyPolicyFields'
import { useCreateCompanyMutation } from '@/features/superadmin/hooks/useCompanies'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'

export interface CreateCompanyDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const DEFAULT_VALUES: CreateCompanyFormValues = {
  name: '',
  code: '',
  admin_email: '',
  admin_password: '',
  work_days_per_week: 5,
  face_similarity_threshold: 0.8,
  payroll_cutoff_day: 25,
  manpower_approval_policy: 'DIRECT_MANAGER',
}

export function CreateCompanyDialog({ open, onOpenChange }: CreateCompanyDialogProps) {
  const { t } = useTranslation('superadmin')
  const createMutation = useCreateCompanyMutation()
  const [showPassword, setShowPassword] = useState(false)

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
  } = useForm<CreateCompanyFormValues>({
    resolver: zodResolver(createCompanyFormSchema),
    mode: 'onBlur',
    defaultValues: DEFAULT_VALUES,
  })

  useRevalidateOnLanguageChange(errors, trigger)

  useEffect(() => {
    if (open) {
      reset(DEFAULT_VALUES)
      setShowPassword(false)
    }
  }, [open, reset])

  const isPending = isSubmitting || createMutation.isPending
  const thresholdValue = watch('face_similarity_threshold')

  const onSubmit = async (values: CreateCompanyFormValues) => {
    clearErrors('root')
    try {
      await createMutation.mutateAsync({
        name: values.name.trim(),
        code: values.code.trim().toUpperCase(),
        admin_email: values.admin_email.trim().toLowerCase(),
        admin_password: values.admin_password,
        work_days_per_week: values.work_days_per_week,
        face_similarity_threshold: Math.round(values.face_similarity_threshold * 100) / 100,
        payroll_cutoff_day: values.payroll_cutoff_day,
        manpower_approval_policy: values.manpower_approval_policy,
      })
      onOpenChange(false)
    } catch (err) {
      applyServerFormErrors(
        err,
        setError,
        [
          'name',
          'code',
          'admin_email',
          'admin_password',
          'work_days_per_week',
          'face_similarity_threshold',
          'payroll_cutoff_day',
          'manpower_approval_policy',
        ],
        t('create.fallback'),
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
            <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('create.title')}
          </DialogTitle>
          <DialogDescription>{t('create.description')}</DialogDescription>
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
              <Label htmlFor="create-company-name">
                {t('form.companyName')} <span aria-hidden="true" className="text-destructive">*</span>
              </Label>
              <Input
                id="create-company-name"
                placeholder={t('form.namePlaceholder')}
                disabled={isPending}
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'create-company-name-error' : undefined}
                {...register('name', {
                  onChange: () => {
                    if (errors.root) clearErrors('root')
                  },
                })}
              />
              {errors.name?.message ? (
                <p id="create-company-name-error" role="alert" className="text-xs text-destructive">
                  {errors.name.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-company-code">
                {t('form.companyCode')} <span aria-hidden="true" className="text-destructive">*</span>
              </Label>
              <Input
                id="create-company-code"
                placeholder={t('form.codePlaceholder')}
                autoCapitalize="characters"
                spellCheck={false}
                disabled={isPending}
                className="font-mono uppercase"
                aria-invalid={Boolean(errors.code)}
                aria-describedby={errors.code ? 'create-company-code-error' : undefined}
                {...register('code', {
                  onChange: (e) => {
                    e.target.value = String(e.target.value).toUpperCase()
                    if (errors.root) clearErrors('root')
                  },
                })}
              />
              {errors.code?.message ? (
                <p id="create-company-code-error" role="alert" className="text-xs text-destructive">
                  {errors.code.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-admin-email">
                {t('form.adminEmail')} <span aria-hidden="true" className="text-destructive">*</span>
              </Label>
              <Input
                id="create-admin-email"
                type="email"
                autoComplete="off"
                spellCheck={false}
                placeholder={t('form.emailPlaceholder')}
                disabled={isPending}
                aria-invalid={Boolean(errors.admin_email)}
                aria-describedby={errors.admin_email ? 'create-admin-email-error' : undefined}
                {...register('admin_email', {
                  onChange: () => {
                    if (errors.root) clearErrors('root')
                  },
                })}
              />
              {errors.admin_email?.message ? (
                <p id="create-admin-email-error" role="alert" className="text-xs text-destructive">
                  {errors.admin_email.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="create-admin-password">
                {t('form.adminPassword')} <span aria-hidden="true" className="text-destructive">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="create-admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t('form.passwordPlaceholder')}
                  disabled={isPending}
                  className="pr-10"
                  aria-invalid={Boolean(errors.admin_password)}
                  aria-describedby={
                    errors.admin_password ? 'create-admin-password-error' : undefined
                  }
                  {...register('admin_password', {
                    onChange: () => {
                      if (errors.root) clearErrors('root')
                    },
                  })}
                />
                <button
                  type="button"
                  aria-pressed={showPassword}
                  aria-label={showPassword ? t('form.hidePassword') : t('form.showPassword')}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {errors.admin_password?.message ? (
                <p
                  id="create-admin-password-error"
                  role="alert"
                  className="text-xs text-destructive"
                >
                  {errors.admin_password.message}
                </p>
              ) : null}
            </div>
          </div>

          <CompanyPolicyFields
            idPrefix="create"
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
              {t('create.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('create.submitting')}
                </>
              ) : (
                t('create.submit')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
