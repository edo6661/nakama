import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, CalendarPlus, Loader2 } from 'lucide-react'
import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import {
  getCurrentWibMonthYear,
  PAYROLL_MONTH_OPTIONS,
} from '@/features/payroll/components/payrollUtils'
import {
  getPayrollErrorMessage,
  useCreatePeriodMutation,
} from '@/features/payroll/hooks/usePayroll'
import type { PayrollPeriod } from '@/features/payroll/types/payroll.types'

const createPeriodSchema = z.object({
  period_month: z.coerce
    .number()
    .int('Month must be a whole number')
    .min(1, 'Month must be between 1 and 12')
    .max(12, 'Month must be between 1 and 12'),
  period_year: z.coerce
    .number()
    .int('Year must be a whole number')
    .min(2000, 'Year must be 2000 or later')
    .max(2100, 'Year must be 2100 or earlier'),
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Create Payroll Period</DialogTitle>
          <DialogDescription>
            Initialize a new monthly payroll period in Draft status before running salary, BPJS,
            and PPh 21 TER calculations.
          </DialogDescription>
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
  const createMutation = useCreatePeriodMutation()
  const defaults = useMemo(() => getCurrentWibMonthYear(), [])

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CreatePeriodFormValues, unknown, CreatePeriodParsedValues>({
    resolver: zodResolver(createPeriodSchema),
    defaultValues: {
      period_month: defaults.month,
      period_year: defaults.year,
    },
  })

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
        message: getPayrollErrorMessage(err, 'Unable to create payroll period.'),
      })
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      {errors.root?.message ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errors.root.message}</span>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="payroll-period-month">Period Month</Label>
          <Select
            id="payroll-period-month"
            aria-invalid={Boolean(errors.period_month)}
            disabled={createMutation.isPending}
            {...register('period_month')}
          >
            {PAYROLL_MONTH_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.value.toString().padStart(2, '0')} — {option.label}
              </option>
            ))}
          </Select>
          {errors.period_month ? (
            <p className="text-xs text-destructive">{errors.period_month.message}</p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="payroll-period-year">Period Year</Label>
          <Input
            id="payroll-period-year"
            type="number"
            min={2000}
            max={2100}
            step={1}
            aria-invalid={Boolean(errors.period_year)}
            disabled={createMutation.isPending}
            {...register('period_year')}
          />
          {errors.period_year ? (
            <p className="text-xs text-destructive">{errors.period_year.message}</p>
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
          Cancel
        </Button>
        <Button type="submit" disabled={createMutation.isPending}>
          {createMutation.isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Creating...
            </>
          ) : (
            <>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Create Draft
            </>
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}
