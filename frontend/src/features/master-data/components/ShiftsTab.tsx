import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, Clock, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  MasterDeleteDialog,
  MasterEmptyState,
  MasterErrorState,
  MasterRowsSkeleton,
} from '@/features/master-data/components/MasterStateViews'
import {
  applyMasterServerErrors,
  formatShortDate,
} from '@/features/master-data/components/masterFormUtils'
import {
  useCreateShiftMutation,
  useDeleteShiftMutation,
  useShiftsQuery,
  useUpdateShiftMutation,
} from '@/features/master-data/hooks/useMasterData'
import type { Shift } from '@/features/master-data/types/master.types'
import { getApiErrorMessage } from '@/lib/api'

const TIME_HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

const shiftSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Shift name is required')
    .max(50, 'Shift name must be at most 50 characters'),
  start_time: z
    .string()
    .trim()
    .regex(TIME_HHMM_PATTERN, 'Start time must use HH:MM 24-hour format'),
  end_time: z
    .string()
    .trim()
    .regex(TIME_HHMM_PATTERN, 'End time must use HH:MM 24-hour format'),
  late_tolerance_minutes: z
    .number({ message: 'Late tolerance must be a valid number' })
    .int('Late tolerance must be a whole number')
    .min(0, 'Late tolerance must be 0 or greater'),
})

type ShiftFormValues = z.infer<typeof shiftSchema>

function ShiftFormDialog({
  shift,
  open,
  onOpenChange,
}: {
  shift: Shift | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const isEditing = Boolean(shift)
  const createMutation = useCreateShiftMutation()
  const updateMutation = useUpdateShiftMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<ShiftFormValues>({
    resolver: zodResolver(shiftSchema),
    mode: 'onBlur',
    defaultValues: {
      name: '',
      start_time: '09:00',
      end_time: '18:00',
      late_tolerance_minutes: 15,
    },
  })

  useEffect(() => {
    if (!open) return
    if (shift) {
      reset({
        name: shift.name,
        start_time: shift.start_time.slice(0, 5),
        end_time: shift.end_time.slice(0, 5),
        late_tolerance_minutes: shift.late_tolerance_minutes,
      })
    } else {
      reset({
        name: '',
        start_time: '09:00',
        end_time: '18:00',
        late_tolerance_minutes: 15,
      })
    }
  }, [open, shift, reset])

  const isPending = isSubmitting || createMutation.isPending || updateMutation.isPending

  const onSubmit = async (values: ShiftFormValues) => {
    clearErrors('root')
    const payload = {
      name: values.name.trim(),
      start_time: values.start_time.trim(),
      end_time: values.end_time.trim(),
      late_tolerance_minutes: values.late_tolerance_minutes,
    }
    try {
      if (shift) {
        await updateMutation.mutateAsync({ id: shift.id, payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      onOpenChange(false)
    } catch (err) {
      applyMasterServerErrors(
        err,
        setError,
        ['name', 'start_time', 'end_time', 'late_tolerance_minutes'],
        'shift',
        isEditing ? 'Unable to update shift.' : 'Unable to create shift.',
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? 'Edit Work Shift' : 'Create Work Shift'}
          </DialogTitle>
          <DialogDescription>
            Set standard shift start/end times (HH:MM) and grace period before late penalties apply.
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

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="shift-name">
              Shift Name <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Input
              id="shift-name"
              placeholder="Regular Office (09:00 - 18:00)"
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'shift-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="shift-name-error" role="alert" className="text-xs text-destructive">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="shift-start">
                Start Time (HH:MM) <span aria-hidden="true" className="text-destructive">*</span>
              </Label>
              <Input
                id="shift-start"
                type="time"
                disabled={isPending}
                className="font-mono"
                aria-invalid={Boolean(errors.start_time)}
                aria-describedby={errors.start_time ? 'shift-start-error' : undefined}
                {...register('start_time')}
              />
              {errors.start_time?.message ? (
                <p id="shift-start-error" role="alert" className="text-xs text-destructive">
                  {errors.start_time.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="shift-end">
                End Time (HH:MM) <span aria-hidden="true" className="text-destructive">*</span>
              </Label>
              <Input
                id="shift-end"
                type="time"
                disabled={isPending}
                className="font-mono"
                aria-invalid={Boolean(errors.end_time)}
                aria-describedby={errors.end_time ? 'shift-end-error' : undefined}
                {...register('end_time')}
              />
              {errors.end_time?.message ? (
                <p id="shift-end-error" role="alert" className="text-xs text-destructive">
                  {errors.end_time.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="shift-tolerance">
              Late Tolerance (minutes) <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Input
              id="shift-tolerance"
              type="number"
              min={0}
              step={1}
              disabled={isPending}
              className="font-mono"
              aria-invalid={Boolean(errors.late_tolerance_minutes)}
              aria-describedby={
                errors.late_tolerance_minutes ? 'shift-tolerance-error' : undefined
              }
              {...register('late_tolerance_minutes', { valueAsNumber: true })}
            />
            <p className="text-xs text-muted-foreground">
              Clock-ins within this window after start time are not flagged as late.
            </p>
            {errors.late_tolerance_minutes?.message ? (
              <p id="shift-tolerance-error" role="alert" className="text-xs text-destructive">
                {errors.late_tolerance_minutes.message}
              </p>
            ) : null}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving...
                </>
              ) : isEditing ? (
                'Save Changes'
              ) : (
                'Create Shift'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ShiftsTab() {
  const shiftsQuery = useShiftsQuery()
  const deleteMutation = useDeleteShiftMutation()

  const [formOpen, setFormOpen] = useState(false)
  const [editingShift, setEditingShift] = useState<Shift | null>(null)
  const [deletingShift, setDeletingShift] = useState<Shift | null>(null)

  const shifts = shiftsQuery.data ?? []

  const handleConfirmDelete = async () => {
    if (!deletingShift) return
    try {
      await deleteMutation.mutateAsync(deletingShift.id)
      setDeletingShift(null)
    } catch {
      // error toast handled by mutation
    }
  }

  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-lg">Work Shifts</CardTitle>
          <CardDescription>
            Define working hours and late arrival grace windows for attendance evaluation.
          </CardDescription>
        </div>
        <Button
          onClick={() => {
            setEditingShift(null)
            setFormOpen(true)
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Shift
        </Button>
      </CardHeader>

      <CardContent>
        {shiftsQuery.isLoading ? (
          <MasterRowsSkeleton rows={4} columns={4} />
        ) : shiftsQuery.isError ? (
          <MasterErrorState
            title="Failed to Load Shifts"
            message={getApiErrorMessage(shiftsQuery.error, 'Unable to load work shifts.')}
            onRetry={() => {
              void shiftsQuery.refetch()
            }}
          />
        ) : shifts.length === 0 ? (
          <MasterEmptyState
            icon={<Clock className="h-6 w-6" aria-hidden="true" />}
            title="No Work Shifts Configured"
            description="Create shift templates (e.g., Morning Shift 09:00 - 18:00) for employee scheduling."
            actionLabel="New Shift"
            onAction={() => {
              setEditingShift(null)
              setFormOpen(true)
            }}
          />
        ) : (
          <Table aria-label="Work shifts">
            <TableHeader>
              <TableRow>
                <TableHead>Shift Name</TableHead>
                <TableHead>Working Hours</TableHead>
                <TableHead>Late Tolerance</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shifts.map((shift) => (
                <TableRow key={shift.id}>
                  <TableCell className="font-semibold text-foreground">{shift.name}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-mono">
                      {shift.start_time} - {shift.end_time}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="font-mono">
                      {shift.late_tolerance_minutes} min
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatShortDate(shift.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Edit ${shift.name}`}
                        onClick={() => {
                          setEditingShift(shift)
                          setFormOpen(true)
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden md:inline">Edit</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Delete ${shift.name}`}
                        onClick={() => setDeletingShift(shift)}
                        className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden md:inline">Delete</span>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <ShiftFormDialog
        shift={editingShift}
        open={formOpen}
        onOpenChange={(nextOpen) => {
          setFormOpen(nextOpen)
          if (!nextOpen) setEditingShift(null)
        }}
      />

      <MasterDeleteDialog
        open={Boolean(deletingShift)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeletingShift(null)
        }}
        title="Delete Shift"
        description={`Are you sure you want to delete shift "${deletingShift?.name ?? ''}"?`}
        warningText="Deletion will be blocked if employee schedules or attendance records still reference this shift."
        isPending={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
      />
    </Card>
  )
}
