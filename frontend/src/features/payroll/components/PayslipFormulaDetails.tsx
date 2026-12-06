import { useId, useState, type ReactNode } from 'react'
import { Calculator, ChevronDown, Info } from 'lucide-react'

import {
  BPJS_RATES,
  formatIDR,
  formatRatePercent,
  getPayslipFormulaValues,
} from '@/features/payroll/components/payrollUtils'
import type { PayslipDetail } from '@/features/payroll/types/payroll.types'
import { cn } from '@/lib/utils'

type ResultTone = 'neutral' | 'deduction' | 'total'

interface FormulaRowProps {
  step: number
  label: string
  lines: ReactNode[]
  result: string
  tone: ResultTone
}

const RESULT_TONE_CLASS: Record<ResultTone, string> = {
  neutral: 'text-foreground',
  deduction: 'text-destructive',
  total: 'text-primary',
}

function FormulaRow({ step, label, lines, result, tone }: FormulaRowProps) {
  return (
    <li className="grid gap-1.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4">
      <div className="flex min-w-0 gap-2.5">
        <span
          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground tabular-nums"
          aria-hidden="true"
        >
          {step}
        </span>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-foreground">{label}</p>
          {lines.map((line, index) => (
            <p key={index} className="text-xs break-words text-muted-foreground tabular-nums">
              {line}
            </p>
          ))}
        </div>
      </div>
      <p
        className={cn(
          'pl-7.5 text-sm font-semibold tabular-nums sm:pl-0 sm:text-right',
          RESULT_TONE_CLASS[tone],
        )}
      >
        {result}
      </p>
    </li>
  )
}

export function PayslipFormulaDetails({ payslip }: { payslip: PayslipDetail }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const v = getPayslipFormulaValues(payslip)
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

  const alphaLines: ReactNode[] =
    payslip.alpha_count === 0
      ? ['No unexcused absence in this period.']
      : v.alphaPerDay === null
        ? ['Working days unavailable for this payslip.']
        : [
            `${formatIDR(payslip.basic_salary)} ÷ ${days(payslip.working_days)} = ${formatIDR(v.alphaPerDay)} per day`,
            `${formatIDR(v.alphaPerDay)} × ${days(payslip.alpha_count)}${v.alphaCapped ? ', capped at 100% of basic salary' : ''}`,
          ]

  const kesLines: ReactNode[] =
    v.kesBasis === null
      ? [
          `${formatRatePercent(BPJS_RATES.kesEmployee)} × min(${formatIDR(v.fixedWage)}, BPJS Kesehatan wage cap)`,
        ]
      : [
          `${formatRatePercent(BPJS_RATES.kesEmployee)} × ${formatIDR(v.kesBasis)}`,
          v.kesCapApplied
            ? `Basis capped: basic + allowance ${formatIDR(v.fixedWage)} exceeds the BPJS Kesehatan wage cap`
            : 'Basis = basic + allowance (below the BPJS Kesehatan wage cap)',
        ]

  const tkLines: ReactNode[] = [
    `JHT ${formatRatePercent(BPJS_RATES.jhtEmployee)} × ${formatIDR(v.fixedWage)} = ${formatIDR(v.jhtPart)}`,
    v.jpBasis === null || v.jpPart === null
      ? `JP ${formatRatePercent(BPJS_RATES.jpEmployee)} × min(${formatIDR(v.fixedWage)}, JP wage cap)`
      : `JP ${formatRatePercent(BPJS_RATES.jpEmployee)} × ${formatIDR(v.jpBasis)} = ${formatIDR(v.jpPart)}${v.jpCapApplied ? ' (JP wage cap applied)' : ''}`,
  ]

  const taxLines: ReactNode[] = v.tax
    ? [
        `Taxable base = ${formatIDR(v.fixedWage)} − ${formatIDR(payslip.alpha_cut)} alpha + ${formatIDR(v.tax.employerKes)} employer BPJS Kesehatan ${formatRatePercent(BPJS_RATES.kesEmployer)} + ${formatIDR(v.tax.jkk)} JKK ${formatRatePercent(BPJS_RATES.jkk)} + ${formatIDR(v.tax.jkm)} JKM ${formatRatePercent(BPJS_RATES.jkm)} = ${formatIDR(v.tax.taxableGross)}`,
        `PTKP ${payslip.ptkp_status ?? '—'} → TER category ${v.tax.terCategory} → ${formatRatePercent(v.tax.terRate)}`,
        `floor(${formatIDR(v.tax.taxableGross)} × ${formatRatePercent(v.tax.terRate)})`,
      ]
    : [
        <span key="no-snapshot" className="inline-flex items-start gap-1.5 italic">
          <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Tax breakdown snapshot is not available for this payslip.
        </span>,
      ]

  const takeHomeLines: ReactNode[] = [
    `${formatIDR(v.fixedWage)} − ${formatIDR(payslip.alpha_cut)} − ${formatIDR(payslip.bpjs_kes_cut)} − ${formatIDR(payslip.bpjs_tk_cut)} − ${formatIDR(payslip.pph21_ter_cut)}`,
    'Gross − Alpha − BPJS Kesehatan − BPJS TK − PPh 21 TER (never below 0)',
  ]

  return (
    <div className="rounded-lg border border-border bg-card">
      <button
        type="button"
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-4 py-3 text-left text-sm font-semibold text-foreground transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-primary" aria-hidden="true" />
          Formula details
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 text-muted-foreground transition-transform motion-reduce:transition-none',
            open && 'rotate-180',
          )}
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div id={panelId} className="border-t border-border px-4 py-3">
          <ol className="divide-y divide-border">
            <FormulaRow
              step={1}
              label="Effective working days"
              lines={['Weekdays in the month (company work week) − company holidays']}
              result={days(payslip.working_days)}
              tone="neutral"
            />
            <FormulaRow
              step={2}
              label={`Alpha deduction (${days(payslip.alpha_count)})`}
              lines={alphaLines}
              result={`-${formatIDR(payslip.alpha_cut)}`}
              tone="deduction"
            />
            <FormulaRow
              step={3}
              label="BPJS Kesehatan (employee)"
              lines={kesLines}
              result={`-${formatIDR(payslip.bpjs_kes_cut)}`}
              tone="deduction"
            />
            <FormulaRow
              step={4}
              label="BPJS Ketenagakerjaan (employee)"
              lines={tkLines}
              result={`-${formatIDR(payslip.bpjs_tk_cut)}`}
              tone="deduction"
            />
            <FormulaRow
              step={5}
              label="PPh 21 TER (PP 58/2023)"
              lines={taxLines}
              result={`-${formatIDR(payslip.pph21_ter_cut)}`}
              tone="deduction"
            />
            <FormulaRow
              step={6}
              label="Net take-home pay"
              lines={takeHomeLines}
              result={formatIDR(payslip.take_home_pay)}
              tone="total"
            />
          </ol>
        </div>
      ) : null}
    </div>
  )
}
