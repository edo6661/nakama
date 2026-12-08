import { Building2, Download, FileText, Loader2, ShieldCheck, User } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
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
import { Separator } from '@/components/ui/separator'
import {
  formatIDR,
  formatPayrollWibDateTime,
  formatPeriodLabel,
  getPayrollStatusBadgeVariant,
  getPayrollStatusLabel,
  getPayslipTotals,
} from '@/features/payroll/components/payrollUtils'
import { PayslipFormulaDetails } from '@/features/payroll/components/PayslipFormulaDetails'
import type { PayslipDetail } from '@/features/payroll/types/payroll.types'

interface PayslipBreakdownDialogProps {
  payslip: PayslipDetail | null
  open: boolean
  onOpenChange: (open: boolean) => void
  periodMonth?: number
  periodYear?: number
  periodStatus?: string
  onDownloadPdf?: (payslip: PayslipDetail) => void
  isDownloadingPdf?: boolean
  // background refresh of the detail record while cached list data is shown
  isSyncing?: boolean
  syncError?: string | null
}

export function PayslipBreakdownDialog({
  payslip,
  open,
  onOpenChange,
  periodMonth,
  periodYear,
  periodStatus,
  onDownloadPdf,
  isDownloadingPdf = false,
  isSyncing = false,
  syncError = null,
}: PayslipBreakdownDialogProps) {
  const { t } = useTranslation('payroll')
  const resolvedMonth = payslip?.period_month ?? periodMonth
  const resolvedYear = payslip?.period_year ?? periodYear
  const resolvedStatus = payslip?.period_status ?? periodStatus ?? 'FINALIZED'
  const canDownload = Boolean(
    onDownloadPdf &&
      payslip &&
      (payslip.payslip_pdf_url || resolvedStatus === 'FINALIZED'),
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        {payslip ? (
          <>
            <DialogHeader>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={getPayrollStatusBadgeVariant(resolvedStatus)}>
                  {getPayrollStatusLabel(t, resolvedStatus)}
                </Badge>
                {resolvedMonth && resolvedYear ? (
                  <Badge variant="outline">
                    {formatPeriodLabel(resolvedMonth, resolvedYear)}
                  </Badge>
                ) : null}
                {payslip.ptkp_status ? (
                  <Badge variant="secondary">
                    {t('breakdown.ptkpBadge', { status: payslip.ptkp_status })}
                  </Badge>
                ) : null}
              </div>
              <DialogTitle className="mt-1">
                {t('breakdown.title', { name: payslip.employee_name })}
              </DialogTitle>
              <DialogDescription>
                {t('breakdown.subtitle', { nik: payslip.employee_nik })}
                {payslip.department_name || payslip.position_name
                  ? ` · ${[payslip.position_name, payslip.department_name].filter(Boolean).join(' · ')}`
                  : ''}
              </DialogDescription>
            </DialogHeader>

            {syncError ? (
              <InlineAlert title={t('breakdown.syncErrorTitle')}>{syncError}</InlineAlert>
            ) : isSyncing ? (
              <p
                role="status"
                className="flex items-center gap-1.5 text-xs text-muted-foreground"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                {t('breakdown.syncing')}
              </p>
            ) : null}

            <PayslipBreakdownContent
              payslip={payslip}
              resolvedStatus={resolvedStatus}
            />

            {canDownload ? (
              <p className="text-xs text-muted-foreground">{t('breakdown.pdfEnglishNote')}</p>
            ) : null}

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('breakdown.close')}
              </Button>
              {canDownload && onDownloadPdf ? (
                <Button
                  type="button"
                  disabled={isDownloadingPdf}
                  onClick={() => onDownloadPdf(payslip)}
                >
                  {isDownloadingPdf ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      {t('breakdown.openingPdf')}
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" aria-hidden="true" />
                      {t('breakdown.downloadPdf')}
                    </>
                  )}
                </Button>
              ) : null}
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function PayslipBreakdownContent({
  payslip,
  resolvedStatus,
}: {
  payslip: PayslipDetail
  resolvedStatus: string
}) {
  const { t } = useTranslation('payroll')
  const { grossEarnings, totalDeductions } = getPayslipTotals(payslip)

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3.5 text-xs sm:grid-cols-2">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            {t('breakdown.profile.title')}
          </div>
          <p className="text-muted-foreground">
            {t('breakdown.profile.workingDays')}{' '}
            <span className="font-medium text-foreground tabular-nums">
              {t('units.day', { count: payslip.working_days })}
            </span>
          </p>
          <p className="text-muted-foreground">
            {t('breakdown.profile.alphaDays')}{' '}
            <span className="font-medium text-foreground tabular-nums">
              {t('units.day', { count: payslip.alpha_count })}
            </span>
          </p>
          {payslip.npwp ? (
            <p className="text-muted-foreground">
              {t('breakdown.profile.npwp')}{' '}
              <span className="font-medium text-foreground">{payslip.npwp}</span>
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <Building2 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            {t('breakdown.disbursement.title')}
          </div>
          {payslip.company_name ? (
            <p className="text-muted-foreground">
              {t('breakdown.disbursement.company')}{' '}
              <span className="font-medium text-foreground">{payslip.company_name}</span>
            </p>
          ) : null}
          <p className="text-muted-foreground">
            {t('breakdown.disbursement.bankAccount')}{' '}
            <span className="font-medium text-foreground">
              {payslip.bank_name && payslip.bank_account_number
                ? `${payslip.bank_name} · ${payslip.bank_account_number}`
                : t('breakdown.disbursement.bankNotConfigured')}
            </span>
          </p>
          {resolvedStatus === 'FINALIZED' && payslip.finalized_at ? (
            <p className="text-muted-foreground">
              {t('breakdown.disbursement.finalized')}{' '}
              <span className="font-medium text-foreground">
                {formatPayrollWibDateTime(payslip.finalized_at)}
              </span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col justify-between rounded-lg border border-border p-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">
                {t('breakdown.earnings.title')}
              </h3>
              <Badge variant="success">{t('breakdown.earnings.badge')}</Badge>
            </div>
            <Separator />
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="min-w-0 text-muted-foreground">{t('breakdown.earnings.basicSalary')}</dt>
                <dd className="shrink-0 font-medium whitespace-nowrap text-foreground tabular-nums">
                  {formatIDR(payslip.basic_salary)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="min-w-0 text-muted-foreground">{t('breakdown.earnings.fixedAllowance')}</dt>
                <dd className="shrink-0 font-medium whitespace-nowrap text-foreground tabular-nums">
                  {formatIDR(payslip.allowance)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-4 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span className="text-foreground">{t('breakdown.earnings.total')}</span>
              <span className="shrink-0 whitespace-nowrap text-foreground tabular-nums">{formatIDR(grossEarnings)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-border p-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">
                {t('breakdown.deductions.title')}
              </h3>
              <Badge variant="outline">{t('breakdown.deductions.badge')}</Badge>
            </div>
            <Separator />
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="min-w-0 text-muted-foreground">
                  {t('breakdown.deductions.alpha', { days: payslip.alpha_count })}
                </dt>
                <dd className="shrink-0 font-medium whitespace-nowrap text-destructive-text tabular-nums">
                  -{formatIDR(payslip.alpha_cut)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="min-w-0 text-muted-foreground">{t('breakdown.deductions.bpjsKes')}</dt>
                <dd className="shrink-0 font-medium whitespace-nowrap text-destructive-text tabular-nums">
                  -{formatIDR(payslip.bpjs_kes_cut)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="min-w-0 text-muted-foreground">{t('breakdown.deductions.bpjsTk')}</dt>
                <dd className="shrink-0 font-medium whitespace-nowrap text-destructive-text tabular-nums">
                  -{formatIDR(payslip.bpjs_tk_cut)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="min-w-0 text-muted-foreground">{t('breakdown.deductions.pph21')}</dt>
                <dd className="shrink-0 font-medium whitespace-nowrap text-destructive-text tabular-nums">
                  -{formatIDR(payslip.pph21_ter_cut)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-4 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span className="text-foreground">{t('breakdown.deductions.total')}</span>
              <span className="shrink-0 whitespace-nowrap text-destructive-text tabular-nums">
                -{formatIDR(totalDeductions)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <PayslipFormulaDetails key={payslip.id} payslip={payslip} />

      <div className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-muted/40 p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">
              {t('breakdown.netPay.title')}
            </p>
            <p className="text-xs text-muted-foreground">{t('breakdown.netPay.description')}</p>
          </div>
        </div>
        <p className="shrink-0 text-xl font-bold tracking-tight whitespace-nowrap text-foreground tabular-nums sm:text-2xl">
          {formatIDR(payslip.take_home_pay)}
        </p>
      </div>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
        {t('breakdown.legalNote')}
      </p>
    </div>
  )
}
