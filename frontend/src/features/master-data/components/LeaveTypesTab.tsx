import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, CalendarCheck, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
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
  useCreateLeaveTypeMutation,
  useDeleteLeaveTypeMutation,
  useLeaveTypesQuery,
  useUpdateLeaveTypeMutation,
} from '@/features/master-data/hooks/useMasterData'
import type { LeaveType } from '@/features/master-data/types/master.types'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'

const leaveTypeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, masterZodMessage('validation.leaveTypeNameRequired'))
    .max(50, masterZodMessage('validation.leaveTypeNameMax', { max: 50 })),
  default_quota: z
    .number(masterZodMessage('validation.quotaInvalid'))
    .int(masterZodMessage('validation.quotaWhole'))
    .min(0, masterZodMessage('validation.quotaMin')),
})

type LeaveTypeFormValues = z.infer<typeof leaveTypeSchema>

function LeaveTypeFormDialog({
  leaveType,
  open,
  onOpenChange,
}: {
  leaveType: LeaveType | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
  const isEditing = Boolean(leaveType)
  const createMutation = useCreateLeaveTypeMutation()
  const updateMutation = useUpdateLeaveTypeMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<LeaveTypeFormValues>({
    resolver: zodResolver(leaveTypeSchema),
    mode: 'onBlur',
    defaultValues: {
      name: '',
      default_quota: 12,
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  useEffect(() => {
    if (!open) return
    if (leaveType) {
      reset({
        name: leaveType.name,
        default_quota: leaveType.default_quota,
      })
    } else {
      reset({
        name: '',
        default_quota: 12,
      })
    }
  }, [open, leaveType, reset])

  const isPending = isSubmitting || createMutation.isPending || updateMutation.isPending

  const onSubmit = async (values: LeaveTypeFormValues) => {
    clearErrors('root')
    const payload = {
      name: values.name.trim(),
      default_quota: values.default_quota,
    }
    try {
      if (leaveType) {
        await updateMutation.mutateAsync({ id: leaveType.id, payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      onOpenChange(false)
    } catch (err) {
      applyMasterServerErrors(
        err,
        setError,
        ['name', 'default_quota'],
        'leave type',
        isEditing ? t('toast.leaveType.updateFallback') : t('toast.leaveType.createFallback'),
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? t('leaveTypes.form.editTitle') : t('leaveTypes.form.createTitle')}
          </DialogTitle>
          <DialogDescription>{t('leaveTypes.form.description')}</DialogDescription>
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
            <Label htmlFor="leave-type-name">
              {t('leaveTypes.form.name')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
            </Label>
            <Input
              id="leave-type-name"
              placeholder={t('leaveTypes.form.namePlaceholder')}
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'leave-type-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="leave-type-name-error" role="alert" className="text-xs text-destructive-text">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="leave-type-quota">
              {t('leaveTypes.form.quota')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
            </Label>
            <Input
              id="leave-type-quota"
              type="number"
              min={0}
              step={1}
              disabled={isPending}
              className="font-mono"
              aria-invalid={Boolean(errors.default_quota)}
              aria-describedby={errors.default_quota ? 'leave-type-quota-error' : undefined}
              {...register('default_quota', { valueAsNumber: true })}
            />
            <p className="text-xs text-muted-foreground">
              {t('leaveTypes.form.quotaHint')}
            </p>
            {errors.default_quota?.message ? (
              <p id="leave-type-quota-error" role="alert" className="text-xs text-destructive-text">
                {errors.default_quota.message}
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
                t('leaveTypes.form.createTitle')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function LeaveTypesTab() {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
  const leaveTypesQuery = useLeaveTypesQuery()
  const deleteMutation = useDeleteLeaveTypeMutation()

  const [formOpen, setFormOpen] = useState(false)
  const [editingLeaveType, setEditingLeaveType] = useState<LeaveType | null>(null)
  const [deletingLeaveType, setDeletingLeaveType] = useState<LeaveType | null>(null)

  const leaveTypes = leaveTypesQuery.data ?? []

  const handleConfirmDelete = async () => {
    if (!deletingLeaveType) return
    try {
      await deleteMutation.mutateAsync(deletingLeaveType.id)
      setDeletingLeaveType(null)
    } catch {
      // error toast handled by mutation
    }
  }

  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle as="h2" className="text-lg">{t('leaveTypes.title')}</CardTitle>
          <CardDescription>{t('leaveTypes.description')}</CardDescription>
        </div>
        <Button
          onClick={() => {
            setEditingLeaveType(null)
            setFormOpen(true)
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('leaveTypes.new')}
        </Button>
      </CardHeader>

      <CardContent>
        {leaveTypesQuery.isLoading ? (
          <MasterRowsSkeleton rows={4} columns={4} />
        ) : leaveTypesQuery.isError ? (
          <MasterErrorState
            title={t('leaveTypes.loadErrorTitle')}
            message={getApiErrorMessage(leaveTypesQuery.error, t('leaveTypes.loadErrorFallback'))}
            onRetry={() => {
              void leaveTypesQuery.refetch()
            }}
          />
        ) : leaveTypes.length === 0 ? (
          <MasterEmptyState
            icon={<CalendarCheck className="h-6 w-6" aria-hidden="true" />}
            title={t('leaveTypes.emptyTitle')}
            description={t('leaveTypes.emptyDescription')}
            actionLabel={t('leaveTypes.new')}
            onAction={() => {
              setEditingLeaveType(null)
              setFormOpen(true)
            }}
          />
        ) : (
          <Table aria-label={t('leaveTypes.tableLabel')}>
            <TableHeader>
              <TableRow>
                <TableHead>{t('leaveTypes.columns.name')}</TableHead>
                <TableHead>{t('leaveTypes.columns.quota')}</TableHead>
                <TableHead>{t('shared.columns.created')}</TableHead>
                <TableHead className="text-right">{tCommon('labels.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leaveTypes.map((lt) => (
                <TableRow key={lt.id}>
                  <TableCell className="font-semibold text-foreground">{lt.name}</TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="font-mono">
                      {t('leaveTypes.quotaValue', { count: lt.default_quota })}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatShortDate(lt.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <IconButton
                        label={t('leaveTypes.actions.edit')}
                        aria-label={t('shared.editNamed', { name: lt.name })}
                        icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => {
                          setEditingLeaveType(lt)
                          setFormOpen(true)
                        }}
                      />
                      <IconButton
                        label={t('leaveTypes.actions.delete')}
                        aria-label={t('shared.deleteNamed', { name: lt.name })}
                        destructive
                        icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setDeletingLeaveType(lt)}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <LeaveTypeFormDialog
        leaveType={editingLeaveType}
        open={formOpen}
        onOpenChange={(nextOpen) => {
          setFormOpen(nextOpen)
          if (!nextOpen) setEditingLeaveType(null)
        }}
      />

      <MasterDeleteDialog
        open={Boolean(deletingLeaveType)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeletingLeaveType(null)
        }}
        title={t('leaveTypes.delete.title')}
        description={t('leaveTypes.delete.confirm', { name: deletingLeaveType?.name ?? '' })}
        warningText={t('leaveTypes.delete.warning')}
        isPending={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
      />
    </Card>
  )
}
