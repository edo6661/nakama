import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  Briefcase,
  Building,
  Loader2,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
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
  masterZodMessage,
} from '@/features/master-data/components/masterFormUtils'
import {
  useCreateDepartmentMutation,
  useCreatePositionMutation,
  useDeleteDepartmentMutation,
  useDeletePositionMutation,
  useDepartmentsQuery,
  usePositionsQuery,
  useUpdateDepartmentMutation,
  useUpdatePositionMutation,
} from '@/features/master-data/hooks/useMasterData'
import type { Department, Position } from '@/features/master-data/types/master.types'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'

const departmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, masterZodMessage('validation.departmentNameRequired'))
    .max(100, masterZodMessage('validation.departmentNameMax', { max: 100 })),
})

type DepartmentFormValues = z.infer<typeof departmentSchema>

const positionSchema = z.object({
  department_id: z.string().trim().min(1, masterZodMessage('validation.departmentRequired')),
  name: z
    .string()
    .trim()
    .min(1, masterZodMessage('validation.positionNameRequired'))
    .max(100, masterZodMessage('validation.positionNameMax', { max: 100 })),
})

type PositionFormValues = z.infer<typeof positionSchema>

function DepartmentFormDialog({
  department,
  open,
  onOpenChange,
}: {
  department: Department | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
  const isEditing = Boolean(department)
  const createMutation = useCreateDepartmentMutation()
  const updateMutation = useUpdateDepartmentMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<DepartmentFormValues>({
    resolver: zodResolver(departmentSchema),
    mode: 'onBlur',
    defaultValues: { name: '' },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  useEffect(() => {
    if (!open) return
    reset({ name: department?.name ?? '' })
  }, [open, department, reset])

  const isPending = isSubmitting || createMutation.isPending || updateMutation.isPending

  const onSubmit = async (values: DepartmentFormValues) => {
    clearErrors('root')
    const payload = { name: values.name.trim() }
    try {
      if (department) {
        await updateMutation.mutateAsync({ id: department.id, payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      onOpenChange(false)
    } catch (err) {
      applyMasterServerErrors(
        err,
        setError,
        ['name'],
        'department',
        isEditing ? t('toast.department.updateFallback') : t('toast.department.createFallback'),
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? t('org.department.form.editTitle') : t('org.department.form.createTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('org.department.form.description')}
          </DialogDescription>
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
            <Label htmlFor="dept-name">
              {t('org.department.form.name')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
            </Label>
            <Input
              id="dept-name"
              placeholder={t('org.department.form.namePlaceholder')}
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'dept-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="dept-name-error" role="alert" className="text-xs text-destructive-text">
                {errors.name.message}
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
                t('org.department.form.createTitle')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PositionFormDialog({
  position,
  departments,
  defaultDepartmentId,
  open,
  onOpenChange,
}: {
  position: Position | null
  departments: Department[]
  defaultDepartmentId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
  const isEditing = Boolean(position)
  const createMutation = useCreatePositionMutation()
  const updateMutation = useUpdatePositionMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<PositionFormValues>({
    resolver: zodResolver(positionSchema),
    mode: 'onBlur',
    defaultValues: {
      department_id: '',
      name: '',
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  useEffect(() => {
    if (!open) return
    const fallbackDept = defaultDepartmentId || departments[0]?.id || ''
    reset({
      department_id: position?.department_id ?? fallbackDept,
      name: position?.name ?? '',
    })
  }, [open, position, defaultDepartmentId, departments, reset])

  const isPending = isSubmitting || createMutation.isPending || updateMutation.isPending

  const onSubmit = async (values: PositionFormValues) => {
    clearErrors('root')
    const payload = {
      department_id: values.department_id,
      name: values.name.trim(),
    }
    try {
      if (position) {
        await updateMutation.mutateAsync({ id: position.id, payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      onOpenChange(false)
    } catch (err) {
      applyMasterServerErrors(
        err,
        setError,
        ['department_id', 'name'],
        'position',
        isEditing ? t('toast.position.updateFallback') : t('toast.position.createFallback'),
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? t('org.position.form.editTitle') : t('org.position.form.createTitle')}
          </DialogTitle>
          <DialogDescription>
            {t('org.position.form.description')}
          </DialogDescription>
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
            <Label htmlFor="pos-department">
              {t('org.position.form.department')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
            </Label>
            <Select
              id="pos-department"
              disabled={isPending || departments.length === 0}
              aria-invalid={Boolean(errors.department_id)}
              aria-describedby={errors.department_id ? 'pos-department-error' : undefined}
              {...register('department_id')}
            >
              <option value="">{t('org.position.form.selectDepartment')}</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </Select>
            {errors.department_id?.message ? (
              <p id="pos-department-error" role="alert" className="text-xs text-destructive-text">
                {errors.department_id.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pos-name">
              {t('org.position.form.name')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
            </Label>
            <Input
              id="pos-name"
              placeholder={t('org.position.form.namePlaceholder')}
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'pos-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="pos-name-error" role="alert" className="text-xs text-destructive-text">
                {errors.name.message}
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
            <Button type="submit" disabled={isPending || departments.length === 0}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {tCommon('actions.saving')}
                </>
              ) : isEditing ? (
                t('shared.saveChanges')
              ) : (
                t('org.position.form.createTitle')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function OrgStructureTab() {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('')

  const departmentsQuery = useDepartmentsQuery()
  const positionsQuery = usePositionsQuery(selectedDeptFilter || undefined)

  const deleteDepartmentMutation = useDeleteDepartmentMutation()
  const deletePositionMutation = useDeletePositionMutation()

  const [deptFormOpen, setDeptFormOpen] = useState(false)
  const [editingDepartment, setEditingDepartment] = useState<Department | null>(null)
  const [deletingDepartment, setDeletingDepartment] = useState<Department | null>(null)

  const [posFormOpen, setPosFormOpen] = useState(false)
  const [editingPosition, setEditingPosition] = useState<Position | null>(null)
  const [deletingPosition, setDeletingPosition] = useState<Position | null>(null)

  const departments = departmentsQuery.data ?? []
  const positions = positionsQuery.data ?? []

  const handleConfirmDeleteDept = async () => {
    if (!deletingDepartment) return
    try {
      await deleteDepartmentMutation.mutateAsync(deletingDepartment.id)
      if (selectedDeptFilter === deletingDepartment.id) {
        setSelectedDeptFilter('')
      }
      setDeletingDepartment(null)
    } catch {
      // error toast handled by mutation
    }
  }

  const handleConfirmDeletePos = async () => {
    if (!deletingPosition) return
    try {
      await deletePositionMutation.mutateAsync(deletingPosition.id)
      setDeletingPosition(null)
    } catch {
      // error toast handled by mutation
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Departments Panel */}
      <Card className="lg:col-span-5">
        <CardHeader className="gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle as="h2" className="text-lg">{t('org.department.title')}</CardTitle>
            <CardDescription>{t('org.department.description')}</CardDescription>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setEditingDepartment(null)
              setDeptFormOpen(true)
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tCommon('actions.add')}
          </Button>
        </CardHeader>

        <CardContent>
          {departmentsQuery.isLoading ? (
            <MasterRowsSkeleton rows={4} columns={2} />
          ) : departmentsQuery.isError ? (
            <MasterErrorState
              title={t('org.department.loadErrorTitle')}
              message={getApiErrorMessage(
                departmentsQuery.error,
                t('org.department.loadErrorFallback'),
              )}
              onRetry={() => {
                void departmentsQuery.refetch()
              }}
            />
          ) : departments.length === 0 ? (
            <MasterEmptyState
              icon={<Building className="h-6 w-6" aria-hidden="true" />}
              title={t('org.department.emptyTitle')}
              description={t('org.department.emptyDescription')}
              actionLabel={t('org.department.add')}
              onAction={() => {
                setEditingDepartment(null)
                setDeptFormOpen(true)
              }}
            />
          ) : (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setSelectedDeptFilter('')}
                className={cn(
                  'flex items-center justify-between rounded-md border px-3 py-2 text-left text-sm transition-colors cursor-pointer',
                  selectedDeptFilter === ''
                    ? 'border-primary/40 bg-accent font-medium text-accent-foreground'
                    : 'border-border bg-card text-foreground hover:bg-muted/50',
                )}
              >
                <span>{t('org.allDepartments')}</span>
                <Badge variant="outline">{departments.length}</Badge>
              </button>

              <div className="flex flex-col gap-1.5">
                {departments.map((dept) => {
                  const isSelected = selectedDeptFilter === dept.id
                  return (
                    <div
                      key={dept.id}
                      className={cn(
                        'flex items-center justify-between gap-2 rounded-md border px-3 py-2 transition-colors',
                        isSelected
                          ? 'border-primary/40 bg-accent text-accent-foreground'
                          : 'border-border bg-card text-foreground hover:bg-muted/40',
                      )}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedDeptFilter((prev) => (prev === dept.id ? '' : dept.id))
                        }
                        className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-medium cursor-pointer"
                      >
                        <Building
                          className={cn(
                            'h-4 w-4 shrink-0',
                            isSelected ? 'text-primary' : 'text-muted-foreground',
                          )}
                          aria-hidden="true"
                        />
                        <span className="truncate">{dept.name}</span>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <IconButton
                          label={t('org.department.actions.edit')}
                          aria-label={t('shared.editNamed', { name: dept.name })}
                          icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => {
                            setEditingDepartment(dept)
                            setDeptFormOpen(true)
                          }}
                        />
                        <IconButton
                          label={t('org.department.actions.delete')}
                          aria-label={t('shared.deleteNamed', { name: dept.name })}
                          destructive
                          icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => setDeletingDepartment(dept)}
                        />
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Positions Panel */}
      <Card className="lg:col-span-7">
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle as="h2" className="text-lg">{t('org.position.title')}</CardTitle>
            <CardDescription>
              {t('org.position.description')}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <Select
                aria-label={t('org.position.filterLabel')}
                value={selectedDeptFilter}
                onChange={(e) => setSelectedDeptFilter(e.target.value)}
              >
                <option value="">{t('org.allDepartments')}</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </Select>
            </div>
            <Button
              size="sm"
              disabled={departments.length === 0}
              onClick={() => {
                setEditingPosition(null)
                setPosFormOpen(true)
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('org.position.new')}
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {positionsQuery.isLoading ? (
            <MasterRowsSkeleton rows={4} columns={3} />
          ) : positionsQuery.isError ? (
            <MasterErrorState
              title={t('org.position.loadErrorTitle')}
              message={getApiErrorMessage(positionsQuery.error, t('org.position.loadErrorFallback'))}
              onRetry={() => {
                void positionsQuery.refetch()
              }}
            />
          ) : positions.length === 0 ? (
            <MasterEmptyState
              icon={<Briefcase className="h-6 w-6" aria-hidden="true" />}
              title={
                selectedDeptFilter
                  ? t('org.position.emptyFilteredTitle')
                  : t('org.position.emptyTitle')
              }
              description={
                departments.length === 0
                  ? t('org.position.emptyNoDepartments')
                  : t('org.position.emptyDescription')
              }
              actionLabel={departments.length > 0 ? t('org.position.new') : undefined}
              onAction={
                departments.length > 0
                  ? () => {
                      setEditingPosition(null)
                      setPosFormOpen(true)
                    }
                  : undefined
              }
            />
          ) : (
            <Table aria-label={t('org.position.tableLabel')}>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('org.position.form.name')}</TableHead>
                  <TableHead>{t('org.position.form.department')}</TableHead>
                  <TableHead className="text-right">{tCommon('labels.actions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {positions.map((pos) => (
                  <TableRow key={pos.id}>
                    <TableCell className="font-semibold text-foreground">{pos.name}</TableCell>
                    <TableCell>
                      <Badge variant="secondary">{pos.department_name}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <IconButton
                          label={t('org.position.actions.edit')}
                          aria-label={t('shared.editNamed', { name: pos.name })}
                          icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => {
                            setEditingPosition(pos)
                            setPosFormOpen(true)
                          }}
                        />
                        <IconButton
                          label={t('org.position.actions.delete')}
                          aria-label={t('shared.deleteNamed', { name: pos.name })}
                          destructive
                          icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => setDeletingPosition(pos)}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <DepartmentFormDialog
        department={editingDepartment}
        open={deptFormOpen}
        onOpenChange={(nextOpen) => {
          setDeptFormOpen(nextOpen)
          if (!nextOpen) setEditingDepartment(null)
        }}
      />

      <PositionFormDialog
        position={editingPosition}
        departments={departments}
        defaultDepartmentId={selectedDeptFilter}
        open={posFormOpen}
        onOpenChange={(nextOpen) => {
          setPosFormOpen(nextOpen)
          if (!nextOpen) setEditingPosition(null)
        }}
      />

      <MasterDeleteDialog
        open={Boolean(deletingDepartment)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeletingDepartment(null)
        }}
        title={t('org.department.delete.title')}
        description={t('org.department.delete.confirm', { name: deletingDepartment?.name ?? '' })}
        warningText={t('org.department.delete.warning')}
        isPending={deleteDepartmentMutation.isPending}
        onConfirm={handleConfirmDeleteDept}
      />

      <MasterDeleteDialog
        open={Boolean(deletingPosition)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeletingPosition(null)
        }}
        title={t('org.position.delete.title')}
        description={t('org.position.delete.confirm', { name: deletingPosition?.name ?? '' })}
        warningText={t('org.position.delete.warning')}
        isPending={deletePositionMutation.isPending}
        onConfirm={handleConfirmDeletePos}
      />
    </div>
  )
}
