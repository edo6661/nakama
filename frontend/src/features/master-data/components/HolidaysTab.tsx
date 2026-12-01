import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, CalendarDays, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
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
import { Select } from '@/components/ui/select'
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
  useCreateHolidayMutation,
  useDeleteHolidayMutation,
  useHolidaysQuery,
  useUpdateHolidayMutation,
} from '@/features/master-data/hooks/useMasterData'
import type { Holiday } from '@/features/master-data/types/master.types'
import { getApiErrorMessage } from '@/lib/api'

const DATE_YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const holidaySchema = z.object({
  holiday_date: z
    .string()
    .trim()
    .regex(DATE_YMD_PATTERN, 'Holiday date must use YYYY-MM-DD format'),
  name: z
    .string()
    .trim()
    .min(1, 'Holiday name is required')
    .max(150, 'Holiday name must be at most 150 characters'),
  is_national: z.boolean(),
})

type HolidayFormValues = z.infer<typeof holidaySchema>

function HolidayFormDialog({
  holiday,
  open,
  onOpenChange,
}: {
  holiday: Holiday | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const isEditing = Boolean(holiday)
  const createMutation = useCreateHolidayMutation()
  const updateMutation = useUpdateHolidayMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<HolidayFormValues>({
    resolver: zodResolver(holidaySchema),
    mode: 'onBlur',
    defaultValues: {
      holiday_date: '',
      name: '',
      is_national: true,
    },
  })

  useEffect(() => {
    if (!open) return
    if (holiday) {
      reset({
        holiday_date: holiday.holiday_date,
        name: holiday.name,
        is_national: holiday.is_national,
      })
    } else {
      reset({
        holiday_date: new Date().toISOString().slice(0, 10),
        name: '',
        is_national: true,
      })
    }
  }, [open, holiday, reset])

  const isPending = isSubmitting || createMutation.isPending || updateMutation.isPending

  const onSubmit = async (values: HolidayFormValues) => {
    clearErrors('root')
    const payload = {
      holiday_date: values.holiday_date.trim(),
      name: values.name.trim(),
      is_national: values.is_national,
    }
    try {
      if (holiday) {
        await updateMutation.mutateAsync({ id: holiday.id, payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      onOpenChange(false)
    } catch (err) {
      applyMasterServerErrors(
        err,
        setError,
        ['holiday_date', 'name', 'is_national'],
        'holiday',
        isEditing ? 'Unable to update holiday.' : 'Unable to create holiday.',
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? 'Edit Holiday' : 'Add Holiday'}
          </DialogTitle>
          <DialogDescription>
            Holidays are excluded from effective working-day leave deductions and daily Auto-Alpha
            checks.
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
            <Label htmlFor="holiday-date">
              Date <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Input
              id="holiday-date"
              type="date"
              disabled={isPending}
              className="font-mono"
              aria-invalid={Boolean(errors.holiday_date)}
              aria-describedby={errors.holiday_date ? 'holiday-date-error' : undefined}
              {...register('holiday_date')}
            />
            {errors.holiday_date?.message ? (
              <p id="holiday-date-error" role="alert" className="text-xs text-destructive">
                {errors.holiday_date.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="holiday-name">
              Holiday Name <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Input
              id="holiday-name"
              placeholder="Independence Day"
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'holiday-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="holiday-name-error" role="alert" className="text-xs text-destructive">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-muted/30 p-3">
            <input
              type="checkbox"
              disabled={isPending}
              className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
              {...register('is_national')}
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">National Public Holiday</span>
              <span className="text-xs text-muted-foreground">
                Uncheck if this is a company-specific holiday or collective leave day.
              </span>
            </span>
          </label>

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
                'Add Holiday'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function HolidaysTab() {
  const [currentYear] = useState(() => new Date().getFullYear())
  const [selectedYear, setSelectedYear] = useState<string>('')
  const numericYear = selectedYear ? Number.parseInt(selectedYear, 10) : undefined

  const yearOptions = useMemo(
    () => [currentYear - 1, currentYear, currentYear + 1, currentYear + 2],
    [currentYear],
  )

  const holidaysQuery = useHolidaysQuery(numericYear)
  const deleteMutation = useDeleteHolidayMutation()

  const [formOpen, setFormOpen] = useState(false)
  const [editingHoliday, setEditingHoliday] = useState<Holiday | null>(null)
  const [deletingHoliday, setDeletingHoliday] = useState<Holiday | null>(null)

  const holidays = holidaysQuery.data ?? []

  const handleConfirmDelete = async () => {
    if (!deletingHoliday) return
    try {
      await deleteMutation.mutateAsync(deletingHoliday.id)
      setDeletingHoliday(null)
    } catch {
      // error toast handled by mutation
    }
  }

  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-lg">Company &amp; National Holidays</CardTitle>
          <CardDescription>
            Manage non-working dates referenced by leave calculation and daily attendance cron jobs.
          </CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-36">
            <Select
              aria-label="Filter holidays by year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
            >
              <option value="">All Years</option>
              {yearOptions.map((year) => (
                <option key={year} value={String(year)}>
                  {year}
                </option>
              ))}
            </Select>
          </div>
          <Button
            onClick={() => {
              setEditingHoliday(null)
              setFormOpen(true)
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Holiday
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {holidaysQuery.isLoading ? (
          <MasterRowsSkeleton rows={4} columns={4} />
        ) : holidaysQuery.isError ? (
          <MasterErrorState
            title="Failed to Load Holidays"
            message={getApiErrorMessage(holidaysQuery.error, 'Unable to load holidays.')}
            onRetry={() => {
              void holidaysQuery.refetch()
            }}
          />
        ) : holidays.length === 0 ? (
          <MasterEmptyState
            icon={<CalendarDays className="h-6 w-6" aria-hidden="true" />}
            title={selectedYear ? `No Holidays in ${selectedYear}` : 'No Holidays Registered'}
            description="Add national public holidays or company-wide off days to ensure accurate working-day calculations."
            actionLabel="New Holiday"
            onAction={() => {
              setEditingHoliday(null)
              setFormOpen(true)
            }}
          />
        ) : (
          <Table aria-label="Company holidays">
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Holiday Name</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {holidays.map((holiday) => (
                <TableRow key={holiday.id}>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="font-medium text-foreground">
                        {formatShortDate(holiday.holiday_date)}
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {holiday.holiday_date}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className="font-semibold text-foreground">{holiday.name}</TableCell>
                  <TableCell>
                    <Badge variant={holiday.is_national ? 'default' : 'secondary'}>
                      {holiday.is_national ? 'National' : 'Company'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Edit ${holiday.name}`}
                        onClick={() => {
                          setEditingHoliday(holiday)
                          setFormOpen(true)
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden md:inline">Edit</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Delete ${holiday.name}`}
                        onClick={() => setDeletingHoliday(holiday)}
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

      <HolidayFormDialog
        holiday={editingHoliday}
        open={formOpen}
        onOpenChange={(nextOpen) => {
          setFormOpen(nextOpen)
          if (!nextOpen) setEditingHoliday(null)
        }}
      />

      <MasterDeleteDialog
        open={Boolean(deletingHoliday)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeletingHoliday(null)
        }}
        title="Delete Holiday"
        description={`Remove "${deletingHoliday?.name ?? ''}" (${deletingHoliday?.holiday_date ?? ''})?`}
        isPending={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
      />
    </Card>
  )
}
