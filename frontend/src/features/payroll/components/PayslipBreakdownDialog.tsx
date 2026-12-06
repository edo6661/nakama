import { Building2, Download, FileText, Loader2, ShieldCheck, User } from 'lucide-react'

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
}: PayslipBreakdownDialogProps) {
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
                  {getPayrollStatusLabel(resolvedStatus)}
                </Badge>
                {resolvedMonth && resolvedYear ? (
                  <Badge variant="outline">
                    {formatPeriodLabel(resolvedMonth, resolvedYear)}
                  </Badge>
                ) : null}
                {payslip.ptkp_status ? (
                  <Badge variant="secondary">PTKP {payslip.ptkp_status}</Badge>
                ) : null}
              </div>
              <DialogTitle className="mt-1">
                Payslip Breakdown — {payslip.employee_name}
              </DialogTitle>
              <DialogDescription>
                NIK {payslip.employee_nik}
                {payslip.department_name || payslip.position_name
                  ? ` · ${[payslip.position_name, payslip.department_name].filter(Boolean).join(' · ')}`
                  : ''}
              </DialogDescription>
            </DialogHeader>

            <PayslipBreakdownContent
              payslip={payslip}
              resolvedStatus={resolvedStatus}
            />

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Close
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
                      Opening PDF...
                    </>
                  ) : (
                    <>
                      <Download className="h-4 w-4" aria-hidden="true" />
                      Download PDF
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
  const { grossEarnings, totalDeductions } = getPayslipTotals(payslip)

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-lg border border-border bg-muted/40 p-3.5 text-xs sm:grid-cols-2">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <User className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Attendance &amp; Tax Profile
          </div>
          <p className="text-muted-foreground">
            Effective Working Days:{' '}
            <span className="font-medium text-foreground tabular-nums">
              {payslip.working_days} days
            </span>
          </p>
          <p className="text-muted-foreground">
            Unexcused Absence (Alpha):{' '}
            <span className="font-medium text-foreground tabular-nums">
              {payslip.alpha_count} {payslip.alpha_count === 1 ? 'day' : 'days'}
            </span>
          </p>
          {payslip.npwp ? (
            <p className="text-muted-foreground">
              NPWP: <span className="font-medium text-foreground">{payslip.npwp}</span>
            </p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <Building2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Disbursement &amp; Status
          </div>
          {payslip.company_name ? (
            <p className="text-muted-foreground">
              Company:{' '}
              <span className="font-medium text-foreground">{payslip.company_name}</span>
            </p>
          ) : null}
          <p className="text-muted-foreground">
            Bank Account:{' '}
            <span className="font-medium text-foreground">
              {payslip.bank_name && payslip.bank_account_number
                ? `${payslip.bank_name} · ${payslip.bank_account_number}`
                : 'Not configured'}
            </span>
          </p>
          {resolvedStatus === 'FINALIZED' && payslip.finalized_at ? (
            <p className="text-muted-foreground">
              Finalized:{' '}
              <span className="font-medium text-foreground">
                {formatPayrollWibDateTime(payslip.finalized_at)}
              </span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Earnings</h3>
              <Badge variant="success">Income</Badge>
            </div>
            <Separator />
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Basic Salary</dt>
                <dd className="font-medium text-foreground tabular-nums">
                  {formatIDR(payslip.basic_salary)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Fixed Allowance</dt>
                <dd className="font-medium text-foreground tabular-nums">
                  {formatIDR(payslip.allowance)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-4 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span className="text-foreground">Total Gross Earnings</span>
              <span className="text-foreground tabular-nums">{formatIDR(grossEarnings)}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Deductions</h3>
              <Badge variant="outline">Statutory &amp; Alpha</Badge>
            </div>
            <Separator />
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">
                  Alpha Deduction ({payslip.alpha_count}d)
                </dt>
                <dd className="font-medium text-destructive tabular-nums">
                  -{formatIDR(payslip.alpha_cut)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">BPJS Kesehatan (1%)</dt>
                <dd className="font-medium text-destructive tabular-nums">
                  -{formatIDR(payslip.bpjs_kes_cut)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">BPJS TK (JHT 2% + JP 1%)</dt>
                <dd className="font-medium text-destructive tabular-nums">
                  -{formatIDR(payslip.bpjs_tk_cut)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">PPh 21 TER (PP 58/2023)</dt>
                <dd className="font-medium text-destructive tabular-nums">
                  -{formatIDR(payslip.pph21_ter_cut)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-4 border-t border-border pt-3">
            <div className="flex items-center justify-between gap-2 text-sm font-semibold">
              <span className="text-foreground">Total Deductions</span>
              <span className="text-destructive tabular-nums">
                -{formatIDR(totalDeductions)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <PayslipFormulaDetails key={payslip.id} payslip={payslip} />

      <div className="flex flex-col justify-between gap-3 rounded-lg border border-primary/30 bg-primary/10 p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <FileText className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">
              Net Take-Home Pay
            </p>
            <p className="text-xs text-muted-foreground">
              Gross earnings minus Alpha, BPJS employee shares, and PPh 21 TER withholding.
            </p>
          </div>
        </div>
        <p className="text-xl font-bold tracking-tight text-foreground tabular-nums sm:text-2xl">
          {formatIDR(payslip.take_home_pay)}
        </p>
      </div>

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
        Calculated under Perpres 64/2020 (BPJS Kesehatan), PP 45/2015 (BPJS JP), and PP 58/2023
        (PPh 21 TER). Open Formula details for the exact bases used.
      </p>
    </div>
  )
}
