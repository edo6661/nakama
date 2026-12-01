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
import { applyMasterServerErrors } from '@/features/master-data/components/masterFormUtils'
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
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'

const departmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Department name is required')
    .max(100, 'Department name must be at most 100 characters'),
})

type DepartmentFormValues = z.infer<typeof departmentSchema>

const positionSchema = z.object({
  department_id: z.string().trim().min(1, 'Department is required'),
  name: z
    .string()
    .trim()
    .min(1, 'Position title is required')
    .max(100, 'Position title must be at most 100 characters'),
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
  const isEditing = Boolean(department)
  const createMutation = useCreateDepartmentMutation()
  const updateMutation = useUpdateDepartmentMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<DepartmentFormValues>({
    resolver: zodResolver(departmentSchema),
    mode: 'onBlur',
    defaultValues: { name: '' },
  })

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
        isEditing ? 'Unable to update department.' : 'Unable to create department.',
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? 'Edit Department' : 'Create Department'}
          </DialogTitle>
          <DialogDescription>
            Organize functional teams across your company structure.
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
            <Label htmlFor="dept-name">
              Department Name <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Input
              id="dept-name"
              placeholder="Engineering"
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'dept-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="dept-name-error" role="alert" className="text-xs text-destructive">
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
                'Create Department'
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
  const isEditing = Boolean(position)
  const createMutation = useCreatePositionMutation()
  const updateMutation = useUpdatePositionMutation()

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<PositionFormValues>({
    resolver: zodResolver(positionSchema),
    mode: 'onBlur',
    defaultValues: {
      department_id: '',
      name: '',
    },
  })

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
        isEditing ? 'Unable to update position.' : 'Unable to create position.',
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Briefcase className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? 'Edit Position' : 'Create Position'}
          </DialogTitle>
          <DialogDescription>
            Assign job titles under an existing department.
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
            <Label htmlFor="pos-department">
              Department <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Select
              id="pos-department"
              disabled={isPending || departments.length === 0}
              aria-invalid={Boolean(errors.department_id)}
              aria-describedby={errors.department_id ? 'pos-department-error' : undefined}
              {...register('department_id')}
            >
              <option value="">Select department...</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </Select>
            {errors.department_id?.message ? (
              <p id="pos-department-error" role="alert" className="text-xs text-destructive">
                {errors.department_id.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pos-name">
              Position Title <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Input
              id="pos-name"
              placeholder="Senior Backend Engineer"
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'pos-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="pos-name-error" role="alert" className="text-xs text-destructive">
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
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || departments.length === 0}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving...
                </>
              ) : isEditing ? (
                'Save Changes'
              ) : (
                'Create Position'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function OrgStructureTab() {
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
            <CardTitle className="text-lg">Departments</CardTitle>
            <CardDescription>Click a department to filter positions.</CardDescription>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setEditingDepartment(null)
              setDeptFormOpen(true)
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add
          </Button>
        </CardHeader>

        <CardContent>
          {departmentsQuery.isLoading ? (
            <MasterRowsSkeleton rows={4} columns={2} />
          ) : departmentsQuery.isError ? (
            <MasterErrorState
              title="Failed to Load Departments"
              message={getApiErrorMessage(
                departmentsQuery.error,
                'Unable to load departments.',
              )}
              onRetry={() => {
                void departmentsQuery.refetch()
              }}
            />
          ) : departments.length === 0 ? (
            <MasterEmptyState
              icon={<Building className="h-6 w-6" aria-hidden="true" />}
              title="No Departments Yet"
              description="Create your first department before adding job positions."
              actionLabel="Add Department"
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
                <span>All Departments</span>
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
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          aria-label={`Edit ${dept.name}`}
                          onClick={() => {
                            setEditingDepartment(dept)
                            setDeptFormOpen(true)
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                          aria-label={`Delete ${dept.name}`}
                          onClick={() => setDeletingDepartment(dept)}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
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
            <CardTitle className="text-lg">Positions</CardTitle>
            <CardDescription>
              Job roles scoped to your company&apos;s departments.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-44">
              <Select
                aria-label="Filter positions by department"
                value={selectedDeptFilter}
                onChange={(e) => setSelectedDeptFilter(e.target.value)}
              >
                <option value="">All Departments</option>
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
              New Position
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {positionsQuery.isLoading ? (
            <MasterRowsSkeleton rows={4} columns={3} />
          ) : positionsQuery.isError ? (
            <MasterErrorState
              title="Failed to Load Positions"
              message={getApiErrorMessage(positionsQuery.error, 'Unable to load positions.')}
              onRetry={() => {
                void positionsQuery.refetch()
              }}
            />
          ) : positions.length === 0 ? (
            <MasterEmptyState
              icon={<Briefcase className="h-6 w-6" aria-hidden="true" />}
              title={
                selectedDeptFilter
                  ? 'No Positions in Selected Department'
                  : 'No Positions Created Yet'
              }
              description={
                departments.length === 0
                  ? 'Create at least one department first, then add positions under it.'
                  : 'Create job positions linked to departments for employee assignments.'
              }
              actionLabel={departments.length > 0 ? 'New Position' : undefined}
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
            <Table aria-label="Company positions">
              <TableHeader>
                <TableRow>
                  <TableHead>Position Title</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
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
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Edit ${pos.name}`}
                          onClick={() => {
                            setEditingPosition(pos)
                            setPosFormOpen(true)
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden md:inline">Edit</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Delete ${pos.name}`}
                          onClick={() => setDeletingPosition(pos)}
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
        title="Delete Department"
        description={`Delete department "${deletingDepartment?.name ?? ''}"?`}
        warningText="Deleting a department will also remove its positions (CASCADE), or fail with 409 Conflict if active employees still reference it."
        isPending={deleteDepartmentMutation.isPending}
        onConfirm={handleConfirmDeleteDept}
      />

      <MasterDeleteDialog
        open={Boolean(deletingPosition)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeletingPosition(null)
        }}
        title="Delete Position"
        description={`Delete position "${deletingPosition?.name ?? ''}"?`}
        warningText="Deletion will be blocked if active employees currently hold this position."
        isPending={deletePositionMutation.isPending}
        onConfirm={handleConfirmDeletePos}
      />
    </div>
  )
}
