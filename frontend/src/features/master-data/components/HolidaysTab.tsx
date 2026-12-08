import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, CalendarDays, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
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
import { IconButton } from '@/components/ui/icon-button'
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
  masterZodMessage,
} from '@/features/master-data/components/masterFormUtils'
import {
  useCreateHolidayMutation,
  useDeleteHolidayMutation,
  useHolidaysQuery,
  useUpdateHolidayMutation,
} from '@/features/master-data/hooks/useMasterData'
import type { Holiday } from '@/features/master-data/types/master.types'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'

const DATE_YMD_PATTERN = /^\d{4}-\d{2}-\d{2}$/

const holidaySchema = z.object({
  holiday_date: z
    .string()
    .trim()
    .regex(DATE_YMD_PATTERN, masterZodMessage('validation.holidayDateFormat')),
  name: z
    .string()
    .trim()
    .min(1, masterZodMessage('validation.holidayNameRequired'))
    .max(150, masterZodMessage('validation.holidayNameMax', { max: 150 })),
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
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
  const isEditing = Boolean(holiday)
  const createMutation = useCreateHolidayMutation()
  const updateMutation = useUpdateHolidayMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    trigger,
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

  useRevalidateOnLanguageChange(errors, trigger)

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
        isEditing ? t('toast.holiday.updateFallback') : t('toast.holiday.createFallback'),
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? t('holidays.form.editTitle') : t('holidays.form.createTitle')}
          </DialogTitle>
          <DialogDescription>{t('holidays.form.description')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          {errors.root?.message ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errors.root.message}</span>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="holiday-date">
              {t('holidays.form.date')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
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
              <p id="holiday-date-error" role="alert" className="text-xs text-destructive-text">
                {errors.holiday_date.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="holiday-name">
              {t('holidays.form.name')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
            </Label>
            <Input
              id="holiday-name"
              placeholder={t('holidays.form.namePlaceholder')}
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'holiday-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="holiday-name-error" role="alert" className="text-xs text-destructive-text">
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
              <span className="text-sm font-medium text-foreground">
                {t('holidays.form.national')}
              </span>
              <span className="text-xs text-muted-foreground">{t('holidays.form.nationalHint')}</span>
            </span>
          </label>

          <DialogFooter className="pt-2">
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
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {tCommon('actions.saving')}
                </>
              ) : isEditing ? (
                t('shared.saveChanges')
              ) : (
                t('holidays.form.createTitle')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function HolidaysTab() {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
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
          <CardTitle as="h2" className="text-lg">{t('holidays.title')}</CardTitle>
          <CardDescription>{t('holidays.description')}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-36">
            <Select
              aria-label={t('holidays.yearFilterLabel')}
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
            >
              <option value="">{t('holidays.allYears')}</option>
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
            {t('holidays.new')}
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {holidaysQuery.isLoading ? (
          <MasterRowsSkeleton rows={4} columns={4} />
        ) : holidaysQuery.isError ? (
          <MasterErrorState
            title={t('holidays.loadErrorTitle')}
            message={getApiErrorMessage(holidaysQuery.error, t('holidays.loadErrorFallback'))}
            onRetry={() => {
              void holidaysQuery.refetch()
            }}
          />
        ) : holidays.length === 0 ? (
          <MasterEmptyState
            icon={<CalendarDays className="h-6 w-6" aria-hidden="true" />}
            title={
              selectedYear
                ? t('holidays.emptyYearTitle', { year: selectedYear })
                : t('holidays.emptyTitle')
            }
            description={t('holidays.emptyDescription')}
            actionLabel={t('holidays.new')}
            onAction={() => {
              setEditingHoliday(null)
              setFormOpen(true)
            }}
          />
        ) : (
          <Table aria-label={t('holidays.tableLabel')}>
            <TableHeader>
              <TableRow>
                <TableHead>{t('holidays.form.date')}</TableHead>
                <TableHead>{t('holidays.form.name')}</TableHead>
                <TableHead>{t('holidays.columns.category')}</TableHead>
                <TableHead className="text-right">{tCommon('labels.actions')}</TableHead>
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
                      {holiday.is_national
                        ? t('holidays.category.national')
                        : t('holidays.category.company')}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <IconButton
                        label={t('holidays.actions.edit')}
                        aria-label={t('shared.editNamed', { name: holiday.name })}
                        icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => {
                          setEditingHoliday(holiday)
                          setFormOpen(true)
                        }}
                      />
                      <IconButton
                        label={t('holidays.actions.delete')}
                        aria-label={t('shared.deleteNamed', { name: holiday.name })}
                        destructive
                        icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setDeletingHoliday(holiday)}
                      />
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
        title={t('holidays.delete.title')}
        description={t('holidays.delete.confirm', {
          name: deletingHoliday?.name ?? '',
          date: deletingHoliday?.holiday_date ?? '',
        })}
        isPending={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
      />
    </Card>
  )
}
