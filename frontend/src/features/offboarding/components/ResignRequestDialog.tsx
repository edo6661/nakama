import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useEffect, useId, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getCurrentWibDateInput } from '@/features/offboarding/components/offboardingUtils'
import { useSubmitOffboardingMutation } from '@/features/offboarding/hooks/useOffboarding'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage, getApiFieldError } from '@/lib/api'
import { cn } from '@/lib/utils'

interface ResignFormValues {
  resignation_date: string
  last_working_day: string
  reason: string
}

export interface ResignRequestDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ResignRequestDialog({ open, onOpenChange }: ResignRequestDialogProps) {
  const { t } = useTranslation('offboarding')
  const { t: tCommon } = useTranslation('common')
  const submitMutation = useSubmitOffboardingMutation()
  const resignDateId = useId()
  const lastDayId = useId()
  const reasonId = useId()

  const schema = useMemo(
    () =>
      z
        .object({
          resignation_date: z
            .string()
            .trim()
            .min(1, zodMessage('fieldRequired', { field: () => i18n.t('offboarding:form.resignationDate') })),
          last_working_day: z
            .string()
            .trim()
            .min(1, zodMessage('fieldRequired', { field: () => i18n.t('offboarding:form.lastWorkingDay') })),
          reason: z
            .string()
            .trim()
            .min(1, zodMessage('fieldRequired', { field: () => i18n.t('offboarding:form.reason') }))
            .max(
              1000,
              zodMessage('fieldMaxLength', {
                field: () => i18n.t('offboarding:form.reason'),
                max: 1000,
              }),
            ),
        })
        .refine(
          (values) =>
            !values.resignation_date ||
            !values.last_working_day ||
            values.last_working_day >= values.resignation_date,
          {
            path: ['last_working_day'],
            error: () => i18n.t('offboarding:form.validation.lastDayBeforeResign'),
          },
        ),
    [],
  )

  const form = useForm<ResignFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      resignation_date: getCurrentWibDateInput(),
      last_working_day: getCurrentWibDateInput(),
      reason: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (open) {
      const today = getCurrentWibDateInput()
      form.reset({
        resignation_date: today,
        last_working_day: today,
        reason: '',
      })
      form.clearErrors()
    }
  }, [open, form])

  const clearRootError = () => {
    if (form.formState.errors.root) {
      form.clearErrors('root')
    }
  }

  const handleSubmit = form.handleSubmit(async (values) => {
    form.clearErrors('root')
    try {
      await submitMutation.mutateAsync({
        resignation_date: values.resignation_date,
        last_working_day: values.last_working_day,
        reason: values.reason.trim(),
      })
      onOpenChange(false)
    } catch (err) {
      const resignFieldErr = getApiFieldError(err, 'resignation_date')
      const lastDayFieldErr = getApiFieldError(err, 'last_working_day')
      const reasonFieldErr = getApiFieldError(err, 'reason')
      if (resignFieldErr) {
        form.setError('resignation_date', { type: 'server', message: resignFieldErr })
      }
      if (lastDayFieldErr) {
        form.setError('last_working_day', { type: 'server', message: lastDayFieldErr })
      }
      if (reasonFieldErr) {
        form.setError('reason', { type: 'server', message: reasonFieldErr })
      }
      if (!resignFieldErr && !lastDayFieldErr && !reasonFieldErr) {
        form.setError('root', {
          type: 'server',
          message: getApiErrorMessage(err, t('errors.submit')),
        })
      }
    }
  })

  const isPending = submitMutation.isPending || form.formState.isSubmitting

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('form.title')}</DialogTitle>
          <DialogDescription>{t('form.description')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {form.formState.errors.root?.message ? (
            <InlineAlert variant="destructive">{form.formState.errors.root.message}</InlineAlert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={resignDateId}>{t('form.resignationDate')}</Label>
              <Input
                id={resignDateId}
                type="date"
                disabled={isPending}
                aria-invalid={Boolean(form.formState.errors.resignation_date)}
                {...form.register('resignation_date', { onChange: clearRootError })}
              />
              {form.formState.errors.resignation_date?.message ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.resignation_date.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={lastDayId}>{t('form.lastWorkingDay')}</Label>
              <Input
                id={lastDayId}
                type="date"
                disabled={isPending}
                aria-invalid={Boolean(form.formState.errors.last_working_day)}
                {...form.register('last_working_day', { onChange: clearRootError })}
              />
              {form.formState.errors.last_working_day?.message ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.last_working_day.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={reasonId}>{t('form.reason')}</Label>
            <textarea
              id={reasonId}
              rows={4}
              maxLength={1000}
              disabled={isPending}
              placeholder={t('form.reasonPlaceholder')}
              aria-invalid={Boolean(form.formState.errors.reason)}
              className={cn(
                'flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                form.formState.errors.reason && 'border-destructive',
              )}
              {...form.register('reason', { onChange: clearRootError })}
            />
            {form.formState.errors.reason?.message ? (
              <p className="text-xs text-destructive">{form.formState.errors.reason.message}</p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t('actions.submitting')}
                </>
              ) : (
                t('actions.submitResignation')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
