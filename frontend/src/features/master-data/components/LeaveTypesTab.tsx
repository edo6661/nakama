import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircle, CalendarCheck, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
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
  useCreateLeaveTypeMutation,
  useDeleteLeaveTypeMutation,
  useLeaveTypesQuery,
  useUpdateLeaveTypeMutation,
} from '@/features/master-data/hooks/useMasterData'
import type { LeaveType } from '@/features/master-data/types/master.types'
import { getApiErrorMessage } from '@/lib/api'

const leaveTypeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Leave type name is required')
    .max(50, 'Leave type name must be at most 50 characters'),
  default_quota: z
    .number({ message: 'Default quota must be a valid number' })
    .int('Default quota must be a whole number')
    .min(0, 'Default quota must be 0 or greater'),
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
  const isEditing = Boolean(leaveType)
  const createMutation = useCreateLeaveTypeMutation()
  const updateMutation = useUpdateLeaveTypeMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<LeaveTypeFormValues>({
    resolver: zodResolver(leaveTypeSchema),
    mode: 'onBlur',
    defaultValues: {
      name: '',
      default_quota: 12,
    },
  })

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
        isEditing ? 'Unable to update leave type.' : 'Unable to create leave type.',
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? 'Edit Leave Type' : 'Create Leave Type'}
          </DialogTitle>
          <DialogDescription>
            Configure leave categories and default annual allowance per employee.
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
            <Label htmlFor="leave-type-name">
              Leave Type Name <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Input
              id="leave-type-name"
              placeholder="Annual Leave"
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'leave-type-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="leave-type-name-error" role="alert" className="text-xs text-destructive">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="leave-type-quota">
              Default Annual Quota (days){' '}
              <span aria-hidden="true" className="text-destructive">*</span>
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
              Set to 0 for unpaid or event-based leave types (e.g., Sick Leave or Bereavement).
            </p>
            {errors.default_quota?.message ? (
              <p id="leave-type-quota-error" role="alert" className="text-xs text-destructive">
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
                'Create Leave Type'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function LeaveTypesTab() {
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
          <CardTitle className="text-lg">Leave Types &amp; Annual Quotas</CardTitle>
          <CardDescription>
            Define available leave categories and default yearly day allocations.
          </CardDescription>
        </div>
        <Button
          onClick={() => {
            setEditingLeaveType(null)
            setFormOpen(true)
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Leave Type
        </Button>
      </CardHeader>

      <CardContent>
        {leaveTypesQuery.isLoading ? (
          <MasterRowsSkeleton rows={4} columns={4} />
        ) : leaveTypesQuery.isError ? (
          <MasterErrorState
            title="Failed to Load Leave Types"
            message={getApiErrorMessage(leaveTypesQuery.error, 'Unable to load leave types.')}
            onRetry={() => {
              void leaveTypesQuery.refetch()
            }}
          />
        ) : leaveTypes.length === 0 ? (
          <MasterEmptyState
            icon={<CalendarCheck className="h-6 w-6" aria-hidden="true" />}
            title="No Leave Types Yet"
            description="Create leave categories such as Annual Leave (12 days) or Sick Leave before allocating balances."
            actionLabel="New Leave Type"
            onAction={() => {
              setEditingLeaveType(null)
              setFormOpen(true)
            }}
          />
        ) : (
          <Table aria-label="Leave types">
            <TableHeader>
              <TableRow>
                <TableHead>Leave Type</TableHead>
                <TableHead>Default Annual Quota</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {leaveTypes.map((lt) => (
                <TableRow key={lt.id}>
                  <TableCell className="font-semibold text-foreground">{lt.name}</TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="font-mono">
                      {lt.default_quota} {lt.default_quota === 1 ? 'day' : 'days'} / year
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatShortDate(lt.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Edit ${lt.name}`}
                        onClick={() => {
                          setEditingLeaveType(lt)
                          setFormOpen(true)
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden md:inline">Edit</span>
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={`Delete ${lt.name}`}
                        onClick={() => setDeletingLeaveType(lt)}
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
        title="Delete Leave Type"
        description={`Delete leave type "${deletingLeaveType?.name ?? ''}"?`}
        warningText="Deletion will be blocked if employee leave balances or requests still reference this leave type."
        isPending={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
      />
    </Card>
  )
}
