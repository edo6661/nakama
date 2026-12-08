import { zodResolver } from '@hookform/resolvers/zod'
import { Info, Loader2, PencilLine } from 'lucide-react'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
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
import {
  datetimeLocalToRfc3339,
  formatWibDateTime,
  toDatetimeLocalValue,
} from '@/features/attendance/components/attendanceUtils'
import {
  getAttendanceErrorMessage,
  useCreateCorrectionMutation,
} from '@/features/attendance/hooks/useAttendance'
import type { AttendanceRecord } from '@/features/attendance/types/attendance.types'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { useMyProfileQuery } from '@/features/employees/hooks/useEmployees'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'

const reasonFieldName = () => i18n.t('validation:fields.reason')

const correctionSchema = z
  .object({
    correct_clock_in: z.boolean(),
    correct_clock_out: z.boolean(),
    proposed_clock_in: z.string(),
    proposed_clock_out: z.string(),
    reason: z
      .string()
      .trim()
      .min(10, zodMessage('fieldMinLength', { field: reasonFieldName, min: 10 }))
      .max(1000, zodMessage('fieldMaxLength', { field: reasonFieldName, max: 1000 })),
  })
  // superRefine runs at validation time, so i18n.t picks up the active language
  .superRefine((values, ctx) => {
    if (!values.correct_clock_in && !values.correct_clock_out) {
      ctx.addIssue({
        code: 'custom',
        message: i18n.t('attendance:correction.validation.sideRequired'),
        path: ['correct_clock_in'],
      })
    }

    if (values.correct_clock_in && !values.proposed_clock_in.trim()) {
      ctx.addIssue({
        code: 'custom',
        message: i18n.t('attendance:correction.validation.clockInRequired'),
        path: ['proposed_clock_in'],
      })
    }

    if (values.correct_clock_out && !values.proposed_clock_out.trim()) {
      ctx.addIssue({
        code: 'custom',
        message: i18n.t('attendance:correction.validation.clockOutRequired'),
        path: ['proposed_clock_out'],
      })
    }

    // out > in only when both sides are part of the request
    if (values.correct_clock_in && values.correct_clock_out) {
      const clockIn = datetimeLocalToRfc3339(values.proposed_clock_in)
      const clockOut = datetimeLocalToRfc3339(values.proposed_clock_out)
      if (
        clockIn &&
        clockOut &&
        new Date(clockOut).getTime() <= new Date(clockIn).getTime()
      ) {
        ctx.addIssue({
          code: 'custom',
          message: i18n.t('attendance:correction.validation.outAfterIn'),
          path: ['proposed_clock_out'],
        })
      }
    }
  })

type CorrectionFormValues = z.infer<typeof correctionSchema>

export interface CorrectionRequestDialogProps {
  record: AttendanceRecord | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CorrectionRequestDialog({
  record,
  open,
  onOpenChange,
}: CorrectionRequestDialogProps) {
  const { t } = useTranslation('attendance')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const profileQuery = useMyProfileQuery(open)
  const createMutation = useCreateCorrectionMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    watch,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<CorrectionFormValues>({
    resolver: zodResolver(correctionSchema),
    mode: 'onBlur',
    defaultValues: {
      correct_clock_in: true,
      correct_clock_out: true,
      proposed_clock_in: '',
      proposed_clock_out: '',
      reason: '',
    },
  })

  const correctClockIn = watch('correct_clock_in')
  const correctClockOut = watch('correct_clock_out')
  const reasonValue = watch('reason') ?? ''

  useRevalidateOnLanguageChange(errors, trigger)

  useEffect(() => {
    if (!open || !record) return
    // alpha / incomplete rows may have null clocks — seed sensible wib defaults for the date
    reset({
      correct_clock_in: true,
      correct_clock_out: true,
      proposed_clock_in:
        toDatetimeLocalValue(record.clock_in) || `${record.attendance_date}T08:00`,
      proposed_clock_out:
        toDatetimeLocalValue(record.clock_out) || `${record.attendance_date}T17:00`,
      reason: '',
    })
    clearErrors()
  }, [open, record, reset, clearErrors])

  const onSubmit = handleSubmit(async (values) => {
    if (!record) return

    try {
      await createMutation.mutateAsync({
        attendance_id: record.id,
        proposed_clock_in: values.correct_clock_in
          ? datetimeLocalToRfc3339(values.proposed_clock_in)
          : null,
        proposed_clock_out: values.correct_clock_out
          ? datetimeLocalToRfc3339(values.proposed_clock_out)
          : null,
        reason: values.reason.trim(),
      })
      onOpenChange(false)
    } catch (err) {
      let mappedField = false
      if (err instanceof ApiRequestError && isApiErrorDetail(err.error) && err.error.fields) {
        const fields = err.error.fields
        for (const [key, message] of Object.entries(fields)) {
          if (
            key === 'proposed_clock_in' ||
            key === 'proposed_clock_out' ||
            key === 'reason' ||
            key === 'attendance_id'
          ) {
            setError(key === 'attendance_id' ? 'reason' : key, {
              type: 'server',
              message,
            })
            mappedField = true
          }
        }
      }
      // toast alone is hidden behind the native dialog top layer
      if (!mappedField) {
        setError('root', {
          message: getAttendanceErrorMessage(err, t('correction.submitFailed')),
        })
      }
    }
  })

  const busy = isSubmitting || createMutation.isPending
  const profile = profileQuery.data
  const reviewerName =
    profile?.reports_to_id && profile.reports_to_name ? profile.reports_to_name : null
  const isHC = user?.active_role === 'HC'

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!busy} className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PencilLine className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('correction.title')}
          </DialogTitle>
          <DialogDescription>
            <Trans
              t={t}
              i18nKey="correction.description"
              values={{ date: record?.attendance_date ?? t('correction.thisRecord') }}
              components={{ date: <span className="font-medium text-foreground" /> }}
            />
          </DialogDescription>
        </DialogHeader>

        {record ? (
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <Trans
              t={t}
              i18nKey="correction.currentTimes"
              values={{
                clockIn: formatWibDateTime(record.clock_in),
                clockOut: formatWibDateTime(record.clock_out),
              }}
              components={{ time: <span className="font-medium text-foreground" /> }}
            />
          </div>
        ) : null}

        {profile ? (
          <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>
              {reviewerName ? (
                <>
                  <Trans
                    t={t}
                    i18nKey="correction.reviewer.named"
                    values={{ name: reviewerName }}
                    components={{ name: <span className="font-medium text-foreground" /> }}
                  />{' '}
                  {isHC ? t('correction.reviewer.hcAlsoAnother') : t('correction.reviewer.hcAlso')}
                </>
              ) : isHC ? (
                t('correction.reviewer.noManagerHc')
              ) : (
                t('correction.reviewer.noManager')
              )}
            </span>
          </div>
        ) : null}

        <form
          className="flex flex-col gap-4"
          onSubmit={onSubmit}
          onChange={() => {
            if (errors.root) clearErrors('root')
          }}
          noValidate
        >
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">{t('correction.wibHint')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={busy}
                    className="h-4 w-4 rounded border-input accent-primary"
                    {...register('correct_clock_in')}
                  />
                  <span className="text-sm font-medium text-foreground">
                    {t('correction.correctClockIn')}
                  </span>
                </label>
                <Label htmlFor="proposed_clock_in" className="sr-only">
                  {t('correction.proposedClockIn')}
                </Label>
                <Input
                  id="proposed_clock_in"
                  type="datetime-local"
                  aria-invalid={Boolean(errors.proposed_clock_in)}
                  disabled={busy || !correctClockIn}
                  {...register('proposed_clock_in')}
                />
                {errors.proposed_clock_in ? (
                  <p className="text-sm text-destructive-text">{errors.proposed_clock_in.message}</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    disabled={busy}
                    className="h-4 w-4 rounded border-input accent-primary"
                    {...register('correct_clock_out')}
                  />
                  <span className="text-sm font-medium text-foreground">
                    {t('correction.correctClockOut')}
                  </span>
                </label>
                <Label htmlFor="proposed_clock_out" className="sr-only">
                  {t('correction.proposedClockOut')}
                </Label>
                <Input
                  id="proposed_clock_out"
                  type="datetime-local"
                  aria-invalid={Boolean(errors.proposed_clock_out)}
                  disabled={busy || !correctClockOut}
                  {...register('proposed_clock_out')}
                />
                {errors.proposed_clock_out ? (
                  <p className="text-sm text-destructive-text">{errors.proposed_clock_out.message}</p>
                ) : null}
              </div>
            </div>
          </div>

          {errors.correct_clock_in ? (
            <p className="text-sm text-destructive-text" role="alert">
              {errors.correct_clock_in.message}
            </p>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="correction_reason">{tCommon('labels.reason')}</Label>
            <textarea
              id="correction_reason"
              rows={4}
              disabled={busy}
              aria-invalid={Boolean(errors.reason)}
              className="flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/30"
              placeholder={t('correction.reasonPlaceholder')}
              {...register('reason')}
            />
            <p className="text-xs text-muted-foreground">
              {t('correction.reasonHint', { count: reasonValue.trim().length })}
            </p>
            {errors.reason ? (
              <p className="text-sm text-destructive-text">{errors.reason.message}</p>
            ) : null}
          </div>

          {errors.root?.message ? <InlineAlert>{errors.root.message}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={busy || !record}>
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {tCommon('actions.submitting')}
                </>
              ) : (
                t('correction.submit')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
