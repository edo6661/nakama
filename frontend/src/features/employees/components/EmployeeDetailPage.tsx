import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowLeft,
  Building2,
  CreditCard,
  Edit3,
  FileText,
  History,
  Landmark,
  Laptop,
  ListChecks,
  Loader2,
  Save,
  ScanFace,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  User,
  Wallet,
} from 'lucide-react'
import { type KeyboardEvent, useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { EmployeeAssetsPanel } from '@/features/assets/components/EmployeeAssetsPanel'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { DirectReportsCard } from '@/features/employees/components/DirectReportsCard'
import { EmployeeAvatar } from '@/features/employees/components/EmployeeAvatar'
import { EmployeeContractsPanel } from '@/features/employees/components/EmployeeContractsPanel'
import { EmployeeDisciplinaryPanel } from '@/features/employees/components/EmployeeDisciplinaryPanel'
import { EmployeeDocumentsPanel } from '@/features/employees/components/EmployeeDocumentsPanel'
import { EmployeeMovementsPanel } from '@/features/employees/components/EmployeeMovementsPanel'
import { EmployeeOnboardingPanel } from '@/features/employees/components/EmployeeOnboardingPanel'
import { EmployeeFormDialog } from '@/features/employees/components/EmployeeFormDialog'
import {
  applyEmployeeServerErrors,
  employeeFieldName,
  formatCurrencyIDR,
  formatEmployeeDate,
  getEmployeeStatusBadgeVariant,
  getEmployeeStatusLabel,
  getEmploymentTypeLabel,
  getGenderLabel,
} from '@/features/employees/components/employeeUtils'
import { FaceEnrollmentWidget } from '@/features/employees/components/FaceEnrollmentWidget'
import { ReportsToLabel } from '@/features/employees/components/ReportsToLabel'
import {
  useDeleteEmployeeFaceMutation,
  useEmployeeDetailQuery,
  useEmployeeSalaryQuery,
  useEmployeesQuery,
  useEnrollEmployeeFaceMutation,
  useUpsertBankTaxMutation,
  useUpsertSalaryMutation,
} from '@/features/employees/hooks/useEmployees'
import {
  PTKP_STATUSES,
  type EmployeeDetail,
} from '@/features/employees/types/employee.types'
import { ErrorState } from '@/components/ui/state-views'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'

type EmployeeDetailTab =
  | 'profile'
  | 'bank-tax'
  | 'salary'
  | 'biometrics'
  | 'documents'
  | 'contracts'
  | 'movements'
  | 'disciplinary'
  | 'assets'
  | 'onboarding'

const bankTaxSchema = z.object({
  bank_name: z
    .string()
    .trim()
    .max(50, zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.bankName'), max: 50 })),
  bank_account_number: z
    .string()
    .trim()
    .max(
      50,
      zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.accountNumber'), max: 50 }),
    ),
  npwp: z
    .string()
    .trim()
    .max(50, zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.npwp'), max: 50 })),
  ptkp_status: z.enum(['TK/0', 'TK/1', 'TK/2', 'TK/3', 'K/0', 'K/1', 'K/2', 'K/3']),
  bpjs_kes_number: z
    .string()
    .trim()
    .max(50, zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.bpjsKes'), max: 50 })),
  bpjs_tk_number: z
    .string()
    .trim()
    .max(50, zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.bpjsTk'), max: 50 })),
})

type BankTaxFormValues = z.infer<typeof bankTaxSchema>

const salarySchema = z.object({
  basic_salary: z.number(zodMessage('invalidNumber')).min(0, zodMessage('nonNegative')),
  fixed_allowance: z.number(zodMessage('invalidNumber')).min(0, zodMessage('nonNegative')),
})

type SalaryFormValues = z.infer<typeof salarySchema>

function InfoField({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex flex-col gap-1 border-b border-border/60 pb-2.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium text-foreground">{value || '-'}</dd>
    </div>
  )
}

function ProfileTabPanel({
  employee,
  canEdit,
  onEditClick,
}: {
  employee: EmployeeDetail
  canEdit: boolean
  onEditClick: () => void
}) {
  const { t } = useTranslation('employees')

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle as="h2" className="flex items-center gap-2 text-lg">
              <User className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('detail.personal.title')}
            </CardTitle>
          </div>
          {canEdit ? (
            <Button variant="outline" size="sm" onClick={onEditClick}>
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              {t('detail.personal.edit')}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <InfoField label={t('detail.personal.nik')} value={employee.nik} />
            <InfoField label={t('detail.personal.fullName')} value={employee.full_name} />
            <InfoField label={t('detail.personal.email')} value={employee.email} />
            <InfoField label={t('detail.personal.phone')} value={employee.phone} />
            <InfoField
              label={t('detail.personal.gender')}
              value={getGenderLabel(t, employee.gender)}
            />
            <InfoField
              label={t('detail.personal.joinDate')}
              value={formatEmployeeDate(employee.join_date)}
            />
            <InfoField
              label={t('detail.personal.employmentType')}
              value={getEmploymentTypeLabel(t, employee.employment_status)}
            />
            <InfoField
              label={t('detail.personal.accountStatus')}
              value={getEmployeeStatusLabel(t, employee.status)}
            />
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('detail.org.title')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <InfoField label={t('detail.org.branch')} value={employee.branch.name} />
            <InfoField
              label={t('detail.org.radius')}
              value={t('detail.org.radiusValue', { count: employee.branch.radius_meters })}
            />
            <InfoField label={t('detail.org.department')} value={employee.department_name} />
            <InfoField label={t('detail.org.position')} value={employee.position_name} />
            <InfoField
              label={t('detail.org.shift')}
              value={`${employee.shift_name} (${employee.shift_start_time} - ${employee.shift_end_time})`}
            />
            <div className="flex flex-col gap-1 border-b border-border/60 pb-2.5">
              <dt className="text-xs font-medium text-muted-foreground">
                {t('detail.org.directManager')}
              </dt>
              <dd>
                {employee.reports_to_id && employee.reports_to_name ? (
                  <Link
                    to={`/employees/${employee.reports_to_id}`}
                    className="inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline sm:min-h-0"
                  >
                    {employee.reports_to_name}
                  </Link>
                ) : (
                  <span className="text-sm font-medium text-foreground">
                    {t('detail.org.noManager')}
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  )
}

function BankTaxTabPanel({
  employee,
  canEdit,
}: {
  employee: EmployeeDetail
  canEdit: boolean
}) {
  const { t } = useTranslation('employees')
  const upsertBankTaxMutation = useUpsertBankTaxMutation(employee.id)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    trigger,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<BankTaxFormValues>({
    resolver: zodResolver(bankTaxSchema),
    mode: 'onBlur',
    defaultValues: {
      bank_name: employee.bank_tax?.bank_name ?? '',
      bank_account_number: employee.bank_tax?.bank_account_number ?? '',
      npwp: employee.bank_tax?.npwp ?? '',
      ptkp_status: employee.bank_tax?.ptkp_status ?? 'TK/0',
      bpjs_kes_number: employee.bank_tax?.bpjs_kes_number ?? '',
      bpjs_tk_number: employee.bank_tax?.bpjs_tk_number ?? '',
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  useEffect(() => {
    reset({
      bank_name: employee.bank_tax?.bank_name ?? '',
      bank_account_number: employee.bank_tax?.bank_account_number ?? '',
      npwp: employee.bank_tax?.npwp ?? '',
      ptkp_status: employee.bank_tax?.ptkp_status ?? 'TK/0',
      bpjs_kes_number: employee.bank_tax?.bpjs_kes_number ?? '',
      bpjs_tk_number: employee.bank_tax?.bpjs_tk_number ?? '',
    })
  }, [employee.bank_tax, reset])

  const isPending = isSubmitting || upsertBankTaxMutation.isPending

  const onSubmit = async (values: BankTaxFormValues) => {
    if (!canEdit) {
      return
    }
    clearErrors('root')
    try {
      await upsertBankTaxMutation.mutateAsync({
        bank_name: values.bank_name.trim() || null,
        bank_account_number: values.bank_account_number.trim() || null,
        npwp: values.npwp.trim() || null,
        ptkp_status: values.ptkp_status,
        bpjs_kes_number: values.bpjs_kes_number.trim() || null,
        bpjs_tk_number: values.bpjs_tk_number.trim() || null,
      })
    } catch (err) {
      applyEmployeeServerErrors(
        err,
        setError,
        [
          'bank_name',
          'bank_account_number',
          'npwp',
          'ptkp_status',
          'bpjs_kes_number',
          'bpjs_tk_number',
        ],
        t('detail.bankTax.saveFallback'),
      )
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle as="h2" className="flex items-center gap-2 text-lg">
            <Landmark className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('detail.bankTax.title')}
          </CardTitle>
          {!canEdit ? <Badge variant="outline">{t('detail.bankTax.readOnlyBadge')}</Badge> : null}
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
          {errors.root?.message ? <InlineAlert>{errors.root.message}</InlineAlert> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bank-name">{t('detail.bankTax.bankName')}</Label>
              <Input
                id="bank-name"
                placeholder={t('detail.bankTax.bankNamePlaceholder')}
                disabled={!canEdit || isPending}
                aria-invalid={Boolean(errors.bank_name)}
                aria-describedby={errors.bank_name ? 'bank-name-error' : undefined}
                {...register('bank_name')}
              />
              {errors.bank_name?.message ? (
                <p id="bank-name-error" className="text-xs text-destructive-text">
                  {errors.bank_name.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bank-account">{t('detail.bankTax.accountNumber')}</Label>
              <Input
                id="bank-account"
                placeholder="1234567890"
                disabled={!canEdit || isPending}
                aria-invalid={Boolean(errors.bank_account_number)}
                aria-describedby={errors.bank_account_number ? 'bank-account-error' : undefined}
                {...register('bank_account_number')}
              />
              {errors.bank_account_number?.message ? (
                <p id="bank-account-error" className="text-xs text-destructive-text">
                  {errors.bank_account_number.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="npwp">{t('detail.bankTax.npwp')}</Label>
              <Input
                id="npwp"
                placeholder="09.254.294.3-407.000"
                disabled={!canEdit || isPending}
                aria-invalid={Boolean(errors.npwp)}
                aria-describedby={errors.npwp ? 'npwp-error' : undefined}
                {...register('npwp')}
              />
              {errors.npwp?.message ? (
                <p id="npwp-error" className="text-xs text-destructive-text">
                  {errors.npwp.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ptkp-status">{t('detail.bankTax.ptkp')}</Label>
              <Select
                id="ptkp-status"
                disabled={!canEdit || isPending}
                aria-invalid={Boolean(errors.ptkp_status)}
                aria-describedby={errors.ptkp_status ? 'ptkp-status-error' : undefined}
                {...register('ptkp_status')}
              >
                {PTKP_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </Select>
              {errors.ptkp_status?.message ? (
                <p id="ptkp-status-error" className="text-xs text-destructive-text">
                  {errors.ptkp_status.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bpjs-kes">{t('detail.bankTax.bpjsKes')}</Label>
              <Input
                id="bpjs-kes"
                placeholder="0001234567890"
                disabled={!canEdit || isPending}
                aria-invalid={Boolean(errors.bpjs_kes_number)}
                aria-describedby={errors.bpjs_kes_number ? 'bpjs-kes-error' : undefined}
                {...register('bpjs_kes_number')}
              />
              {errors.bpjs_kes_number?.message ? (
                <p id="bpjs-kes-error" className="text-xs text-destructive-text">
                  {errors.bpjs_kes_number.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bpjs-tk">{t('detail.bankTax.bpjsTk')}</Label>
              <Input
                id="bpjs-tk"
                placeholder="19001234567"
                disabled={!canEdit || isPending}
                aria-invalid={Boolean(errors.bpjs_tk_number)}
                aria-describedby={errors.bpjs_tk_number ? 'bpjs-tk-error' : undefined}
                {...register('bpjs_tk_number')}
              />
              {errors.bpjs_tk_number?.message ? (
                <p id="bpjs-tk-error" className="text-xs text-destructive-text">
                  {errors.bpjs_tk_number.message}
                </p>
              ) : null}
            </div>
          </div>

          {canEdit ? (
            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={isPending || (!isDirty && Boolean(employee.bank_tax))}
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    {t('detail.bankTax.saving')}
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    {t('detail.bankTax.save')}
                  </>
                )}
              </Button>
            </div>
          ) : null}
        </form>
      </CardContent>
    </Card>
  )
}

function SalaryTabPanel({ employeeId }: { employeeId: string }) {
  const { t } = useTranslation('employees')
  const { user } = useAuth()
  const isHC = user?.active_role === 'HC'

  // double-guard query at hook level so non-HC roles can never trigger salary endpoints
  const salaryQuery = useEmployeeSalaryQuery(employeeId, isHC)
  const upsertSalaryMutation = useUpsertSalaryMutation(employeeId)

  const {
    control,
    handleSubmit,
    reset,
    watch,
    setError,
    clearErrors,
    trigger,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<SalaryFormValues>({
    resolver: zodResolver(salarySchema),
    mode: 'onBlur',
    defaultValues: {
      basic_salary: 0,
      fixed_allowance: 0,
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  useEffect(() => {
    if (salaryQuery.data) {
      reset({
        basic_salary: salaryQuery.data.basic_salary,
        fixed_allowance: salaryQuery.data.fixed_allowance,
      })
    }
  }, [salaryQuery.data, reset])

  if (!isHC) {
    return null
  }

  if (salaryQuery.isLoading) {
    return (
      <Card>
        <CardContent className="space-y-4 p-6">
          <Skeleton className="h-6 w-48" />
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        </CardContent>
      </Card>
    )
  }

  if (salaryQuery.isError) {
    return (
      <ErrorState
        title={t('detail.salary.loadErrorTitle')}
        message={getApiErrorMessage(salaryQuery.error, t('detail.salary.loadErrorFallback'))}
        onRetry={() => {
          void salaryQuery.refetch()
        }}
      />
    )
  }

  const basicSalary = watch('basic_salary')
  const fixedAllowance = watch('fixed_allowance')
  const safeBasic = Number.isFinite(basicSalary) ? basicSalary : 0
  const safeAllowance = Number.isFinite(fixedAllowance) ? fixedAllowance : 0
  const monthlyBaseTotal = safeBasic + safeAllowance

  const isPending = isSubmitting || upsertSalaryMutation.isPending

  const onSubmit = async (values: SalaryFormValues) => {
    clearErrors('root')
    try {
      await upsertSalaryMutation.mutateAsync({
        basic_salary: values.basic_salary,
        fixed_allowance: values.fixed_allowance,
      })
    } catch (err) {
      applyEmployeeServerErrors(
        err,
        setError,
        ['basic_salary', 'fixed_allowance'],
        t('detail.salary.saveFallback'),
      )
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle as="h2" className="flex items-center gap-2 text-lg">
              <Wallet className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('detail.salary.title')}
            </CardTitle>
            <CardDescription className="mt-1">{t('detail.salary.description')}</CardDescription>
          </div>
          <Badge variant="success">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {t('detail.salary.badge')}
          </Badge>
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
          {errors.root?.message ? <InlineAlert>{errors.root.message}</InlineAlert> : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="basic-salary">{t('detail.salary.basic')}</Label>
              <Controller
                control={control}
                name="basic_salary"
                render={({ field }) => (
                  <MoneyInput
                    id="basic-salary"
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    disabled={isPending}
                    aria-invalid={Boolean(errors.basic_salary)}
                    aria-describedby={errors.basic_salary ? 'basic-salary-error' : undefined}
                  />
                )}
              />
              {errors.basic_salary?.message ? (
                <p id="basic-salary-error" className="text-xs text-destructive-text">
                  {errors.basic_salary.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="fixed-allowance">{t('detail.salary.allowance')}</Label>
              <Controller
                control={control}
                name="fixed_allowance"
                render={({ field }) => (
                  <MoneyInput
                    id="fixed-allowance"
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    disabled={isPending}
                    aria-invalid={Boolean(errors.fixed_allowance)}
                    aria-describedby={errors.fixed_allowance ? 'fixed-allowance-error' : undefined}
                  />
                )}
              />
              {errors.fixed_allowance?.message ? (
                <p id="fixed-allowance-error" className="text-xs text-destructive-text">
                  {errors.fixed_allowance.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-muted/30 p-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t('detail.salary.total')}
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                {formatCurrencyIDR(monthlyBaseTotal)}
              </p>
            </div>

            <Button type="submit" disabled={isPending || (!isDirty && Boolean(salaryQuery.data))}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('detail.salary.saving')}
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {t('detail.salary.save')}
                </>
              )}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

export function EmployeeDetailPage() {
  const { t } = useTranslation('employees')
  const { id } = useParams<{ id: string }>()
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [editDialogOpen, setEditDialogOpen] = useState(false)

  const isHC = user?.active_role === 'HC'
  const canViewEmployeeDetail = user?.active_role === 'HC' || user?.active_role === 'ADMIN'
  const detailQuery = useEmployeeDetailQuery(id)
  const employee = detailQuery.data
  const canAccessDocuments =
    isHC || (Boolean(user?.id) && Boolean(employee?.user_id) && employee?.user_id === user?.id)
  const directReportsQuery = useEmployeesQuery(
    { reports_to_id: employee?.id, limit: 100, offset: 0 },
    Boolean(employee?.id && employee.is_manager),
  )
  const enrollFaceMutation = useEnrollEmployeeFaceMutation(id ?? '')
  const deleteFaceMutation = useDeleteEmployeeFaceMutation(id ?? '')

  const availableTabs: ReadonlyArray<{
    id: EmployeeDetailTab
    label: string
    icon: typeof User
  }> = [
    { id: 'profile', label: t('detail.tabs.profile'), icon: User },
    { id: 'bank-tax', label: t('detail.tabs.bankTax'), icon: CreditCard },
    ...(isHC
      ? [{ id: 'salary' as const, label: t('detail.tabs.salary'), icon: Wallet }]
      : []),
    { id: 'biometrics', label: t('detail.tabs.biometrics'), icon: ScanFace },
    ...(canAccessDocuments
      ? [{ id: 'documents' as const, label: t('detail.tabs.documents'), icon: FileText }]
      : []),
    ...(isHC
      ? [{ id: 'contracts' as const, label: t('detail.tabs.contracts'), icon: ScrollText }]
      : []),
    ...(isHC
      ? [{ id: 'movements' as const, label: t('detail.tabs.movements'), icon: History }]
      : []),
    ...(isHC
      ? [{ id: 'disciplinary' as const, label: t('detail.tabs.disciplinary'), icon: ShieldAlert }]
      : []),
    ...(canViewEmployeeDetail
      ? [{ id: 'assets' as const, label: t('detail.tabs.assets'), icon: Laptop }]
      : []),
    ...(canViewEmployeeDetail
      ? [{ id: 'onboarding' as const, label: t('detail.tabs.onboarding'), icon: ListChecks }]
      : []),
  ]

  const rawTab = searchParams.get('tab')
  const activeTab: EmployeeDetailTab = availableTabs.some((tab) => tab.id === rawTab)
    ? (rawTab as EmployeeDetailTab)
    : 'profile'

  const handleSelectTab = (tabId: EmployeeDetailTab) => {
    setSearchParams({ tab: tabId }, { replace: true })
  }

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') {
      nextIndex = (index + 1) % availableTabs.length
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (index - 1 + availableTabs.length) % availableTabs.length
    } else if (e.key === 'Home') {
      nextIndex = 0
    } else if (e.key === 'End') {
      nextIndex = availableTabs.length - 1
    }
    if (nextIndex !== null) {
      e.preventDefault()
      const nextTab = availableTabs[nextIndex]
      handleSelectTab(nextTab.id)
      document.getElementById(`emp-tab-${nextTab.id}`)?.focus()
    }
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <Skeleton className="h-12 w-12 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-64" />
          </div>
        </div>
        <Skeleton className="h-11 w-full" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    )
  }

  if (detailQuery.isError || !employee) {
    return (
      <div className="flex flex-col gap-4">
        <Link to="/employees" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'w-fit')}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {t('detail.back')}
        </Link>
        <ErrorState
          title={t('detail.loadErrorTitle')}
          message={getApiErrorMessage(detailQuery.error, t('detail.loadErrorFallback'))}
          onRetry={() => {
            void detailQuery.refetch()
          }}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-2">
          <Link
            to="/employees"
            className="inline-flex min-h-11 w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground sm:min-h-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t('detail.backToDirectory')}
          </Link>

          <div className="flex flex-wrap items-center gap-3">
            <EmployeeAvatar
              name={employee.full_name}
              photoUrl={employee.face_photo_url}
              size="lg"
            />
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  {employee.full_name}
                </h1>
                <Badge variant={getEmployeeStatusBadgeVariant(employee.status)}>
                  {getEmployeeStatusLabel(t, employee.status)}
                </Badge>
                <Badge variant={employee.has_face_enrolled ? 'success' : 'secondary'}>
                  <ScanFace className="h-3 w-3" aria-hidden="true" />
                  {employee.has_face_enrolled ? t('detail.faceEnrolled') : t('detail.facePending')}
                </Badge>
              </div>

              <p className="text-sm text-muted-foreground">
                <span className="font-mono">{employee.nik}</span> &middot; {employee.position_name} (
                {employee.department_name}) &middot; {employee.branch.name}
              </p>
            </div>
          </div>

          <ReportsToLabel
            reportsToId={employee.reports_to_id}
            reportsToName={employee.reports_to_name}
            canLinkToDetail={canViewEmployeeDetail}
          />
        </div>

        {isHC ? (
          <Button variant="outline" onClick={() => setEditDialogOpen(true)}>
            <Edit3 className="h-4 w-4" aria-hidden="true" />
            {t('detail.edit')}
          </Button>
        ) : null}
      </div>

      <div
        role="tablist"
        aria-label={t('detail.tabsLabel')}
        className="flex gap-1.5 overflow-x-auto rounded-lg border border-border bg-muted/50 p-1.5"
      >
        {availableTabs.map((tab, index) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`emp-tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`emp-panel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => handleSelectTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'border border-border bg-card text-foreground'
                  : 'border border-transparent text-muted-foreground hover:bg-accent/60 hover:text-accent-foreground',
              )}
            >
              <Icon
                className={cn('h-4 w-4', isActive ? 'text-primary' : 'text-muted-foreground')}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      <div
        role="tabpanel"
        id={`emp-panel-${activeTab}`}
        aria-labelledby={`emp-tab-${activeTab}`}
      >
        {activeTab === 'profile' ? (
          <div className="flex flex-col gap-6">
            <ProfileTabPanel
              employee={employee}
              canEdit={isHC}
              onEditClick={() => setEditDialogOpen(true)}
            />
            {employee.is_manager ? (
              <DirectReportsCard
                items={directReportsQuery.data?.items ?? []}
                total={directReportsQuery.data?.total}
                canLinkToDetail={canViewEmployeeDetail}
                isLoading={directReportsQuery.isLoading}
                isError={directReportsQuery.isError}
                errorMessage={
                  directReportsQuery.error
                    ? getApiErrorMessage(
                        directReportsQuery.error,
                        t('detail.directReportsLoadFailed'),
                      )
                    : undefined
                }
                onRetry={() => {
                  void directReportsQuery.refetch()
                }}
              />
            ) : null}
          </div>
        ) : null}

        {activeTab === 'bank-tax' ? (
          <BankTaxTabPanel employee={employee} canEdit={isHC} />
        ) : null}

        {activeTab === 'salary' && isHC ? <SalaryTabPanel employeeId={employee.id} /> : null}

        {activeTab === 'biometrics' ? (
          <FaceEnrollmentWidget
            isEnrolled={employee.has_face_enrolled}
            currentPhotoUrl={employee.face_photo_url}
            employeeName={employee.full_name}
            isSubmitting={enrollFaceMutation.isPending}
            readOnly={!isHC}
            readOnlyMessage={t('detail.biometricsReadOnlyMessage')}
            onEnroll={(payload) => enrollFaceMutation.mutateAsync(payload)}
            onDelete={isHC ? () => deleteFaceMutation.mutateAsync() : undefined}
            isDeleting={deleteFaceMutation.isPending}
          />
        ) : null}

        {activeTab === 'documents' && canAccessDocuments ? (
          <EmployeeDocumentsPanel mode="employee" employeeId={employee.id} canManage />
        ) : null}

        {activeTab === 'contracts' && isHC ? (
          <EmployeeContractsPanel mode="employee" employeeId={employee.id} canManage />
        ) : null}

        {activeTab === 'movements' && isHC ? (
          <EmployeeMovementsPanel mode="employee" employeeId={employee.id} canManage />
        ) : null}

        {activeTab === 'disciplinary' && isHC ? (
          <EmployeeDisciplinaryPanel mode="employee" employeeId={employee.id} canManage />
        ) : null}

        {activeTab === 'assets' && canViewEmployeeDetail ? (
          <EmployeeAssetsPanel mode="employee" employeeId={employee.id} />
        ) : null}

        {activeTab === 'onboarding' && canViewEmployeeDetail ? (
          <EmployeeOnboardingPanel employeeId={employee.id} canManage={isHC} />
        ) : null}
      </div>

      {isHC ? (
        <EmployeeFormDialog
          open={editDialogOpen}
          onOpenChange={setEditDialogOpen}
          employee={employee}
        />
      ) : null}
    </div>
  )
}
