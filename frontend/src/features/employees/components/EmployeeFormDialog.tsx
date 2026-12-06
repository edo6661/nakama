import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Loader2, UserCog, UserPlus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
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
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { applyEmployeeServerErrors } from '@/features/employees/components/employeeUtils'
import {
  useCreateEmployeeMutation,
  useEmployeesQuery,
  useUpdateEmployeeMutation,
} from '@/features/employees/hooks/useEmployees'
import {
  EMPLOYEE_STATUSES,
  EMPLOYMENT_STATUSES,
  type EmployeeDetail,
} from '@/features/employees/types/employee.types'
import {
  useBranchesQuery,
  useDepartmentsQuery,
  usePositionsQuery,
  useShiftsQuery,
} from '@/features/master-data/hooks/useMasterData'
import { cn } from '@/lib/utils'

const employeeFormSchema = z
  .object({
    account_mode: z.enum(['new', 'existing', 'edit']),
    email: z.string().trim().toLowerCase().max(150, 'Email must be at most 150 characters'),
    password: z.string(),
    nik: z
      .string()
      .trim()
      .min(1, 'NIK is required')
      .max(50, 'NIK must be at most 50 characters'),
    full_name: z
      .string()
      .trim()
      .min(1, 'Full name is required')
      .max(150, 'Full name must be at most 150 characters'),
    phone: z.string().trim().max(30, 'Phone must be at most 30 characters'),
    gender: z.enum(['', 'MALE', 'FEMALE']),
    join_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
    employment_status: z.enum(['PERMANENT', 'CONTRACT', 'PROBATION', 'INTERN']),
    status: z.enum(['ACTIVE', 'INACTIVE', 'RESIGNED', 'TERMINATED']),
    branch_id: z.string().min(1, 'Branch is required'),
    department_id: z.string().min(1, 'Department is required'),
    position_id: z.string().min(1, 'Position is required'),
    shift_id: z.string().min(1, 'Shift is required'),
    reports_to_id: z.string(),
  })
  .superRefine((values, ctx) => {
    if (values.account_mode === 'edit') {
      return
    }
    const emailCheck = z.string().email('Enter a valid email address').safeParse(values.email)
    if (!values.email) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Work email is required',
      })
    } else if (!emailCheck.success) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Enter a valid email address',
      })
    }

    if (values.account_mode === 'new') {
      if (values.password.length < 8) {
        ctx.addIssue({
          code: 'custom',
          path: ['password'],
          message: 'Password must be at least 8 characters',
        })
      } else if (values.password.length > 72) {
        ctx.addIssue({
          code: 'custom',
          path: ['password'],
          message: 'Password must be at most 72 characters',
        })
      }
    }
  })

type EmployeeFormValues = z.infer<typeof employeeFormSchema>

export interface EmployeeFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  employee?: EmployeeDetail | null
  onCreated?: (employee: EmployeeDetail) => void
}

function getTodayDateString(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function EmployeeFormDialog({
  open,
  onOpenChange,
  employee = null,
  onCreated,
}: EmployeeFormDialogProps) {
  const isEdit = Boolean(employee)
  const [showPassword, setShowPassword] = useState(false)

  const createMutation = useCreateEmployeeMutation()
  const updateMutation = useUpdateEmployeeMutation(employee?.id ?? '')

  const branchesQuery = useBranchesQuery()
  const departmentsQuery = useDepartmentsQuery()
  const positionsQuery = usePositionsQuery()
  const shiftsQuery = useShiftsQuery()
  const managersQuery = useEmployeesQuery({ limit: 100 }, open)

  const {
    register,
    handleSubmit,
    reset,
    watch,
    getValues,
    setValue,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<EmployeeFormValues>({
    resolver: zodResolver(employeeFormSchema),
    mode: 'onBlur',
    defaultValues: {
      account_mode: isEdit ? 'edit' : 'new',
      email: '',
      password: '',
      nik: '',
      full_name: '',
      phone: '',
      gender: '',
      join_date: getTodayDateString(),
      employment_status: 'PERMANENT',
      status: 'ACTIVE',
      branch_id: '',
      department_id: '',
      position_id: '',
      shift_id: '',
      reports_to_id: '',
    },
  })

  // reset only on dialog open or target employee switch so query refetches never clear edits
  useEffect(() => {
    if (!open) {
      return
    }
    setShowPassword(false)
    if (employee) {
      reset({
        account_mode: 'edit',
        email: employee.email,
        password: '',
        nik: employee.nik,
        full_name: employee.full_name,
        phone: employee.phone ?? '',
        gender: employee.gender ?? '',
        join_date: employee.join_date,
        employment_status: employee.employment_status,
        status: employee.status,
        branch_id: employee.branch_id,
        department_id: employee.department_id,
        position_id: employee.position_id,
        shift_id: employee.shift_id,
        reports_to_id: employee.reports_to_id ?? '',
      })
    } else {
      reset({
        account_mode: 'new',
        email: '',
        password: '',
        nik: '',
        full_name: '',
        phone: '',
        gender: '',
        join_date: getTodayDateString(),
        employment_status: 'PERMANENT',
        status: 'ACTIVE',
        branch_id: branchesQuery.data?.[0]?.id ?? '',
        department_id: departmentsQuery.data?.[0]?.id ?? '',
        position_id: '',
        shift_id: shiftsQuery.data?.[0]?.id ?? '',
        reports_to_id: '',
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, employee?.id, reset])

  // prefill default master selections once loaded if still blank
  useEffect(() => {
    if (!open || isEdit) return
    if (!getValues('branch_id') && branchesQuery.data?.[0]?.id) {
      setValue('branch_id', branchesQuery.data[0].id)
    }
    if (!getValues('department_id') && departmentsQuery.data?.[0]?.id) {
      setValue('department_id', departmentsQuery.data[0].id)
    }
    if (!getValues('shift_id') && shiftsQuery.data?.[0]?.id) {
      setValue('shift_id', shiftsQuery.data[0].id)
    }
  }, [open, isEdit, branchesQuery.data, departmentsQuery.data, shiftsQuery.data, getValues, setValue])

  const accountMode = watch('account_mode')
  const selectedDeptId = watch('department_id')
  const selectedPosId = watch('position_id')

  const filteredPositions = useMemo(() => {
    const allPositions = positionsQuery.data ?? []
    if (!selectedDeptId) {
      return allPositions
    }
    return allPositions.filter((pos) => pos.department_id === selectedDeptId)
  }, [positionsQuery.data, selectedDeptId])

  useEffect(() => {
    if (!open || !selectedDeptId) {
      return
    }
    const stillValid = filteredPositions.some((pos) => pos.id === selectedPosId)
    if (!stillValid) {
      setValue('position_id', filteredPositions[0]?.id ?? '')
    }
  }, [open, selectedDeptId, selectedPosId, filteredPositions, setValue])

  const managerOptions = useMemo(() => {
    const list = managersQuery.data?.items ?? []
    return list.filter((item) => item.id !== employee?.id && item.status === 'ACTIVE')
  }, [managersQuery.data?.items, employee?.id])

  const isPending = isSubmitting || createMutation.isPending || updateMutation.isPending

  const onSubmit = async (values: EmployeeFormValues) => {
    clearErrors('root')
    try {
      const commonPayload = {
        nik: values.nik.trim(),
        full_name: values.full_name.trim(),
        phone: values.phone.trim() ? values.phone.trim() : null,
        gender: values.gender ? values.gender : null,
        join_date: values.join_date,
        employment_status: values.employment_status,
        status: values.status,
        branch_id: values.branch_id,
        department_id: values.department_id,
        position_id: values.position_id,
        shift_id: values.shift_id,
        reports_to_id: values.reports_to_id.trim() ? values.reports_to_id.trim() : null,
      }

      if (isEdit && employee) {
        await updateMutation.mutateAsync(commonPayload)
        onOpenChange(false)
      } else {
        const created = await createMutation.mutateAsync({
          ...commonPayload,
          email: values.email.trim().toLowerCase(),
          password: values.account_mode === 'new' ? values.password : undefined,
        })
        onOpenChange(false)
        onCreated?.(created)
      }
    } catch (err) {
      applyEmployeeServerErrors(
        err,
        setError,
        [
          'email',
          'password',
          'nik',
          'full_name',
          'phone',
          'gender',
          'join_date',
          'employment_status',
          'status',
          'branch_id',
          'department_id',
          'position_id',
          'shift_id',
          'reports_to_id',
        ],
        isEdit
          ? 'Unable to update employee profile. Please check the highlighted fields.'
          : 'Unable to create employee profile. Please check the highlighted fields.',
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeOnOutsideClick={!isPending}
        className="max-h-[90dvh] max-w-2xl overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isEdit ? (
              <UserCog className="h-5 w-5 text-primary" aria-hidden="true" />
            ) : (
              <UserPlus className="h-5 w-5 text-primary" aria-hidden="true" />
            )}
            {isEdit ? `Edit Employee — ${employee?.full_name}` : 'Onboard New Employee'}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Update employment details, branch placement, reporting line, and shift assignment.'
              : 'Create an employee profile and provision or link their workspace login account.'}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit(onSubmit)}
          onChange={() => {
            if (errors.root) clearErrors('root')
          }}
          noValidate
          className="flex flex-col gap-4"
        >
          {errors.root?.message ? <InlineAlert>{errors.root.message}</InlineAlert> : null}

          {!isEdit ? (
            <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/25 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Workspace Login Account
                </span>
                <div className="inline-flex rounded-md border border-border bg-background p-0.5">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => {
                      setValue('account_mode', 'new')
                      clearErrors(['email', 'password'])
                    }}
                    className={cn(
                      'rounded-xs px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                      accountMode === 'new'
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Create New User
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => {
                      setValue('account_mode', 'existing')
                      setValue('password', '')
                      clearErrors(['email', 'password'])
                    }}
                    className={cn(
                      'rounded-xs px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                      accountMode === 'existing'
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Link Existing User
                  </button>
                </div>
              </div>

              <div className={cn('grid gap-4', accountMode === 'new' ? 'sm:grid-cols-2' : 'grid-cols-1')}>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="emp-email">Work Email</Label>
                  <Input
                    id="emp-email"
                    type="email"
                    placeholder={
                      accountMode === 'existing'
                        ? 'existing-member@company.co.id'
                        : 'employee@company.co.id'
                    }
                    autoComplete="off"
                    disabled={isPending}
                    {...register('email')}
                  />
                  {errors.email?.message ? (
                    <p className="text-xs text-destructive">{errors.email.message}</p>
                  ) : null}
                </div>

                {accountMode === 'new' ? (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="emp-password">Initial Password</Label>
                    <div className="relative">
                      <Input
                        id="emp-password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder="Minimum 8 characters"
                        autoComplete="new-password"
                        disabled={isPending}
                        className="pr-10"
                        {...register('password')}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {errors.password?.message ? (
                      <p className="text-xs text-destructive">{errors.password.message}</p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {accountMode === 'existing' ? (
                <p className="text-xs text-muted-foreground">
                  Links an existing user account already assigned to this company without creating a
                  duplicate login.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-nik">Employee NIK</Label>
              <Input
                id="emp-nik"
                placeholder="EMP-2026-001"
                disabled={isPending}
                {...register('nik')}
              />
              {errors.nik?.message ? (
                <p className="text-xs text-destructive">{errors.nik.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-full-name">Full Name</Label>
              <Input
                id="emp-full-name"
                placeholder="Budi Santoso"
                disabled={isPending}
                {...register('full_name')}
              />
              {errors.full_name?.message ? (
                <p className="text-xs text-destructive">{errors.full_name.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-phone">Phone Number</Label>
              <Input
                id="emp-phone"
                placeholder="+62 812 3456 7890"
                disabled={isPending}
                {...register('phone')}
              />
              {errors.phone?.message ? (
                <p className="text-xs text-destructive">{errors.phone.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-gender">Gender</Label>
              <Select id="emp-gender" disabled={isPending} {...register('gender')}>
                <option value="">Not specified</option>
                <option value="MALE">Male</option>
                <option value="FEMALE">Female</option>
              </Select>
              {errors.gender?.message ? (
                <p className="text-xs text-destructive">{errors.gender.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-join-date">Join Date</Label>
              <Input
                id="emp-join-date"
                type="date"
                disabled={isPending}
                {...register('join_date')}
              />
              {errors.join_date?.message ? (
                <p className="text-xs text-destructive">{errors.join_date.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-employment-status">Employment Type</Label>
              <Select
                id="emp-employment-status"
                disabled={isPending}
                {...register('employment_status')}
              >
                {EMPLOYMENT_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
              {errors.employment_status?.message ? (
                <p className="text-xs text-destructive">{errors.employment_status.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-branch">Branch</Label>
              <Select id="emp-branch" disabled={isPending} {...register('branch_id')}>
                <option value="">Select branch</option>
                {(branchesQuery.data ?? []).map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
              {errors.branch_id?.message ? (
                <p className="text-xs text-destructive">{errors.branch_id.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-department">Department</Label>
              <Select id="emp-department" disabled={isPending} {...register('department_id')}>
                <option value="">Select department</option>
                {(departmentsQuery.data ?? []).map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </Select>
              {errors.department_id?.message ? (
                <p className="text-xs text-destructive">{errors.department_id.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-position">Position</Label>
              <Select id="emp-position" disabled={isPending} {...register('position_id')}>
                <option value="">
                  {filteredPositions.length === 0
                    ? 'No positions in selected department'
                    : 'Select position'}
                </option>
                {filteredPositions.map((pos) => (
                  <option key={pos.id} value={pos.id}>
                    {pos.name}
                  </option>
                ))}
              </Select>
              {errors.position_id?.message ? (
                <p className="text-xs text-destructive">{errors.position_id.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-shift">Work Shift</Label>
              <Select id="emp-shift" disabled={isPending} {...register('shift_id')}>
                <option value="">Select shift</option>
                {(shiftsQuery.data ?? []).map((shift) => (
                  <option key={shift.id} value={shift.id}>
                    {shift.name} ({shift.start_time} - {shift.end_time})
                  </option>
                ))}
              </Select>
              {errors.shift_id?.message ? (
                <p className="text-xs text-destructive">{errors.shift_id.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-manager">Direct Manager (Optional)</Label>
              <Select id="emp-manager" disabled={isPending} {...register('reports_to_id')}>
                <option value="">No direct manager</option>
                {managerOptions.map((mgr) => (
                  <option key={mgr.id} value={mgr.id}>
                    {mgr.full_name} ({mgr.nik} — {mgr.position_name})
                  </option>
                ))}
              </Select>
              {errors.reports_to_id?.message ? (
                <p className="text-xs text-destructive">{errors.reports_to_id.message}</p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Required before this employee can request leave. Nobody can report to themself.
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-status">Account Status</Label>
              <Select id="emp-status" disabled={isPending} {...register('status')}>
                {EMPLOYEE_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
              {errors.status?.message ? (
                <p className="text-xs text-destructive">{errors.status.message}</p>
              ) : null}
            </div>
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
                  {isEdit ? 'Saving Changes...' : 'Creating Employee...'}
                </>
              ) : isEdit ? (
                'Save Changes'
              ) : (
                'Create Employee'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
