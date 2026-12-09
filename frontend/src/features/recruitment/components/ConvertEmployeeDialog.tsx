import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Loader2,
  UserPlus,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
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
import { MoneyInput } from '@/components/ui/money-input'
import { Select } from '@/components/ui/select'
import { getEmploymentTypeLabel } from '@/features/employees/components/employeeUtils'
import { useEmployeesQuery } from '@/features/employees/hooks/useEmployees'
import {
  EMPLOYMENT_STATUSES,
  PTKP_STATUSES,
} from '@/features/employees/types/employee.types'
import {
  useBranchesQuery,
  useDepartmentsQuery,
  usePositionsQuery,
  useShiftsQuery,
} from '@/features/master-data/hooks/useMasterData'
import {
  formatRecruitmentDate,
  getTodayIsoDateWib,
  recruitmentZodMessage,
} from '@/features/recruitment/components/recruitmentUtils'
import {
  getRecruitmentErrorMessage,
  useConvertApplicantToEmployeeMutation,
} from '@/features/recruitment/hooks/useRecruitment'
import type {
  Applicant,
  ConvertToEmployeeResult,
  ManpowerRequest,
} from '@/features/recruitment/types/recruitment.types'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'

const convertEmployeeSchema = z.object({
  nik: z
    .string()
    .trim()
    .min(1, recruitmentZodMessage('validation.nikRequired'))
    .max(50, recruitmentZodMessage('validation.nikMax', { max: 50 })),
  email: z
    .string()
    .trim()
    .min(1, recruitmentZodMessage('validation.emailRequired'))
    .max(150, recruitmentZodMessage('validation.emailMax', { max: 150 }))
    .email(recruitmentZodMessage('validation.emailInvalid')),
  branch_id: z.string().min(1, recruitmentZodMessage('validation.branchRequired')),
  department_id: z.string().min(1, recruitmentZodMessage('validation.departmentRequired')),
  position_id: z.string().min(1, recruitmentZodMessage('validation.positionRequired')),
  shift_id: z.string().min(1, recruitmentZodMessage('validation.shiftRequired')),
  reports_to_id: z.string(),
  join_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, recruitmentZodMessage('validation.dateFormat')),
  employment_status: z.enum(['PERMANENT', 'CONTRACT', 'PROBATION', 'INTERN']),
  basic_salary: z.coerce
    .number()
    .refine(
      (val) => Number.isFinite(val) && val > 0,
      recruitmentZodMessage('validation.basicSalaryPositive'),
    ),
  fixed_allowance: z.coerce
    .number()
    .refine(
      (val) => Number.isFinite(val) && val >= 0,
      recruitmentZodMessage('validation.allowanceNonNegative'),
    ),
  ptkp_status: z.enum(['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3']),
  initial_password: z
    .string()
    .min(8, recruitmentZodMessage('validation.passwordMin', { min: 8 }))
    .max(72, recruitmentZodMessage('validation.passwordMax', { max: 72 })),
})

type ConvertEmployeeValues = z.infer<typeof convertEmployeeSchema>
type ConvertEmployeeFormInput = z.input<typeof convertEmployeeSchema>

export interface ConvertEmployeeDialogProps {
  applicant: Applicant | null
  manpowerRequests: ManpowerRequest[]
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ConvertEmployeeDialog({
  applicant,
  manpowerRequests,
  open,
  onOpenChange,
}: ConvertEmployeeDialogProps) {
  const { t } = useTranslation('recruitment')
  const { t: tCommon } = useTranslation('common')
  const { t: tEmployees } = useTranslation('employees')
  const [showPassword, setShowPassword] = useState(false)
  const [convertedResult, setConvertedResult] = useState<ConvertToEmployeeResult | null>(null)

  const branchesQuery = useBranchesQuery()
  const departmentsQuery = useDepartmentsQuery()
  const positionsQuery = usePositionsQuery()
  const shiftsQuery = useShiftsQuery()
  const employeesQuery = useEmployeesQuery({ status: 'ACTIVE', limit: 200 }, open)
  const convertMutation = useConvertApplicantToEmployeeMutation()

  const branches = useMemo(() => branchesQuery.data ?? [], [branchesQuery.data])
  const departments = useMemo(() => departmentsQuery.data ?? [], [departmentsQuery.data])
  const positions = useMemo(() => positionsQuery.data ?? [], [positionsQuery.data])
  const shifts = useMemo(() => shiftsQuery.data ?? [], [shiftsQuery.data])
  const employees = useMemo(() => employeesQuery.data?.items ?? [], [employeesQuery.data?.items])

  const matchedManpower = useMemo(() => {
    if (!applicant?.manpower_request_id) {
      return null
    }
    return manpowerRequests.find((mr) => mr.id === applicant.manpower_request_id) ?? null
  }, [applicant, manpowerRequests])

  const form = useForm<ConvertEmployeeFormInput, unknown, ConvertEmployeeValues>({
    resolver: zodResolver(convertEmployeeSchema),
    defaultValues: {
      nik: '',
      email: '',
      branch_id: '',
      department_id: '',
      position_id: '',
      shift_id: '',
      reports_to_id: '',
      join_date: getTodayIsoDateWib(),
      employment_status: 'PROBATION',
      basic_salary: 0,
      fixed_allowance: 0,
      ptkp_status: 'TK/0',
      initial_password: '',
    },
  })
  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setConvertedResult(null)
      setShowPassword(false)
      convertMutation.reset()
      form.reset({
        nik: '',
        email: '',
        branch_id: '',
        department_id: '',
        position_id: '',
        shift_id: '',
        reports_to_id: '',
        join_date: getTodayIsoDateWib(),
        employment_status: 'PROBATION',
        basic_salary: 0,
        fixed_allowance: 0,
        ptkp_status: 'TK/0',
        initial_password: '',
      })
    }
    onOpenChange(nextOpen)
  }

  useEffect(() => {
    if (!open || !applicant) {
      return
    }
    form.reset({
      nik: '',
      email: applicant.email ?? '',
      branch_id: '',
      department_id: '',
      position_id: '',
      shift_id: '',
      reports_to_id: '',
      join_date: applicant.offer?.start_date || getTodayIsoDateWib(),
      employment_status: 'PROBATION',
      basic_salary: applicant.offer?.basic_salary ?? 0,
      fixed_allowance: applicant.offer?.fixed_allowance ?? 0,
      ptkp_status: 'TK/0',
      initial_password: '',
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, applicant?.id, applicant?.offer?.generated_at])

  useEffect(() => {
    if (!open || !applicant) {
      return
    }
    const matchedPos =
      positions.find((p) => p.id === matchedManpower?.position_id) ??
      positions.find((p) => p.name === applicant.position_name)

    if (!form.getValues('branch_id') && branches[0]?.id) {
      form.setValue('branch_id', branches[0].id)
    }
    if (!form.getValues('department_id')) {
      const deptId = matchedManpower?.department_id ?? matchedPos?.department_id ?? ''
      if (deptId) {
        form.setValue('department_id', deptId)
      }
    }
    if (!form.getValues('position_id')) {
      const posId = matchedManpower?.position_id ?? matchedPos?.id ?? ''
      if (posId) {
        form.setValue('position_id', posId)
      }
    }
    if (!form.getValues('shift_id') && shifts[0]?.id) {
      form.setValue('shift_id', shifts[0].id)
    }
  }, [open, applicant, matchedManpower, branches, positions, shifts, form])

  const selectedDeptId = useWatch({ control: form.control, name: 'department_id' })
  const selectedPosId = useWatch({ control: form.control, name: 'position_id' })
  const filteredPositions = useMemo(() => {
    if (!selectedDeptId) {
      return positions
    }
    return positions.filter((p) => p.department_id === selectedDeptId)
  }, [positions, selectedDeptId])

  // clear or update stale position_id whenever department_id changes
  useEffect(() => {
    if (!open || !selectedDeptId) {
      return
    }
    const stillValid = filteredPositions.some((p) => p.id === selectedPosId)
    if (!stillValid) {
      form.setValue('position_id', filteredPositions[0]?.id ?? '')
    }
  }, [open, selectedDeptId, selectedPosId, filteredPositions, form])

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!applicant) {
      return
    }
    try {
      const result = await convertMutation.mutateAsync({
        applicantId: applicant.id,
        payload: {
          nik: values.nik,
          email: values.email,
          branch_id: values.branch_id,
          department_id: values.department_id,
          position_id: values.position_id,
          shift_id: values.shift_id,
          reports_to_id: values.reports_to_id || null,
          join_date: values.join_date,
          employment_status: values.employment_status,
          basic_salary: values.basic_salary,
          fixed_allowance: values.fixed_allowance,
          ptkp_status: values.ptkp_status,
          initial_password: values.initial_password,
        },
      })
      setConvertedResult(result)
    } catch (err) {
      if (err instanceof ApiRequestError && isApiErrorDetail(err.error)) {
        if (err.error.fields) {
          for (const [field, message] of Object.entries(err.error.fields)) {
            if (
              field === 'nik' ||
              field === 'email' ||
              field === 'branch_id' ||
              field === 'department_id' ||
              field === 'position_id' ||
              field === 'shift_id' ||
              field === 'reports_to_id' ||
              field === 'join_date' ||
              field === 'employment_status' ||
              field === 'basic_salary' ||
              field === 'fixed_allowance' ||
              field === 'ptkp_status' ||
              field === 'initial_password'
            ) {
              form.setError(field, { type: 'server', message })
            }
          }
        }
        if (err.error.code === 'EMPLOYEE_USER_CONFLICT') {
          form.setError('email', {
            type: 'server',
            message: t('convert.errors.emailConflict'),
          })
        }
      }
      form.setError('root', {
        message: getRecruitmentErrorMessage(err, t('error.convert')),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto">
        {convertedResult ? (
          <div className="flex flex-col items-center gap-4 py-4 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success/15 text-success">
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <DialogTitle className="text-xl">{t('convert.success.title')}</DialogTitle>
              <DialogDescription>
                <Trans
                  t={t}
                  i18nKey="convert.success.description"
                  values={{ name: convertedResult.employee.full_name }}
                  components={{ name: <span className="font-medium text-foreground" /> }}
                />
              </DialogDescription>
            </div>

            <div className="w-full rounded-lg border border-border bg-muted/40 p-4 text-left text-xs">
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">{t('convert.success.nik')}</span>
                <span className="font-semibold text-foreground">{convertedResult.employee.nik}</span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">{t('convert.success.email')}</span>
                <span className="font-medium text-foreground">
                  {convertedResult.employee.email}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-muted-foreground">{t('convert.success.accountStatus')}</span>
                <Badge variant="success">
                  {convertedResult.account_created
                    ? t('convert.success.accountCreated')
                    : t('convert.success.accountLinked')}
                </Badge>
              </div>
            </div>

            <DialogFooter className="w-full sm:justify-between">
              <Button type="button" variant="outline" onClick={() => handleDialogOpenChange(false)}>
                {tCommon('actions.close')}
              </Button>
              <Link
                to={`/employees/${convertedResult.employee.id}`}
                className={buttonVariants({ variant: 'default' })}
              >
                {t('convert.success.openProfile')}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </DialogFooter>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{t('convert.title')}</DialogTitle>
              <DialogDescription>{t('convert.description')}</DialogDescription>
            </DialogHeader>

            {applicant ? (
              <div className="grid gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-muted-foreground">{t('convert.summary.candidate')}</span>
                  <p className="truncate font-semibold text-foreground">{applicant.full_name}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">{t('convert.summary.email')}</span>
                  <p className="truncate font-medium text-foreground">{applicant.email}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">{t('convert.summary.phoneRole')}</span>
                  <p className="truncate font-medium text-foreground">
                    {applicant.phone}
                    {applicant.position_name ? ` · ${applicant.position_name}` : ''}
                  </p>
                </div>
              </div>
            ) : null}

            {applicant ? (
              applicant.offer ? (
                <div className="flex items-start gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-foreground">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <p>
                    <Trans
                      t={t}
                      i18nKey="convert.prefill.fromOffer"
                      values={{ date: formatRecruitmentDate(applicant.offer.generated_at) }}
                      components={{ date: <span className="font-medium" /> }}
                    />
                  </p>
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/15 px-3 py-2 text-xs text-foreground">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-warning"
                    aria-hidden="true"
                  />
                  <p>{t('convert.prefill.noOffer')}</p>
                </div>
              )
            ) : null}

            <form
              onSubmit={handleSubmit}
              onChange={() => {
                if (form.formState.errors.root) form.clearErrors('root')
              }}
              className="flex flex-col gap-4"
              noValidate
            >
              {form.formState.errors.root?.message ? (
                <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-nik">{t('convert.fields.nik')}</Label>
                  <Input
                    id="conv-nik"
                    placeholder={t('convert.fields.nikPlaceholder')}
                    aria-invalid={Boolean(form.formState.errors.nik)}
                    {...form.register('nik')}
                  />
                  {form.formState.errors.nik?.message ? (
                    <p className="text-xs text-destructive-text">{form.formState.errors.nik.message}</p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-join-date">{t('convert.fields.joinDate')}</Label>
                  <Input
                    id="conv-join-date"
                    type="date"
                    aria-invalid={Boolean(form.formState.errors.join_date)}
                    {...form.register('join_date')}
                  />
                  {form.formState.errors.join_date?.message ? (
                    <p className="text-xs text-destructive-text">
                      {form.formState.errors.join_date.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-branch">{t('convert.fields.branch')}</Label>
                  <Select
                    id="conv-branch"
                    aria-invalid={Boolean(form.formState.errors.branch_id)}
                    {...form.register('branch_id')}
                  >
                    <option value="">{t('convert.fields.branchPlaceholder')}</option>
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </Select>
                  {form.formState.errors.branch_id?.message ? (
                    <p className="text-xs text-destructive-text">
                      {form.formState.errors.branch_id.message}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-shift">{t('convert.fields.shift')}</Label>
                  <Select
                    id="conv-shift"
                    aria-invalid={Boolean(form.formState.errors.shift_id)}
                    {...form.register('shift_id')}
                  >
                    <option value="">{t('convert.fields.shiftPlaceholder')}</option>
                    {shifts.map((shift) => (
                      <option key={shift.id} value={shift.id}>
                        {shift.name} ({shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)})
                      </option>
                    ))}
                  </Select>
                  {form.formState.errors.shift_id?.message ? (
                    <p className="text-xs text-destructive-text">
                      {form.formState.errors.shift_id.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-dept">{t('convert.fields.department')}</Label>
                  <Select
                    id="conv-dept"
                    aria-invalid={Boolean(form.formState.errors.department_id)}
                    {...form.register('department_id')}
                  >
                    <option value="">{t('convert.fields.departmentPlaceholder')}</option>
                    {departments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name}
                      </option>
                    ))}
                  </Select>
                  {form.formState.errors.department_id?.message ? (
                    <p className="text-xs text-destructive-text">
                      {form.formState.errors.department_id.message}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-pos">{t('convert.fields.position')}</Label>
                  <Select
                    id="conv-pos"
                    aria-invalid={Boolean(form.formState.errors.position_id)}
                    {...form.register('position_id')}
                  >
                    <option value="">{t('convert.fields.positionPlaceholder')}</option>
                    {filteredPositions.map((pos) => (
                      <option key={pos.id} value={pos.id}>
                        {pos.name}
                      </option>
                    ))}
                  </Select>
                  {form.formState.errors.position_id?.message ? (
                    <p className="text-xs text-destructive-text">
                      {form.formState.errors.position_id.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-supervisor">{t('convert.fields.manager')}</Label>
                  <Select id="conv-supervisor" {...form.register('reports_to_id')}>
                    <option value="">{t('convert.fields.noManager')}</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name} ({emp.nik})
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-emp-status">{t('convert.fields.employmentStatus')}</Label>
                  <Select id="conv-emp-status" {...form.register('employment_status')}>
                    {EMPLOYMENT_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {getEmploymentTypeLabel(tEmployees, status)}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-basic-salary">{t('convert.fields.basicSalary')}</Label>
                  <Controller
                    control={form.control}
                    name="basic_salary"
                    render={({ field }) => (
                      <MoneyInput
                        id="conv-basic-salary"
                        name={field.name}
                        ref={field.ref}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        aria-invalid={Boolean(form.formState.errors.basic_salary)}
                      />
                    )}
                  />
                  {form.formState.errors.basic_salary?.message ? (
                    <p className="text-xs text-destructive-text">
                      {form.formState.errors.basic_salary.message}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-allowance">{t('convert.fields.allowance')}</Label>
                  <Controller
                    control={form.control}
                    name="fixed_allowance"
                    render={({ field }) => (
                      <MoneyInput
                        id="conv-allowance"
                        name={field.name}
                        ref={field.ref}
                        value={field.value}
                        onChange={field.onChange}
                        onBlur={field.onBlur}
                        aria-invalid={Boolean(form.formState.errors.fixed_allowance)}
                      />
                    )}
                  />
                  {form.formState.errors.fixed_allowance?.message ? (
                    <p className="text-xs text-destructive-text">
                      {form.formState.errors.fixed_allowance.message}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-ptkp">{t('convert.fields.ptkp')}</Label>
                  <Select id="conv-ptkp" {...form.register('ptkp_status')}>
                    {PTKP_STATUSES.map((ptkp) => (
                      <option key={ptkp} value={ptkp}>
                        {ptkp}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-email">{t('convert.fields.email')}</Label>
                  <Input
                    id="conv-email"
                    type="email"
                    placeholder={t('convert.fields.emailPlaceholder')}
                    aria-invalid={Boolean(form.formState.errors.email)}
                    {...form.register('email')}
                  />
                  {form.formState.errors.email?.message ? (
                    <p className="text-xs text-destructive-text">
                      {form.formState.errors.email.message}
                    </p>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('convert.fields.emailHint')}</p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="conv-password">{t('convert.fields.password')}</Label>
                  <div className="relative">
                    <Input
                      id="conv-password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder={t('convert.fields.passwordPlaceholder')}
                      className="pr-10"
                      aria-invalid={Boolean(form.formState.errors.initial_password)}
                      {...form.register('initial_password')}
                    />
                    <button
                      type="button"
                      aria-label={
                        showPassword
                          ? t('convert.fields.hidePassword')
                          : t('convert.fields.showPassword')
                      }
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  {form.formState.errors.initial_password?.message ? (
                    <p className="text-xs text-destructive-text">
                      {form.formState.errors.initial_password.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleDialogOpenChange(false)}
                  disabled={convertMutation.isPending}
                >
                  {tCommon('actions.cancel')}
                </Button>
                <Button type="submit" disabled={convertMutation.isPending}>
                  {convertMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      {t('convert.converting')}
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" aria-hidden="true" />
                      {t('convert.submit')}
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
