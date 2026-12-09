import {
  AlertCircle,
  AlertTriangle,
  Banknote,
  Calculator,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileSpreadsheet,
  HelpCircle,
  Inbox,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { IconButton } from '@/components/ui/icon-button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { CreatePeriodDialog } from '@/features/payroll/components/CreatePeriodDialog'
import { PayrollGuideDialog } from '@/features/payroll/components/PayrollGuideDialog'
import { PayrollStatusStepper } from '@/features/payroll/components/PayrollStatusStepper'
import { PayslipBreakdownDialog } from '@/features/payroll/components/PayslipBreakdownDialog'
import {
  formatIDR,
  formatPayrollWibDateTime,
  formatPeriodLabel,
  getAllowedActions,
  getPayrollStatusBadgeVariant,
  getPayrollStatusLabel,
  getPayslipTotals,
} from '@/features/payroll/components/payrollUtils'
import { PAYROLL_NEXT_STEP_KEYS } from '@/features/payroll/constants/payrollGuide'
import {
  getPayrollErrorMessage,
  useCalculatePayrollMutation,
  useDeletePeriodMutation,
  useDownloadPayslipPdf,
  useFinalizePayrollMutation,
  usePayrollPeriodDetailQuery,
  usePayrollPeriodsQuery,
  useReviewPayrollMutation,
} from '@/features/payroll/hooks/usePayroll'
import type { PayrollPeriod, PayslipDetail } from '@/features/payroll/types/payroll.types'
import { parseUuidParam, useSearchParamState } from '@/lib/searchParams'
import { cn } from '@/lib/utils'

export function PayrollConsolePage() {
  const { t } = useTranslation('payroll')
  // unknown/foreign period ids fall back to the newest period via effectivePeriodId
  const [selectedPeriodId, setSelectedPeriodId] = useSearchParamState(
    'period',
    parseUuidParam,
    '',
  )
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isGuideOpen, setIsGuideOpen] = useState(false)
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const [isFinalizeConfirmOpen, setIsFinalizeConfirmOpen] = useState(false)
  const [isRecalculateConfirmOpen, setIsRecalculateConfirmOpen] = useState(false)
  const [finalizeError, setFinalizeError] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [recalculateError, setRecalculateError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [inspectedPayslip, setInspectedPayslip] = useState<PayslipDetail | null>(null)
  const [downloadingPayslipId, setDownloadingPayslipId] = useState<string | null>(null)

  const periodsQuery = usePayrollPeriodsQuery()
  const periods = useMemo(() => periodsQuery.data ?? [], [periodsQuery.data])

  const effectivePeriodId = useMemo(() => {
    if (selectedPeriodId && periods.some((p) => p.id === selectedPeriodId)) {
      return selectedPeriodId
    }
    return periods[0]?.id ?? null
  }, [periods, selectedPeriodId])

  const detailQuery = usePayrollPeriodDetailQuery(effectivePeriodId)
  const calculateMutation = useCalculatePayrollMutation()
  const reviewMutation = useReviewPayrollMutation()
  const finalizeMutation = useFinalizePayrollMutation()
  const deleteMutation = useDeletePeriodMutation()
  const downloadPdfMutation = useDownloadPayslipPdf()

  const activePeriod: PayrollPeriod | null =
    detailQuery.data?.period ?? periods.find((p) => p.id === effectivePeriodId) ?? null
  const allowedActions = activePeriod ? getAllowedActions(activePeriod.status) : null
  const activePeriodLabel = activePeriod
    ? formatPeriodLabel(activePeriod.period_month, activePeriod.period_year)
    : t('period.thisPeriod')
  const payslips = useMemo(() => detailQuery.data?.payslips ?? [], [detailQuery.data?.payslips])

  const totalDeductions = useMemo(
    () => payslips.reduce((sum, item) => sum + getPayslipTotals(item).totalDeductions, 0),
    [payslips],
  )

  const filteredPayslips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) {
      return payslips
    }
    return payslips.filter(
      (ps) =>
        ps.employee_name.toLowerCase().includes(q) ||
        ps.employee_nik.toLowerCase().includes(q) ||
        (ps.department_name ?? '').toLowerCase().includes(q),
    )
  }, [payslips, searchQuery])

  const filteredTotals = useMemo(
    () =>
      filteredPayslips.reduce(
        (acc, ps) => ({
          basicSalary: acc.basicSalary + ps.basic_salary,
          allowance: acc.allowance + ps.allowance,
          alphaCut: acc.alphaCut + ps.alpha_cut,
          bpjsKes: acc.bpjsKes + ps.bpjs_kes_cut,
          bpjsTk: acc.bpjsTk + ps.bpjs_tk_cut,
          pph21: acc.pph21 + ps.pph21_ter_cut,
          takeHomePay: acc.takeHomePay + ps.take_home_pay,
        }),
        {
          basicSalary: 0,
          allowance: 0,
          alphaCut: 0,
          bpjsKes: 0,
          bpjsTk: 0,
          pph21: 0,
          takeHomePay: 0,
        },
      ),
    [filteredPayslips],
  )

  const isAnyActionPending =
    calculateMutation.isPending ||
    reviewMutation.isPending ||
    finalizeMutation.isPending ||
    deleteMutation.isPending

  const handleCalculate = () => {
    if (!activePeriod) return
    if (activePeriod.status === 'REVIEWED_BY_HC') {
      setRecalculateError(null)
      setIsRecalculateConfirmOpen(true)
      return
    }
    calculateMutation.mutate(activePeriod.id)
  }

  const handleConfirmRecalculate = async () => {
    if (!activePeriod) return
    setRecalculateError(null)
    try {
      await calculateMutation.mutateAsync(activePeriod.id)
      setIsRecalculateConfirmOpen(false)
    } catch (err) {
      setRecalculateError(getPayrollErrorMessage(err, t('toast.calculated.failedFallback')))
    }
  }

  const handleReview = () => {
    if (!activePeriod) return
    reviewMutation.mutate(activePeriod.id)
  }

  const handleConfirmFinalize = async () => {
    if (!activePeriod) return
    setFinalizeError(null)
    try {
      await finalizeMutation.mutateAsync(activePeriod.id)
      setIsFinalizeConfirmOpen(false)
    } catch (err) {
      setFinalizeError(getPayrollErrorMessage(err, t('toast.finalized.failedFallback')))
    }
  }

  const handleConfirmDelete = async () => {
    if (!activePeriod) return
    const targetId = activePeriod.id
    setDeleteError(null)
    try {
      await deleteMutation.mutateAsync(targetId)
      setIsDeleteConfirmOpen(false)
      if (selectedPeriodId === targetId) {
        setSelectedPeriodId('')
      }
    } catch (err) {
      setDeleteError(getPayrollErrorMessage(err, t('toast.deleted.failedFallback')))
    }
  }

  const handleDownloadPdf = async (payslip: PayslipDetail) => {
    setDownloadingPayslipId(payslip.id)
    try {
      await downloadPdfMutation.mutateAsync({
        scope: 'period',
        periodId: payslip.payroll_period_id,
        payslipId: payslip.id,
      })
    } catch {
      // error toast handled by mutation
    } finally {
      setDownloadingPayslipId(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              {t('console.badge')}
            </Badge>
            <Badge variant="outline">{t('console.taxBadge')}</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {t('console.title')}
            </h1>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsGuideOpen(true)}
              className="pointer-coarse:min-h-11 text-muted-foreground hover:text-foreground"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              {t('console.guideTrigger')}
            </Button>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{t('console.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            onClick={() => {
              void periodsQuery.refetch()
              if (effectivePeriodId) {
                void detailQuery.refetch()
              }
            }}
            disabled={periodsQuery.isFetching || detailQuery.isFetching}
          >
            <RefreshCw
              className={cn(
                'h-4 w-4',
                (periodsQuery.isFetching || detailQuery.isFetching) && 'animate-spin',
              )}
              aria-hidden="true"
            />
            {t('console.refresh')}
          </Button>
          <Button onClick={() => setIsCreateOpen(true)}>
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            {t('console.createPeriod')}
          </Button>
        </div>
      </div>

      {periodsQuery.isLoading ? (
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          <Skeleton className="h-80 w-full rounded-lg" />
          <div className="space-y-4">
            <Skeleton className="h-40 w-full rounded-lg" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </div>
            <Skeleton className="h-72 w-full rounded-lg" />
          </div>
        </div>
      ) : periodsQuery.isError ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {t('console.loadError.title')}
                </p>
                <p className="text-sm text-muted-foreground">
                  {getPayrollErrorMessage(periodsQuery.error, t('console.loadError.fallback'))}
                </p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="pointer-coarse:min-h-11"
              onClick={() => void periodsQuery.refetch()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('console.actions.retry')}
            </Button>
          </CardContent>
        </Card>
      ) : periods.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-foreground">{t('console.empty.title')}</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              {t('console.empty.description')}
            </p>
            <Button className="mt-5" onClick={() => setIsCreateOpen(true)}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              {t('console.empty.cta')}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          {/* mobile period dropdown */}
          <div className="space-y-1.5 lg:hidden">
            <Label htmlFor="mobile-payroll-period">{t('console.periodSelect.title')}</Label>
            <Select
              id="mobile-payroll-period"
              aria-label={t('console.periodSelect.aria')}
              value={effectivePeriodId ?? ''}
              onChange={(e) => {
                setSelectedPeriodId(e.target.value)
                setSearchQuery('')
              }}
            >
              {periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {t('console.periodSelect.option', {
                    period: formatPeriodLabel(period.period_month, period.period_year),
                    status: getPayrollStatusLabel(t, period.status),
                  })}
                </option>
              ))}
            </Select>
          </div>

          {/* desktop period sidebar */}
          <aside className="hidden lg:block">
            <Card className="sticky top-22 overflow-hidden">
              <CardHeader className="border-b border-border pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle as="h2" className="text-sm">{t('console.sidebar.title')}</CardTitle>
                  <Badge variant="secondary">{periods.length}</Badge>
                </div>
                <CardDescription className="text-xs">
                  {t('console.sidebar.description')}
                </CardDescription>
              </CardHeader>
              <CardContent className="max-h-[65dvh] divide-y divide-border overflow-y-auto p-0">
                {periods.map((period) => {
                  const isActive = period.id === effectivePeriodId
                  return (
                    <button
                      key={period.id}
                      type="button"
                      onClick={() => {
                        setSelectedPeriodId(period.id)
                        setSearchQuery('')
                      }}
                      className={cn(
                        'flex w-full cursor-pointer flex-col gap-1.5 px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
                        isActive ? 'bg-primary/10' : 'bg-card hover:bg-accent/50',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {formatPeriodLabel(period.period_month, period.period_year)}
                        </span>
                        <Badge
                          variant={getPayrollStatusBadgeVariant(period.status)}
                          className="px-1.5 py-0 text-xs"
                        >
                          {getPayrollStatusLabel(t, period.status)}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>{t('console.sidebar.netThp')}</span>
                        <span className="font-medium text-foreground tabular-nums">
                          {formatIDR(period.total_net)}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </CardContent>
            </Card>
          </aside>

          {/* active period workspace */}
          <div className="min-w-0 space-y-6">
            {activePeriod ? (
              <>
                <Card>
                  <CardHeader className="gap-4">
                    <div className="flex flex-col justify-between gap-4 xl:flex-row xl:items-start">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-xl font-bold tracking-tight text-foreground">
                            {formatPeriodLabel(
                              activePeriod.period_month,
                              activePeriod.period_year,
                            )}
                          </h2>
                          <Badge variant={getPayrollStatusBadgeVariant(activePeriod.status)}>
                            {getPayrollStatusLabel(t, activePeriod.status)}
                          </Badge>
                          {activePeriod.status === 'FINALIZED' ? (
                            <Badge variant="outline">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              {t('console.active.immutable')}
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {activePeriod.status === 'FINALIZED' && activePeriod.finalized_at
                            ? t('console.active.finalizedOn', {
                                date: formatPayrollWibDateTime(activePeriod.finalized_at),
                              })
                            : t('console.active.createdOn', {
                                date: formatPayrollWibDateTime(activePeriod.created_at),
                              })}
                        </p>
                      </div>

                      <div className="flex flex-col items-start gap-1.5 xl:items-end">
                        <div className="flex flex-wrap items-center gap-2">
                          {allowedActions?.canCalculate ? (
                            <Button
                              onClick={handleCalculate}
                              disabled={isAnyActionPending}
                            >
                              {calculateMutation.isPending ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  {t('console.actions.calculating')}
                                </>
                              ) : (
                                <>
                                  <Calculator className="h-4 w-4" aria-hidden="true" />
                                  {t('console.actions.calculate')}
                                </>
                              )}
                            </Button>
                          ) : null}

                          {allowedActions?.canRecalculate ? (
                            <Button
                              variant="outline"
                              onClick={handleCalculate}
                              disabled={isAnyActionPending}
                            >
                              {calculateMutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              ) : (
                                <Calculator className="h-4 w-4" aria-hidden="true" />
                              )}
                              {t('console.actions.recalculate')}
                            </Button>
                          ) : null}

                          {allowedActions?.canMarkReviewed ? (
                            <Button onClick={handleReview} disabled={isAnyActionPending}>
                              {reviewMutation.isPending ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  {t('console.actions.updating')}
                                </>
                              ) : (
                                <>
                                  <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                                  {t('console.actions.markReviewed')}
                                </>
                              )}
                            </Button>
                          ) : null}

                          {allowedActions?.canFinalize ? (
                            <Button
                              onClick={() => {
                                setFinalizeError(null)
                                setIsFinalizeConfirmOpen(true)
                              }}
                              disabled={isAnyActionPending || payslips.length === 0}
                            >
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              {t('console.actions.finalize')}
                            </Button>
                          ) : null}

                          {allowedActions?.canDeleteDraft ? (
                            <Button
                              variant="outline"
                              onClick={() => {
                                setDeleteError(null)
                                setIsDeleteConfirmOpen(true)
                              }}
                              disabled={isAnyActionPending}
                              className="border-destructive/40 text-destructive-text hover:bg-destructive/10 hover:text-destructive-text"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                              {t('console.actions.deleteDraft')}
                            </Button>
                          ) : null}
                        </div>

                        {allowedActions?.canFinalize &&
                        !detailQuery.isLoading &&
                        !detailQuery.isError &&
                        payslips.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            {t('console.finalizeDisabledHint')}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <PayrollStatusStepper
                      status={activePeriod.status}
                      hint={
                        Object.hasOwn(PAYROLL_NEXT_STEP_KEYS, activePeriod.status)
                          ? t(PAYROLL_NEXT_STEP_KEYS[activePeriod.status])
                          : undefined
                      }
                    />
                  </CardHeader>
                </Card>

                {/* 4 aggregate financial summary cards */}
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle as="h2" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        {t('console.summary.employees.label')}
                      </CardTitle>
                      <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </CardHeader>
                    <CardContent>
                      {detailQuery.isLoading ? (
                        <Skeleton className="h-8 w-16" />
                      ) : (
                        <p className="text-2xl font-bold text-foreground tabular-nums">
                          {payslips.length}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t('console.summary.employees.hint')}
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle as="h2" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        {t('console.summary.gross.label')}
                      </CardTitle>
                      <Wallet className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </CardHeader>
                    <CardContent>
                      {detailQuery.isLoading ? (
                        <Skeleton className="h-7 w-32" />
                      ) : (
                        <p className="text-xl font-bold text-foreground tabular-nums">
                          {formatIDR(activePeriod.total_gross)}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t('console.summary.gross.hint')}
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle as="h2" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        {t('console.summary.deductions.label')}
                      </CardTitle>
                      <AlertTriangle
                        className="h-4 w-4 text-muted-foreground"
                        aria-hidden="true"
                      />
                    </CardHeader>
                    <CardContent>
                      {detailQuery.isLoading ? (
                        <Skeleton className="h-7 w-32" />
                      ) : (
                        <p className="text-xl font-bold text-destructive-text tabular-nums">
                          {formatIDR(totalDeductions)}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t('console.summary.deductions.hint')}
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle as="h2" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        {t('console.summary.net.label')}
                      </CardTitle>
                      <Banknote className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </CardHeader>
                    <CardContent>
                      {detailQuery.isLoading ? (
                        <Skeleton className="h-7 w-32" />
                      ) : (
                        <p className="text-xl font-bold text-foreground tabular-nums">
                          {formatIDR(activePeriod.total_net)}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t('console.summary.net.hint')}
                      </p>
                    </CardContent>
                  </Card>
                </div>

                {/* employee payslips table */}
                <Card>
                  <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <CardTitle as="h2" className="text-base">{t('console.payslips.title')}</CardTitle>
                      <CardDescription>{t('console.payslips.description')}</CardDescription>
                    </div>

                    {payslips.length > 0 ? (
                      <div className="relative w-full shrink-0 sm:w-72">
                        <Search
                          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <Input
                          aria-label={t('console.payslips.searchAria')}
                          placeholder={t('console.payslips.searchPlaceholder')}
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="pr-9 pl-9"
                        />
                        {searchQuery ? (
                          <button
                            type="button"
                            onClick={() => setSearchQuery('')}
                            aria-label={t('console.payslips.clearSearch')}
                            className="absolute top-1/2 right-1.5 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </CardHeader>

                  <CardContent>
                    {detailQuery.isLoading ? (
                      <div className="space-y-3">
                        {Array.from({ length: 5 }).map((_, index) => (
                          <Skeleton key={index} className="h-12 w-full" />
                        ))}
                      </div>
                    ) : detailQuery.isError ? (
                      <div className="flex flex-col items-start justify-between gap-4 rounded-md border border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center">
                        <div className="flex items-start gap-3">
                          <AlertCircle
                            className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text"
                            aria-hidden="true"
                          />
                          <div>
                            <p className="text-sm font-semibold text-foreground">
                              {t('console.payslips.loadError.title')}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {getPayrollErrorMessage(
                                detailQuery.error,
                                t('console.payslips.loadError.fallback'),
                              )}
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="pointer-coarse:min-h-11"
                          onClick={() => void detailQuery.refetch()}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('console.actions.retry')}
                        </Button>
                      </div>
                    ) : payslips.length === 0 ? (
                      <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border py-12 text-center">
                        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                          <Inbox className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <p className="text-sm font-semibold text-foreground">
                          {activePeriod.status === 'DRAFT'
                            ? t('console.payslips.empty.draftTitle')
                            : t('console.payslips.empty.otherTitle')}
                        </p>
                        <p className="mt-1 max-w-md text-xs text-muted-foreground">
                          {activePeriod.status === 'DRAFT'
                            ? t('console.payslips.empty.draftDescription')
                            : t('console.payslips.empty.otherDescription')}
                        </p>
                        {allowedActions?.canCalculate ? (
                          <Button
                            size="sm"
                            className="mt-4 pointer-coarse:min-h-11"
                            onClick={handleCalculate}
                            disabled={isAnyActionPending}
                          >
                            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('console.actions.calculate')}
                          </Button>
                        ) : null}
                      </div>
                    ) : filteredPayslips.length === 0 ? (
                      <div className="rounded-md border border-dashed border-border py-10 text-center">
                        <p className="text-sm font-medium text-foreground">
                          {t('console.payslips.noMatch.title')}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t('console.payslips.noMatch.description', { query: searchQuery })}
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="mt-3 pointer-coarse:min-h-11"
                          onClick={() => setSearchQuery('')}
                        >
                          {t('console.payslips.clearSearch')}
                        </Button>
                      </div>
                    ) : (
                      <Table stickyHeader aria-label={t('console.payslips.tableAria')}>
                        <TableHeader sticky>
                          <TableRow>
                            <TableHead>{t('console.payslips.columns.employee')}</TableHead>
                            <TableHead className="hidden md:table-cell">
                              {t('console.payslips.columns.ptkp')}
                            </TableHead>
                            <TableHead className="hidden text-right md:table-cell">
                              {t('console.payslips.columns.basicSalary')}
                            </TableHead>
                            <TableHead className="hidden text-right md:table-cell">
                              {t('console.payslips.columns.allowance')}
                            </TableHead>
                            <TableHead className="hidden text-right md:table-cell">
                              {t('console.payslips.columns.alpha')}
                            </TableHead>
                            <TableHead className="hidden text-right md:table-cell">
                              {t('console.payslips.columns.bpjsKes')}
                            </TableHead>
                            <TableHead className="hidden text-right md:table-cell">
                              {t('console.payslips.columns.bpjsTk')}
                            </TableHead>
                            <TableHead className="hidden text-right md:table-cell">
                              {t('console.payslips.columns.pph21')}
                            </TableHead>
                            <TableHead className="text-right">
                              {t('console.payslips.columns.takeHomePay')}
                            </TableHead>
                            <TableHead className="text-right">
                              {t('console.payslips.columns.actions')}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredPayslips.map((ps) => {
                            const isDownloadingThis = downloadingPayslipId === ps.id
                            return (
                              <TableRow key={ps.id}>
                                <TableCell className="whitespace-nowrap">
                                  <div className="font-medium text-foreground">
                                    {ps.employee_name}
                                  </div>
                                  <div className="text-xs text-muted-foreground">
                                    {ps.employee_nik}
                                    {ps.department_name ? ` · ${ps.department_name}` : ''}
                                  </div>
                                </TableCell>
                                <TableCell className="hidden whitespace-nowrap md:table-cell">
                                  <Badge variant="outline">{ps.ptkp_status || 'TK/0'}</Badge>
                                </TableCell>
                                <TableCell className="hidden whitespace-nowrap text-right tabular-nums md:table-cell">
                                  {formatIDR(ps.basic_salary)}
                                </TableCell>
                                <TableCell className="hidden whitespace-nowrap text-right tabular-nums md:table-cell">
                                  {formatIDR(ps.allowance)}
                                </TableCell>
                                <TableCell className="hidden whitespace-nowrap text-right tabular-nums md:table-cell">
                                  <div
                                    className={cn(
                                      ps.alpha_cut > 0
                                        ? 'font-medium text-destructive-text'
                                        : 'text-muted-foreground',
                                    )}
                                  >
                                    {ps.alpha_cut > 0 ? `-${formatIDR(ps.alpha_cut)}` : formatIDR(0)}
                                  </div>
                                  {ps.alpha_count > 0 ? (
                                    <div className="text-xs text-muted-foreground">
                                      {t('console.payslips.alphaDays', {
                                        alpha: ps.alpha_count,
                                        working: ps.working_days,
                                      })}
                                    </div>
                                  ) : null}
                                </TableCell>
                                <TableCell className="hidden whitespace-nowrap text-right text-muted-foreground tabular-nums md:table-cell">
                                  -{formatIDR(ps.bpjs_kes_cut)}
                                </TableCell>
                                <TableCell className="hidden whitespace-nowrap text-right text-muted-foreground tabular-nums md:table-cell">
                                  -{formatIDR(ps.bpjs_tk_cut)}
                                </TableCell>
                                <TableCell className="hidden whitespace-nowrap text-right text-muted-foreground tabular-nums md:table-cell">
                                  -{formatIDR(ps.pph21_ter_cut)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right font-semibold text-foreground tabular-nums">
                                  {formatIDR(ps.take_home_pay)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    <IconButton
                                      label={t('console.payslips.viewDetails')}
                                      aria-label={t('console.payslips.viewDetailsAria', {
                                        name: ps.employee_name,
                                      })}
                                      onClick={() => setInspectedPayslip(ps)}
                                      icon={<Eye aria-hidden="true" />}
                                    />
                                    {allowedActions?.canDownloadPdf ? (
                                      <IconButton
                                        label={t('console.payslips.downloadPdf')}
                                        aria-label={t('console.payslips.downloadPdfAria', {
                                          name: ps.employee_name,
                                        })}
                                        disabled={isDownloadingThis}
                                        onClick={() => {
                                          void handleDownloadPdf(ps)
                                        }}
                                        icon={
                                          isDownloadingThis ? (
                                            <Loader2 className="animate-spin" aria-hidden="true" />
                                          ) : (
                                            <Download aria-hidden="true" />
                                          )
                                        }
                                      />
                                    ) : null}
                                  </div>
                                </TableCell>
                              </TableRow>
                            )
                          })}
                        </TableBody>
                        <TableFooter>
                          <TableRow>
                            <TableCell className="whitespace-nowrap font-semibold text-foreground">
                              {t('console.payslips.totalsLabel', { count: filteredPayslips.length })}
                            </TableCell>
                            <TableCell className="hidden md:table-cell" />
                            <TableCell className="hidden whitespace-nowrap text-right tabular-nums md:table-cell">
                              {formatIDR(filteredTotals.basicSalary)}
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap text-right tabular-nums md:table-cell">
                              {formatIDR(filteredTotals.allowance)}
                            </TableCell>
                            <TableCell
                              className={cn(
                                'hidden whitespace-nowrap text-right tabular-nums md:table-cell',
                                filteredTotals.alphaCut > 0
                                  ? 'text-destructive-text'
                                  : 'text-muted-foreground',
                              )}
                            >
                              {filteredTotals.alphaCut > 0
                                ? `-${formatIDR(filteredTotals.alphaCut)}`
                                : formatIDR(0)}
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap text-right text-muted-foreground tabular-nums md:table-cell">
                              -{formatIDR(filteredTotals.bpjsKes)}
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap text-right text-muted-foreground tabular-nums md:table-cell">
                              -{formatIDR(filteredTotals.bpjsTk)}
                            </TableCell>
                            <TableCell className="hidden whitespace-nowrap text-right text-muted-foreground tabular-nums md:table-cell">
                              -{formatIDR(filteredTotals.pph21)}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right font-semibold text-foreground tabular-nums">
                              {formatIDR(filteredTotals.takeHomePay)}
                            </TableCell>
                            <TableCell />
                          </TableRow>
                        </TableFooter>
                      </Table>
                    )}
                  </CardContent>
                </Card>
              </>
            ) : null}
          </div>
        </div>
      )}

      <CreatePeriodDialog
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
        onCreated={(created) => {
          setSelectedPeriodId(created.id)
        }}
      />

      <PayrollGuideDialog open={isGuideOpen} onOpenChange={setIsGuideOpen} />

      <PayslipBreakdownDialog
        payslip={inspectedPayslip}
        open={inspectedPayslip !== null}
        onOpenChange={(open) => {
          if (!open) setInspectedPayslip(null)
        }}
        periodMonth={activePeriod?.period_month}
        periodYear={activePeriod?.period_year}
        periodStatus={activePeriod?.status}
        onDownloadPdf={(ps) => {
          void handleDownloadPdf(ps)
        }}
        isDownloadingPdf={
          inspectedPayslip !== null && downloadingPayslipId === inspectedPayslip.id
        }
      />

      {/* finalize immutable confirmation dialog */}
      <Dialog
        open={isFinalizeConfirmOpen}
        onOpenChange={(open) => {
          setIsFinalizeConfirmOpen(open)
          if (!open) setFinalizeError(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-warning/15 text-warning">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <DialogTitle>{t('console.finalizeDialog.title')}</DialogTitle>
            <DialogDescription>
              <Trans
                t={t}
                i18nKey="console.finalizeDialog.description"
                values={{ period: activePeriodLabel }}
                components={{ period: <span className="font-semibold text-foreground" /> }}
              />
            </DialogDescription>
          </DialogHeader>

          {finalizeError ? <InlineAlert>{finalizeError}</InlineAlert> : null}

          {activePeriod ? (
            <div className="space-y-2 rounded-md border border-border bg-muted/50 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  {t('console.finalizeDialog.employees')}
                </span>
                <span className="font-semibold text-foreground tabular-nums">
                  {payslips.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">
                  {t('console.finalizeDialog.totalGross')}
                </span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatIDR(activePeriod.total_gross)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t('console.finalizeDialog.totalNet')}</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatIDR(activePeriod.total_net)}
                </span>
              </div>
              <p className="border-t border-border pt-2 text-muted-foreground">
                {t('console.finalizeDialog.pdfNote')}
              </p>
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsFinalizeConfirmOpen(false)}
              disabled={finalizeMutation.isPending}
            >
              {t('console.finalizeDialog.cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => {
                void handleConfirmFinalize()
              }}
              disabled={finalizeMutation.isPending}
            >
              {finalizeMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('console.finalizeDialog.pending')}
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  {t('console.finalizeDialog.confirm')}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* delete draft confirmation dialog */}
      <Dialog
        open={isDeleteConfirmOpen}
        onOpenChange={(open) => {
          setIsDeleteConfirmOpen(open)
          if (!open) setDeleteError(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('console.deleteDialog.title')}</DialogTitle>
            <DialogDescription>
              <Trans
                t={t}
                i18nKey="console.deleteDialog.description"
                values={{ period: activePeriodLabel }}
                components={{ period: <span className="font-semibold text-foreground" /> }}
              />
            </DialogDescription>
          </DialogHeader>

          {deleteError ? <InlineAlert>{deleteError}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsDeleteConfirmOpen(false)}
              disabled={deleteMutation.isPending}
            >
              {t('console.deleteDialog.keep')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                void handleConfirmDelete()
              }}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('console.deleteDialog.pending')}
                </>
              ) : (
                t('console.deleteDialog.confirm')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* recalculate confirmation when period is already reviewed by HC */}
      <Dialog
        open={isRecalculateConfirmOpen}
        onOpenChange={(open) => {
          setIsRecalculateConfirmOpen(open)
          if (!open) setRecalculateError(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('console.recalculateDialog.title')}</DialogTitle>
            <DialogDescription>
              <Trans
                t={t}
                i18nKey="console.recalculateDialog.description"
                values={{ period: activePeriodLabel }}
                components={{ period: <span className="font-semibold text-foreground" /> }}
              />
            </DialogDescription>
          </DialogHeader>

          {recalculateError ? <InlineAlert>{recalculateError}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsRecalculateConfirmOpen(false)}
              disabled={calculateMutation.isPending}
            >
              {t('console.recalculateDialog.cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => {
                void handleConfirmRecalculate()
              }}
              disabled={calculateMutation.isPending}
            >
              {calculateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('console.recalculateDialog.pending')}
                </>
              ) : (
                <>
                  <Calculator className="h-4 w-4" aria-hidden="true" />
                  {t('console.recalculateDialog.confirm')}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
