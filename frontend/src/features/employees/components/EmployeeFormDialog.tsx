import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Loader2, UserCog, UserPlus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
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
import {
  applyEmployeeServerErrors,
  employeeFieldName,
  employeesZodMessage,
  getEmployeeStatusLabel,
  getEmploymentTypeLabel,
} from '@/features/employees/components/employeeUtils'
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
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { cn } from '@/lib/utils'

const employeeFormSchema = z
  .object({
    account_mode: z.enum(['new', 'existing', 'edit']),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(
        150,
        zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.email'), max: 150 }),
      ),
    password: z.string(),
    nik: z
      .string()
      .trim()
      .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.nik') }))
      .max(
        50,
        zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.nik'), max: 50 }),
      ),
    full_name: z
      .string()
      .trim()
      .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.fullName') }))
      .max(
        150,
        zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.fullName'), max: 150 }),
      ),
    phone: z
      .string()
      .trim()
      .max(
        30,
        zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.phone'), max: 30 }),
      ),
    gender: z.enum(['', 'MALE', 'FEMALE']),
    join_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, employeesZodMessage('validation.joinDateFormat')),
    employment_status: z.enum(['PERMANENT', 'CONTRACT', 'PROBATION', 'INTERN']),
    status: z.enum(['ACTIVE', 'INACTIVE', 'RESIGNED', 'TERMINATED']),
    branch_id: z
      .string()
      .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.branch') })),
    department_id: z
      .string()
      .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.department') })),
    position_id: z
      .string()
      .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.position') })),
    shift_id: z
      .string()
      .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.shift') })),
    reports_to_id: z.string(),
  })
  .superRefine((values, ctx) => {
    if (values.account_mode === 'edit') {
      return
    }
    const emailCheck = z.string().email().safeParse(values.email)
    // superRefine runs at validation time, so i18n.t follows the active language
    if (!values.email) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: i18n.t('validation:fieldRequired', {
          field: i18n.t('employees:fieldNames.workEmail'),
        }),
      })
    } else if (!emailCheck.success) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: i18n.t('validation:email'),
      })
    }

    if (values.account_mode === 'new') {
      if (values.password.length < 8) {
        ctx.addIssue({
          code: 'custom',
          path: ['password'],
          message: i18n.t('validation:passwordLength', { min: 8 }),
        })
      } else if (values.password.length > 72) {
        ctx.addIssue({
          code: 'custom',
          path: ['password'],
          message: i18n.t('validation:fieldMaxLength', {
            field: i18n.t('employees:fieldNames.password'),
            max: 72,
          }),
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
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')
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
    trigger,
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

  useRevalidateOnLanguageChange(errors, trigger)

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

  // current manager is always an option so the native select can show it before the list loads
  // (also when inactive or beyond the first page); same key keeps it stable once the list arrives
  const currentManagerId = employee?.reports_to_id ?? null
  const currentManagerName = employee?.reports_to_name ?? null
  const managerOptions = useMemo(() => {
    const list = managersQuery.data?.items ?? []
    const options = list
      .filter((item) => item.id !== employee?.id && (item.status === 'ACTIVE' || item.id === currentManagerId))
      .map((item) => ({
        id: item.id,
        label: `${item.full_name} (${item.nik} — ${item.position_name})${
          item.status === 'ACTIVE' ? '' : ` (${t('form.fields.managerInactive')})`
        }`,
      }))
    if (currentManagerId && currentManagerId !== employee?.id && !options.some((o) => o.id === currentManagerId)) {
      options.unshift({ id: currentManagerId, label: currentManagerName ?? currentManagerId })
    }
    return options
  }, [managersQuery.data?.items, employee?.id, currentManagerId, currentManagerName, t])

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
        isEdit ? t('form.errors.updateFallback') : t('form.errors.createFallback'),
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
            {isEdit
              ? t('form.title.edit', { name: employee?.full_name ?? '' })
              : t('form.title.create')}
          </DialogTitle>
          <DialogDescription>
            {isEdit ? t('form.description.edit') : t('form.description.create')}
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
                  {t('form.account.title')}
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
                    {t('form.account.createNew')}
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
                    {t('form.account.linkExisting')}
                  </button>
                </div>
              </div>

              <div className={cn('grid gap-4', accountMode === 'new' ? 'sm:grid-cols-2' : 'grid-cols-1')}>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="emp-email">{t('form.fields.workEmail')}</Label>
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
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={errors.email ? 'emp-email-error' : undefined}
                    {...register('email')}
                  />
                  {errors.email?.message ? (
                    <p id="emp-email-error" className="text-xs text-destructive-text">
                      {errors.email.message}
                    </p>
                  ) : null}
                </div>

                {accountMode === 'new' ? (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="emp-password">{t('form.fields.initialPassword')}</Label>
                    <div className="relative">
                      <Input
                        id="emp-password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder={t('form.fields.passwordPlaceholder')}
                        autoComplete="new-password"
                        disabled={isPending}
                        aria-invalid={Boolean(errors.password)}
                        aria-describedby={errors.password ? 'emp-password-error' : undefined}
                        className="pr-11"
                        {...register('password')}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={
                          showPassword ? t('form.fields.hidePassword') : t('form.fields.showPassword')
                        }
                        className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {errors.password?.message ? (
                      <p id="emp-password-error" className="text-xs text-destructive-text">
                        {errors.password.message}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {accountMode === 'existing' ? (
                <p className="text-xs text-muted-foreground">{t('form.account.linkHint')}</p>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-nik">{t('form.fields.nik')}</Label>
              <Input
                id="emp-nik"
                placeholder={t('form.fields.nikPlaceholder')}
                disabled={isPending}
                aria-invalid={Boolean(errors.nik)}
                aria-describedby={errors.nik ? 'emp-nik-error' : undefined}
                {...register('nik')}
              />
              {errors.nik?.message ? (
                <p id="emp-nik-error" className="text-xs text-destructive-text">
                  {errors.nik.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-full-name">{t('form.fields.fullName')}</Label>
              <Input
                id="emp-full-name"
                placeholder={t('form.fields.fullNamePlaceholder')}
                disabled={isPending}
                aria-invalid={Boolean(errors.full_name)}
                aria-describedby={errors.full_name ? 'emp-full-name-error' : undefined}
                {...register('full_name')}
              />
              {errors.full_name?.message ? (
                <p id="emp-full-name-error" className="text-xs text-destructive-text">
                  {errors.full_name.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-phone">{t('form.fields.phone')}</Label>
              <Input
                id="emp-phone"
                placeholder="+62 812 3456 7890"
                disabled={isPending}
                aria-invalid={Boolean(errors.phone)}
                aria-describedby={errors.phone ? 'emp-phone-error' : undefined}
                {...register('phone')}
              />
              {errors.phone?.message ? (
                <p id="emp-phone-error" className="text-xs text-destructive-text">
                  {errors.phone.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-gender">{t('form.fields.gender')}</Label>
              <Select
                id="emp-gender"
                disabled={isPending}
                aria-invalid={Boolean(errors.gender)}
                aria-describedby={errors.gender ? 'emp-gender-error' : undefined}
                {...register('gender')}
              >
                <option value="">{t('gender.notSpecified')}</option>
                <option value="MALE">{t('gender.male')}</option>
                <option value="FEMALE">{t('gender.female')}</option>
              </Select>
              {errors.gender?.message ? (
                <p id="emp-gender-error" className="text-xs text-destructive-text">
                  {errors.gender.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-join-date">{t('form.fields.joinDate')}</Label>
              <Input
                id="emp-join-date"
                type="date"
                disabled={isPending}
                aria-invalid={Boolean(errors.join_date)}
                aria-describedby={errors.join_date ? 'emp-join-date-error' : undefined}
                {...register('join_date')}
              />
              {errors.join_date?.message ? (
                <p id="emp-join-date-error" className="text-xs text-destructive-text">
                  {errors.join_date.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-employment-status">{t('form.fields.employmentType')}</Label>
              <Select
                id="emp-employment-status"
                disabled={isPending}
                aria-invalid={Boolean(errors.employment_status)}
                aria-describedby={
                  errors.employment_status ? 'emp-employment-status-error' : undefined
                }
                {...register('employment_status')}
              >
                {EMPLOYMENT_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {getEmploymentTypeLabel(t, item)}
                  </option>
                ))}
              </Select>
              {errors.employment_status?.message ? (
                <p id="emp-employment-status-error" className="text-xs text-destructive-text">
                  {errors.employment_status.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-branch">{t('form.fields.branch')}</Label>
              <Select
                id="emp-branch"
                disabled={isPending}
                aria-invalid={Boolean(errors.branch_id)}
                aria-describedby={errors.branch_id ? 'emp-branch-error' : undefined}
                {...register('branch_id')}
              >
                <option value="">{t('form.fields.selectBranch')}</option>
                {(branchesQuery.data ?? []).map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
              {errors.branch_id?.message ? (
                <p id="emp-branch-error" className="text-xs text-destructive-text">
                  {errors.branch_id.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-department">{t('form.fields.department')}</Label>
              <Select
                id="emp-department"
                disabled={isPending}
                aria-invalid={Boolean(errors.department_id)}
                aria-describedby={errors.department_id ? 'emp-department-error' : undefined}
                {...register('department_id')}
              >
                <option value="">{t('form.fields.selectDepartment')}</option>
                {(departmentsQuery.data ?? []).map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </Select>
              {errors.department_id?.message ? (
                <p id="emp-department-error" className="text-xs text-destructive-text">
                  {errors.department_id.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-position">{t('form.fields.position')}</Label>
              <Select
                id="emp-position"
                disabled={isPending}
                aria-invalid={Boolean(errors.position_id)}
                aria-describedby={errors.position_id ? 'emp-position-error' : undefined}
                {...register('position_id')}
              >
                <option value="">
                  {filteredPositions.length === 0
                    ? t('form.fields.noPositions')
                    : t('form.fields.selectPosition')}
                </option>
                {filteredPositions.map((pos) => (
                  <option key={pos.id} value={pos.id}>
                    {pos.name}
                  </option>
                ))}
              </Select>
              {errors.position_id?.message ? (
                <p id="emp-position-error" className="text-xs text-destructive-text">
                  {errors.position_id.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-shift">{t('form.fields.shift')}</Label>
              <Select
                id="emp-shift"
                disabled={isPending}
                aria-invalid={Boolean(errors.shift_id)}
                aria-describedby={errors.shift_id ? 'emp-shift-error' : undefined}
                {...register('shift_id')}
              >
                <option value="">{t('form.fields.selectShift')}</option>
                {(shiftsQuery.data ?? []).map((shift) => (
                  <option key={shift.id} value={shift.id}>
                    {shift.name} ({shift.start_time} - {shift.end_time})
                  </option>
                ))}
              </Select>
              {errors.shift_id?.message ? (
                <p id="emp-shift-error" className="text-xs text-destructive-text">
                  {errors.shift_id.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-manager">{t('form.fields.directManager')}</Label>
              <Select
                id="emp-manager"
                disabled={isPending}
                aria-invalid={Boolean(errors.reports_to_id)}
                aria-describedby={
                  errors.reports_to_id ? 'emp-manager-error' : 'emp-manager-hint'
                }
                {...register('reports_to_id')}
              >
                <option value="">{t('form.fields.noManager')}</option>
                {managerOptions.map((mgr) => (
                  <option key={mgr.id} value={mgr.id}>
                    {mgr.label}
                  </option>
                ))}
              </Select>
              {errors.reports_to_id?.message ? (
                <p id="emp-manager-error" className="text-xs text-destructive-text">
                  {errors.reports_to_id.message}
                </p>
              ) : (
                <p id="emp-manager-hint" className="text-xs text-muted-foreground">
                  {t('form.fields.managerHint')}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="emp-status">{t('form.fields.accountStatus')}</Label>
              <Select
                id="emp-status"
                disabled={isPending}
                aria-invalid={Boolean(errors.status)}
                aria-describedby={errors.status ? 'emp-status-error' : undefined}
                {...register('status')}
              >
                {EMPLOYEE_STATUSES.map((item) => (
                  <option key={item} value={item}>
                    {getEmployeeStatusLabel(t, item)}
                  </option>
                ))}
              </Select>
              {errors.status?.message ? (
                <p id="emp-status-error" className="text-xs text-destructive-text">
                  {errors.status.message}
                </p>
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
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {isEdit ? t('form.actions.saving') : t('form.actions.creating')}
                </>
              ) : isEdit ? (
                t('form.actions.save')
              ) : (
                t('form.actions.create')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
