import {
  AlertCircle,
  Banknote,
  Calendar,
  Download,
  Eye,
  Inbox,
  Loader2,
  ReceiptText,
  RefreshCw,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { PayslipBreakdownDialog } from '@/features/payroll/components/PayslipBreakdownDialog'
import {
  formatIDR,
  formatPayrollWibDateTime,
  formatPeriodLabel,
  getPayrollStatusBadgeVariant,
  getPayrollStatusLabel,
  getPayslipTotals,
} from '@/features/payroll/components/payrollUtils'
import {
  getPayrollErrorMessage,
  useDownloadPayslipPdf,
  useMyPayslipDetailQuery,
  useMyPayslipsQuery,
} from '@/features/payroll/hooks/usePayroll'
import type { PayslipDetail } from '@/features/payroll/types/payroll.types'
import { cn } from '@/lib/utils'

export function MyPayslipsPage() {
  const { t } = useTranslation('payroll')
  const [selectedYear, setSelectedYear] = useState<string>('ALL')
  const [selectedPayslip, setSelectedPayslip] = useState<PayslipDetail | null>(null)
  const [downloadingId, setDownloadingId] = useState<string | null>(null)

  const payslipsQuery = useMyPayslipsQuery()
  const detailQuery = useMyPayslipDetailQuery(selectedPayslip?.id ?? null)
  const downloadPdfMutation = useDownloadPayslipPdf()

  const payslips = useMemo(() => payslipsQuery.data ?? [], [payslipsQuery.data])

  const yearOptions = useMemo(() => {
    const years = new Set<number>()
    for (const item of payslips) {
      if (item.period_year) {
        years.add(item.period_year)
      }
    }
    return Array.from(years).sort((a, b) => b - a)
  }, [payslips])

  const filteredPayslips = useMemo(() => {
    if (selectedYear === 'ALL') {
      return payslips
    }
    const targetYear = Number.parseInt(selectedYear, 10)
    return payslips.filter((item) => item.period_year === targetYear)
  }, [payslips, selectedYear])

  const latestPayslip = payslips[0] ?? null
  const activeDialogPayslip = detailQuery.data ?? selectedPayslip

  const handleDownloadPdf = async (payslip: PayslipDetail) => {
    setDownloadingId(payslip.id)
    try {
      await downloadPdfMutation.mutateAsync({
        scope: 'my',
        payslipId: payslip.id,
      })
    } catch {
      // error toast handled by mutation
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
              {t('myPayslips.badge')}
            </Badge>
            <Badge variant="outline">{t('myPayslips.finalizedBadge')}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('myPayslips.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('myPayslips.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {yearOptions.length > 0 ? (
            <div className="w-32">
              <Select
                aria-label={t('myPayslips.yearFilterAria')}
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
              >
                <option value="ALL">{t('myPayslips.allYears')}</option>
                {yearOptions.map((year) => (
                  <option key={year} value={String(year)}>
                    {year}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <Button
            variant="outline"
            onClick={() => {
              void payslipsQuery.refetch()
            }}
            disabled={payslipsQuery.isFetching}
          >
            <RefreshCw
              className={cn('h-4 w-4', payslipsQuery.isFetching && 'animate-spin')}
              aria-hidden="true"
            />
            {t('myPayslips.refresh')}
          </Button>
        </div>
      </div>

      {latestPayslip && !payslipsQuery.isLoading && !payslipsQuery.isError ? (
        <Card className="border-primary/30 bg-primary/5">
          <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Banknote className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                  {t('myPayslips.latest.label', {
                    period: formatPeriodLabel(latestPayslip.period_month, latestPayslip.period_year),
                  })}
                </p>
                <CardTitle className="mt-0.5 text-2xl font-bold text-foreground tabular-nums">
                  {formatIDR(latestPayslip.take_home_pay)}
                </CardTitle>
                <CardDescription className="text-xs">
                  {t('myPayslips.latest.description', {
                    date: formatPayrollWibDateTime(latestPayslip.finalized_at),
                  })}
                </CardDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedPayslip(latestPayslip)}
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                {t('myPayslips.latest.viewBreakdown')}
              </Button>
              <Button
                size="sm"
                disabled={downloadingId === latestPayslip.id}
                onClick={() => {
                  void handleDownloadPdf(latestPayslip)
                }}
              >
                {downloadingId === latestPayslip.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
                {t('myPayslips.card.downloadPdf')}
              </Button>
            </div>
          </CardHeader>
        </Card>
      ) : null}

      {payslipsQuery.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton key={idx} className="h-56 w-full rounded-lg" />
          ))}
        </div>
      ) : payslipsQuery.isError ? (
        <Card className="border-destructive/40 bg-destructive/5">
          <CardContent className="flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {t('myPayslips.loadError.title')}
                </p>
                <p className="text-sm text-muted-foreground">
                  {getPayrollErrorMessage(
                    payslipsQuery.error,
                    t('myPayslips.loadError.fallback'),
                  )}
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => void payslipsQuery.refetch()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('myPayslips.retry')}
            </Button>
          </CardContent>
        </Card>
      ) : filteredPayslips.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Inbox className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-semibold text-foreground">
              {t('myPayslips.empty.title')}
            </h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              {selectedYear === 'ALL'
                ? t('myPayslips.empty.all')
                : t('myPayslips.empty.year', { year: selectedYear })}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredPayslips.map((ps) => {
            const { grossEarnings, totalDeductions } = getPayslipTotals(ps)
            const isDownloadingThis = downloadingId === ps.id
            const status = ps.period_status ?? 'FINALIZED'

            return (
              <Card key={ps.id} className="flex flex-col justify-between">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
                        <Calendar className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <CardTitle className="text-base">
                          {formatPeriodLabel(ps.period_month, ps.period_year)}
                        </CardTitle>
                        <CardDescription className="text-xs">
                          {ps.position_name || t('myPayslips.card.fallbackPosition')}
                          {ps.department_name ? ` · ${ps.department_name}` : ''}
                        </CardDescription>
                      </div>
                    </div>

                    <Badge variant={getPayrollStatusBadgeVariant(status)}>
                      {getPayrollStatusLabel(t, status)}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-2.5 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {t('myPayslips.card.grossEarnings')}
                    </span>
                    <span className="font-medium text-foreground tabular-nums">
                      {formatIDR(grossEarnings)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {t('myPayslips.card.totalDeductions')}
                    </span>
                    <span className="font-medium text-destructive tabular-nums">
                      -{formatIDR(totalDeductions)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
                    <span className="font-semibold text-foreground">
                      {t('myPayslips.card.takeHomePay')}
                    </span>
                    <span className="text-base font-bold text-foreground tabular-nums">
                      {formatIDR(ps.take_home_pay)}
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {t('myPayslips.card.published', {
                      date: formatPayrollWibDateTime(ps.finalized_at),
                    })}
                  </p>
                </CardContent>

                <CardFooter className="gap-2 border-t border-border pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="flex-1"
                    onClick={() => setSelectedPayslip(ps)}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('myPayslips.card.details')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="flex-1"
                    disabled={isDownloadingThis}
                    onClick={() => {
                      void handleDownloadPdf(ps)
                    }}
                  >
                    {isDownloadingThis ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        {t('myPayslips.card.opening')}
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('myPayslips.card.downloadPdf')}
                      </>
                    )}
                  </Button>
                </CardFooter>
              </Card>
            )
          })}
        </div>
      )}

      <PayslipBreakdownDialog
        payslip={activeDialogPayslip}
        open={selectedPayslip !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedPayslip(null)
        }}
        onDownloadPdf={(ps) => {
          void handleDownloadPdf(ps)
        }}
        isDownloadingPdf={
          activeDialogPayslip !== null && downloadingId === activeDialogPayslip.id
        }
      />
    </div>
  )
}
