import { zodResolver } from '@hookform/resolvers/zod'
import { CalendarPlus, Loader2 } from 'lucide-react'
import { useMemo } from 'react'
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
import { Select } from '@/components/ui/select'
import {
  getCurrentWibMonthYear,
  getPayrollMonthOptions,
} from '@/features/payroll/components/payrollUtils'
import {
  getPayrollErrorMessage,
  useCreatePeriodMutation,
} from '@/features/payroll/hooks/usePayroll'
import type { PayrollPeriod } from '@/features/payroll/types/payroll.types'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'

const createPeriodSchema = z.object({
  period_month: z.coerce
    .number()
    .int(zodMessage('invalidInteger'))
    .min(1, zodMessage('range', { min: 1, max: 12 }))
    .max(12, zodMessage('range', { min: 1, max: 12 })),
  period_year: z.coerce
    .number()
    .int(zodMessage('invalidInteger'))
    .min(2000, zodMessage('range', { min: 2000, max: 2100 }))
    .max(2100, zodMessage('range', { min: 2000, max: 2100 })),
})

type CreatePeriodFormValues = z.input<typeof createPeriodSchema>
type CreatePeriodParsedValues = z.output<typeof createPeriodSchema>

interface CreatePeriodDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated?: (period: PayrollPeriod) => void
}

export function CreatePeriodDialog({
  open,
  onOpenChange,
  onCreated,
}: CreatePeriodDialogProps) {
  const { t } = useTranslation('payroll')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('createPeriod.title')}</DialogTitle>
          <DialogDescription>{t('createPeriod.description')}</DialogDescription>
        </DialogHeader>

        {open ? (
          <CreatePeriodFormBody
            onClose={() => onOpenChange(false)}
            onCreated={onCreated}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function CreatePeriodFormBody({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated?: (period: PayrollPeriod) => void
}) {
  // also re-renders month names on language change
  const { t } = useTranslation('payroll')
  const createMutation = useCreatePeriodMutation()
  const defaults = useMemo(() => getCurrentWibMonthYear(), [])

  const {
    register,
    handleSubmit,
    setError,
    clearErrors,
    trigger,
    formState: { errors },
  } = useForm<CreatePeriodFormValues, unknown, CreatePeriodParsedValues>({
    resolver: zodResolver(createPeriodSchema),
    defaultValues: {
      period_month: defaults.month,
      period_year: defaults.year,
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  const onSubmit = async (values: CreatePeriodParsedValues) => {
    try {
      const created = await createMutation.mutateAsync({
        period_month: values.period_month,
        period_year: values.period_year,
      })
      onCreated?.(created)
      onClose()
    } catch (err) {
      setError('root', {
        message: getPayrollErrorMessage(err, i18n.t('payroll:createPeriod.submitFailed')),
      })
    }
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      onChange={() => {
        if (errors.root) clearErrors('root')
      }}
      className="space-y-4"
    >
      {errors.root?.message ? <InlineAlert>{errors.root.message}</InlineAlert> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="payroll-period-month">{t('createPeriod.month')}</Label>
          <Select
            id="payroll-period-month"
            aria-invalid={Boolean(errors.period_month)}
            disabled={createMutation.isPending}
            {...register('period_month')}
          >
            {getPayrollMonthOptions().map((option) => (
              <option key={option.value} value={option.value}>
                {option.value.toString().padStart(2, '0')} — {option.label}
              </option>
            ))}
          </Select>
          {errors.period_month ? (
            <p className="text-xs text-destructive-text">{errors.period_month.message}</p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="payroll-period-year">{t('createPeriod.year')}</Label>
          <Input
            id="payroll-period-year"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            aria-invalid={Boolean(errors.period_year)}
            disabled={createMutation.isPending}
            {...register('period_year')}
          />
          {errors.period_year ? (
            <p className="text-xs text-destructive-text">{errors.period_year.message}</p>
          ) : null}
        </div>
      </div>

      <DialogFooter className="pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={createMutation.isPending}
        >
          {t('createPeriod.cancel')}
        </Button>
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t('createPeriod.pending')}
            </>
          ) : (
            <>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              {t('createPeriod.submit')}
            </>
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}
