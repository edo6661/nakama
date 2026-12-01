import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2, PencilLine } from 'lucide-react'
import { useEffect } from 'react'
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
import {
  datetimeLocalToRfc3339,
  formatWibDateTime,
  toDatetimeLocalValue,
} from '@/features/attendance/components/attendanceUtils'
import { useCreateCorrectionMutation } from '@/features/attendance/hooks/useAttendance'
import type { AttendanceRecord } from '@/features/attendance/types/attendance.types'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'

const correctionSchema = z
  .object({
    proposed_clock_in: z.string().trim().min(1, 'Proposed clock-in time is required'),
    proposed_clock_out: z.string().trim().min(1, 'Proposed clock-out time is required'),
    reason: z
      .string()
      .trim()
      .min(10, 'Reason must be at least 10 characters')
      .max(1000, 'Reason must be at most 1000 characters'),
  })
  .refine(
    (values) => {
      const clockIn = datetimeLocalToRfc3339(values.proposed_clock_in)
      const clockOut = datetimeLocalToRfc3339(values.proposed_clock_out)
      if (!clockIn || !clockOut) return false
      return new Date(clockOut).getTime() > new Date(clockIn).getTime()
    },
    {
      message: 'Proposed clock-out must be after proposed clock-in',
      path: ['proposed_clock_out'],
    },
  )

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
  const createMutation = useCreateCorrectionMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<CorrectionFormValues>({
    resolver: zodResolver(correctionSchema),
    mode: 'onBlur',
    defaultValues: {
      proposed_clock_in: '',
      proposed_clock_out: '',
      reason: '',
    },
  })

  useEffect(() => {
    if (!open || !record) return
    // alpha / incomplete rows may have null clocks — seed sensible wib defaults for the date
    reset({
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
        proposed_clock_in: datetimeLocalToRfc3339(values.proposed_clock_in),
        proposed_clock_out: datetimeLocalToRfc3339(values.proposed_clock_out),
        reason: values.reason.trim(),
      })
      onOpenChange(false)
    } catch (err) {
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
          }
        }
      }
    }
  })

  const busy = isSubmitting || createMutation.isPending

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!busy} className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PencilLine className="h-5 w-5 text-primary" aria-hidden="true" />
            Request Attendance Correction
          </DialogTitle>
          <DialogDescription>
            Propose corrected clock-in and clock-out times for{' '}
            <span className="font-medium text-foreground">
              {record?.attendance_date ?? 'this record'}
            </span>
            . Your direct manager or HC will review the request.
          </DialogDescription>
        </DialogHeader>

        {record ? (
          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Current times:{' '}
            <span className="font-medium text-foreground">
              {formatWibDateTime(record.clock_in)}
            </span>{' '}
            →{' '}
            <span className="font-medium text-foreground">
              {formatWibDateTime(record.clock_out)}
            </span>
          </div>
        ) : null}

        <form className="flex flex-col gap-4" onSubmit={onSubmit} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="proposed_clock_in">Proposed Clock-In (WIB)</Label>
              <Input
                id="proposed_clock_in"
                type="datetime-local"
                aria-invalid={Boolean(errors.proposed_clock_in)}
                disabled={busy}
                {...register('proposed_clock_in')}
              />
              {errors.proposed_clock_in ? (
                <p className="text-xs text-destructive">{errors.proposed_clock_in.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="proposed_clock_out">Proposed Clock-Out (WIB)</Label>
              <Input
                id="proposed_clock_out"
                type="datetime-local"
                aria-invalid={Boolean(errors.proposed_clock_out)}
                disabled={busy}
                {...register('proposed_clock_out')}
              />
              {errors.proposed_clock_out ? (
                <p className="text-xs text-destructive">{errors.proposed_clock_out.message}</p>
              ) : null}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="correction_reason">Reason</Label>
            <textarea
              id="correction_reason"
              rows={4}
              disabled={busy}
              aria-invalid={Boolean(errors.reason)}
              className="flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/30"
              placeholder="Explain why this attendance record needs correction..."
              {...register('reason')}
            />
            {errors.reason ? (
              <p className="text-xs text-destructive">{errors.reason.message}</p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !record}>
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Submitting...
                </>
              ) : (
                'Submit Correction'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
