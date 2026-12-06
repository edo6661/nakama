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
} from 'lucide-react'
import { useMemo, useState } from 'react'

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
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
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
import {
  PAYROLL_GUIDE_COPY,
  PAYROLL_NEXT_STEP_HINTS,
} from '@/features/payroll/constants/payrollGuide'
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

  const isAnyActionPending =
    calculateMutation.isPending ||
    reviewMutation.isPending ||
    finalizeMutation.isPending ||
    deleteMutation.isPending

  const handleCalculate = () => {
    if (!activePeriod) return
    calculateMutation.mutate(activePeriod.id)
  }

  const handleReview = () => {
    if (!activePeriod) return
    reviewMutation.mutate(activePeriod.id)
  }

  const handleConfirmFinalize = async () => {
    if (!activePeriod) return
    try {
      await finalizeMutation.mutateAsync(activePeriod.id)
      setIsFinalizeConfirmOpen(false)
    } catch {
      // error toast handled by mutation
    }
  }

  const handleConfirmDelete = async () => {
    if (!activePeriod) return
    const targetId = activePeriod.id
    try {
      await deleteMutation.mutateAsync(targetId)
      setIsDeleteConfirmOpen(false)
      if (selectedPeriodId === targetId) {
        setSelectedPeriodId('')
      }
    } catch {
      // error toast handled by mutation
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
              HC Payroll Console
            </Badge>
            <Badge variant="outline">PPh 21 TER &amp; BPJS Cap</Badge>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Monthly Payroll Management
            </h1>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setIsGuideOpen(true)}
              className="text-muted-foreground hover:text-foreground"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              {PAYROLL_GUIDE_COPY.triggerLabel}
            </Button>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Run monthly payroll calculations, review statutory deductions, lock finalized runs,
            and publish PDF payslips to employees.
          </p>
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
            Refresh
          </Button>
          <Button onClick={() => setIsCreateOpen(true)}>
            <CalendarPlus className="h-4 w-4" aria-hidden="true" />
            Create Period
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
                className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Unable to load payroll periods
                </p>
                <p className="text-sm text-muted-foreground">
                  {getPayrollErrorMessage(
                    periodsQuery.error,
                    'Failed to retrieve payroll periods from the server.',
                  )}
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => void periodsQuery.refetch()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : periods.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-foreground">No payroll periods yet</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              Create your first monthly payroll period to compute employee salaries, Alpha
              deductions, BPJS contributions, and PPh 21 TER.
            </p>
            <Button className="mt-5" onClick={() => setIsCreateOpen(true)}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              Create Payroll Period
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
          {/* mobile period dropdown */}
          <div className="lg:hidden">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">Select Payroll Period</CardTitle>
              </CardHeader>
              <CardContent>
                <Select
                  aria-label="Select payroll period"
                  value={effectivePeriodId ?? ''}
                  onChange={(e) => {
                    setSelectedPeriodId(e.target.value)
                    setSearchQuery('')
                  }}
                >
                  {periods.map((period) => (
                    <option key={period.id} value={period.id}>
                      {formatPeriodLabel(period.period_month, period.period_year)} —{' '}
                      {getPayrollStatusLabel(period.status)}
                    </option>
                  ))}
                </Select>
              </CardContent>
            </Card>
          </div>

          {/* desktop period sidebar */}
          <aside className="hidden lg:block">
            <Card className="sticky top-22">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm">Payroll Periods</CardTitle>
                  <Badge variant="secondary">{periods.length}</Badge>
                </div>
                <CardDescription className="text-xs">
                  Select a month to inspect or run payroll.
                </CardDescription>
              </CardHeader>
              <CardContent className="max-h-[65dvh] space-y-2 overflow-y-auto px-3 pb-3">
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
                        'flex w-full flex-col gap-1.5 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                        isActive
                          ? 'border-primary bg-primary/10'
                          : 'border-border bg-card hover:bg-accent/50',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {formatPeriodLabel(period.period_month, period.period_year)}
                        </span>
                        <Badge
                          variant={getPayrollStatusBadgeVariant(period.status)}
                          className="px-1.5 py-0 text-[10px]"
                        >
                          {getPayrollStatusLabel(period.status)}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Net THP</span>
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
                            {getPayrollStatusLabel(activePeriod.status)}
                          </Badge>
                          {activePeriod.status === 'FINALIZED' ? (
                            <Badge variant="outline">
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              Immutable Snapshot
                            </Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {activePeriod.status === 'FINALIZED' && activePeriod.finalized_at
                            ? `Finalized and locked on ${formatPayrollWibDateTime(activePeriod.finalized_at)}.`
                            : `Created on ${formatPayrollWibDateTime(activePeriod.created_at)}.`}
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
                                  Calculating...
                                </>
                              ) : (
                                <>
                                  <Calculator className="h-4 w-4" aria-hidden="true" />
                                  Calculate Payroll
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
                              Recalculate
                            </Button>
                          ) : null}

                          {allowedActions?.canMarkReviewed ? (
                            <Button onClick={handleReview} disabled={isAnyActionPending}>
                              {reviewMutation.isPending ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  Updating...
                                </>
                              ) : (
                                <>
                                  <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                                  Mark Reviewed by HC
                                </>
                              )}
                            </Button>
                          ) : null}

                          {allowedActions?.canFinalize ? (
                            <Button
                              onClick={() => setIsFinalizeConfirmOpen(true)}
                              disabled={isAnyActionPending || payslips.length === 0}
                            >
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              Finalize &amp; Publish PDFs
                            </Button>
                          ) : null}

                          {allowedActions?.canDeleteDraft ? (
                            <Button
                              variant="outline"
                              onClick={() => setIsDeleteConfirmOpen(true)}
                              disabled={isAnyActionPending}
                              className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                              Delete Draft
                            </Button>
                          ) : null}
                        </div>

                        {allowedActions?.canFinalize &&
                        !detailQuery.isLoading &&
                        !detailQuery.isError &&
                        payslips.length === 0 ? (
                          <p className="text-xs text-muted-foreground">
                            {PAYROLL_GUIDE_COPY.finalizeDisabledHint}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <PayrollStatusStepper
                      status={activePeriod.status}
                      hint={PAYROLL_NEXT_STEP_HINTS[activePeriod.status]}
                    />
                  </CardHeader>
                </Card>

                {/* 4 aggregate financial summary cards */}
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Calculated Employees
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
                        Active employees included in run
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Total Gross Earnings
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
                        Basic salary + fixed allowances
                      </p>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        Total Deductions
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
                        <p className="text-xl font-bold text-destructive tabular-nums">
                          {formatIDR(totalDeductions)}
                        </p>
                      )}
                      <p className="mt-1 text-xs text-muted-foreground">
                        Alpha + BPJS + PPh 21 TER
                      </p>
                    </CardContent>
                  </Card>

                  <Card className="border-primary/30 bg-primary/5">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle className="text-xs font-medium uppercase tracking-wider text-primary">
                        Total Net THP
                      </CardTitle>
                      <Banknote className="h-4 w-4 text-primary" aria-hidden="true" />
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
                        Total net payout to disburse
                      </p>
                    </CardContent>
                  </Card>
                </div>

                {/* employee payslips table */}
                <Card>
                  <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div>
                      <CardTitle className="text-base">Employee Payslip Breakdown</CardTitle>
                      <CardDescription>
                        Review individual salary components, Alpha deductions, BPJS employee
                        contributions, PPh 21 TER, and net Take-Home Pay.
                      </CardDescription>
                    </div>

                    {payslips.length > 0 ? (
                      <div className="relative w-full sm:w-64">
                        <Search
                          className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <Input
                          aria-label="Filter employees by name or NIK"
                          placeholder="Search name or NIK..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="pl-9"
                        />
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
                            className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
                            aria-hidden="true"
                          />
                          <div>
                            <p className="text-sm font-semibold text-foreground">
                              Unable to load period payslips
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {getPayrollErrorMessage(
                                detailQuery.error,
                                'Failed to fetch payslips for this payroll period.',
                              )}
                            </p>
                          </div>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void detailQuery.refetch()}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Retry
                        </Button>
                      </div>
                    ) : payslips.length === 0 ? (
                      <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border py-12 text-center">
                        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                          <Inbox className="h-5 w-5" aria-hidden="true" />
                        </div>
                        <p className="text-sm font-semibold text-foreground">
                          {activePeriod.status === 'DRAFT'
                            ? 'Payroll has not been calculated yet'
                            : 'No employee payslips found for this period'}
                        </p>
                        <p className="mt-1 max-w-md text-xs text-muted-foreground">
                          {activePeriod.status === 'DRAFT'
                            ? 'Click "Calculate Payroll" to compute working days, Alpha deductions, BPJS caps, and PPh 21 TER for all active employees.'
                            : 'Ensure active employees have joined on or before the end of this period and have valid salary configurations.'}
                        </p>
                        {allowedActions?.canCalculate ? (
                          <Button
                            size="sm"
                            className="mt-4"
                            onClick={handleCalculate}
                            disabled={isAnyActionPending}
                          >
                            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                            Calculate Payroll
                          </Button>
                        ) : null}
                      </div>
                    ) : filteredPayslips.length === 0 ? (
                      <div className="rounded-md border border-dashed border-border py-10 text-center">
                        <p className="text-sm font-medium text-foreground">
                          No matching employees
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          No payslips match &ldquo;{searchQuery}&rdquo;.
                        </p>
                      </div>
                    ) : (
                      <Table aria-label="Employee payslips breakdown">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Employee</TableHead>
                            <TableHead>PTKP</TableHead>
                            <TableHead className="text-right">Basic Salary</TableHead>
                            <TableHead className="text-right">Allowance</TableHead>
                            <TableHead className="text-right">Alpha</TableHead>
                            <TableHead className="text-right">BPJS Kes</TableHead>
                            <TableHead className="text-right">BPJS TK</TableHead>
                            <TableHead className="text-right">PPh 21 TER</TableHead>
                            <TableHead className="text-right">Take-Home Pay</TableHead>
                            <TableHead className="text-right">Actions</TableHead>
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
                                <TableCell className="whitespace-nowrap">
                                  <Badge variant="outline">{ps.ptkp_status || 'TK/0'}</Badge>
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right tabular-nums">
                                  {formatIDR(ps.basic_salary)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right tabular-nums">
                                  {formatIDR(ps.allowance)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right tabular-nums">
                                  <div
                                    className={cn(
                                      ps.alpha_cut > 0
                                        ? 'font-medium text-destructive'
                                        : 'text-muted-foreground',
                                    )}
                                  >
                                    {ps.alpha_cut > 0 ? `-${formatIDR(ps.alpha_cut)}` : formatIDR(0)}
                                  </div>
                                  {ps.alpha_count > 0 ? (
                                    <div className="text-[11px] text-muted-foreground">
                                      {ps.alpha_count}d / {ps.working_days}d
                                    </div>
                                  ) : null}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right text-muted-foreground tabular-nums">
                                  -{formatIDR(ps.bpjs_kes_cut)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right text-muted-foreground tabular-nums">
                                  -{formatIDR(ps.bpjs_tk_cut)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right text-muted-foreground tabular-nums">
                                  -{formatIDR(ps.pph21_ter_cut)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right font-semibold text-foreground tabular-nums">
                                  {formatIDR(ps.take_home_pay)}
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right">
                                  <div className="inline-flex items-center justify-end gap-1">
                                    <IconButton
                                      label="View details"
                                      aria-label={`View payslip details for ${ps.employee_name}`}
                                      onClick={() => setInspectedPayslip(ps)}
                                      icon={<Eye aria-hidden="true" />}
                                    />
                                    {allowedActions?.canDownloadPdf ? (
                                      <IconButton
                                        label="Download PDF"
                                        aria-label={`Download payslip PDF for ${ps.employee_name}`}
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
      <Dialog open={isFinalizeConfirmOpen} onOpenChange={setIsFinalizeConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-warning/15 text-warning">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </div>
            <DialogTitle>Finalize &amp; Publish Payslips?</DialogTitle>
            <DialogDescription>
              This action permanently locks payroll figures for{' '}
              <span className="font-semibold text-foreground">
                {activePeriod
                  ? formatPeriodLabel(activePeriod.period_month, activePeriod.period_year)
                  : 'this period'}
              </span>
              . Once finalized, figures become immutable and cannot be recalculated or deleted.
            </DialogDescription>
          </DialogHeader>

          {activePeriod ? (
            <div className="space-y-2 rounded-md border border-border bg-muted/50 p-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Employees</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {payslips.length}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Total Gross</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatIDR(activePeriod.total_gross)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Total Net Take-Home Pay</span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatIDR(activePeriod.total_net)}
                </span>
              </div>
              <p className="border-t border-border pt-2 text-muted-foreground">
                PDF payslips will be generated, stored in Cloudflare R2, and published to each
                employee&apos;s self-service portal.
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
              Cancel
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
                  Finalizing &amp; Generating PDFs...
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Confirm Finalize
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* delete draft confirmation dialog */}
      <Dialog open={isDeleteConfirmOpen} onOpenChange={setIsDeleteConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Payroll Draft</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete{' '}
              <span className="font-semibold text-foreground">
                {activePeriod
                  ? formatPeriodLabel(activePeriod.period_month, activePeriod.period_year)
                  : 'this period'}
              </span>
              ? Any unfinalized payslip calculations for this period will be permanently deleted.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsDeleteConfirmOpen(false)}
              disabled={deleteMutation.isPending}
            >
              Keep Period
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
                  Deleting...
                </>
              ) : (
                'Confirm Delete'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
