import { useId, useState, type ReactNode } from 'react'
import { Calculator, ChevronDown, Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'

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
  deduction: 'text-destructive-text',
  total: 'text-foreground font-bold',
}

function FormulaRow({ step, label, lines, result, tone }: FormulaRowProps) {
  return (
    <li className="grid gap-1.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4">
      <div className="flex min-w-0 gap-2.5">
        <span
          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground tabular-nums"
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
  const { t } = useTranslation('payroll')
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const v = getPayslipFormulaValues(payslip)
  const days = (count: number) => t('units.day', { count })

  const alphaLines: ReactNode[] =
    payslip.alpha_count === 0
      ? [t('formula.alpha.none')]
      : v.alphaPerDay === null
        ? [t('formula.alpha.unavailable')]
        : [
            t('formula.alpha.perDay', {
              salary: formatIDR(payslip.basic_salary),
              days: days(payslip.working_days),
              perDay: formatIDR(v.alphaPerDay),
            }),
            t(v.alphaCapped ? 'formula.alpha.totalCapped' : 'formula.alpha.total', {
              perDay: formatIDR(v.alphaPerDay),
              days: days(payslip.alpha_count),
            }),
          ]

  const kesRate = formatRatePercent(BPJS_RATES.kesEmployee)
  const kesLines: ReactNode[] =
    v.kesBasis === null
      ? [t('formula.kes.noBasis', { rate: kesRate, wage: formatIDR(v.fixedWage) })]
      : [
          t('formula.kes.basis', { rate: kesRate, basis: formatIDR(v.kesBasis) }),
          v.kesCapApplied
            ? t('formula.kes.capped', { wage: formatIDR(v.fixedWage) })
            : t('formula.kes.uncapped'),
        ]

  const jpRate = formatRatePercent(BPJS_RATES.jpEmployee)
  const tkLines: ReactNode[] = [
    t('formula.tk.jht', {
      rate: formatRatePercent(BPJS_RATES.jhtEmployee),
      wage: formatIDR(v.fixedWage),
      amount: formatIDR(v.jhtPart),
    }),
    v.jpBasis === null || v.jpPart === null
      ? t('formula.tk.jpNoBasis', { rate: jpRate, wage: formatIDR(v.fixedWage) })
      : t(v.jpCapApplied ? 'formula.tk.jpCapped' : 'formula.tk.jp', {
          rate: jpRate,
          basis: formatIDR(v.jpBasis),
          amount: formatIDR(v.jpPart),
        }),
  ]

  const taxLines: ReactNode[] = v.tax
    ? [
        t('formula.tax.base', {
          wage: formatIDR(v.fixedWage),
          alphaCut: formatIDR(payslip.alpha_cut),
          employerKes: formatIDR(v.tax.employerKes),
          kesRate: formatRatePercent(BPJS_RATES.kesEmployer),
          jkk: formatIDR(v.tax.jkk),
          jkkRate: formatRatePercent(BPJS_RATES.jkk),
          jkm: formatIDR(v.tax.jkm),
          jkmRate: formatRatePercent(BPJS_RATES.jkm),
          taxable: formatIDR(v.tax.taxableGross),
        }),
        t('formula.tax.category', {
          ptkp: payslip.ptkp_status ?? '—',
          category: v.tax.terCategory,
          rate: formatRatePercent(v.tax.terRate),
        }),
        t('formula.tax.floor', {
          taxable: formatIDR(v.tax.taxableGross),
          rate: formatRatePercent(v.tax.terRate),
        }),
      ]
    : [
        <span key="no-snapshot" className="inline-flex items-start gap-1.5 italic">
          <Info className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {t('formula.tax.noSnapshot')}
        </span>,
      ]

  const takeHomeLines: ReactNode[] = [
    `${formatIDR(v.fixedWage)} − ${formatIDR(payslip.alpha_cut)} − ${formatIDR(payslip.bpjs_kes_cut)} − ${formatIDR(payslip.bpjs_tk_cut)} − ${formatIDR(payslip.pph21_ter_cut)}`,
    t('formula.takeHome.line'),
  ]

  return (
    <div className="rounded-lg border border-border">
      <button
        type="button"
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-4 py-3 text-left text-sm font-semibold text-foreground transition-colors hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          {t('formula.title')}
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
              label={t('formula.workingDays.label')}
              lines={[t('formula.workingDays.line')]}
              result={days(payslip.working_days)}
              tone="neutral"
            />
            <FormulaRow
              step={2}
              label={t('formula.alpha.label', { days: days(payslip.alpha_count) })}
              lines={alphaLines}
              result={`-${formatIDR(payslip.alpha_cut)}`}
              tone="deduction"
            />
            <FormulaRow
              step={3}
              label={t('formula.kes.label')}
              lines={kesLines}
              result={`-${formatIDR(payslip.bpjs_kes_cut)}`}
              tone="deduction"
            />
            <FormulaRow
              step={4}
              label={t('formula.tk.label')}
              lines={tkLines}
              result={`-${formatIDR(payslip.bpjs_tk_cut)}`}
              tone="deduction"
            />
            <FormulaRow
              step={5}
              label={t('formula.tax.label')}
              lines={taxLines}
              result={`-${formatIDR(payslip.pph21_ter_cut)}`}
              tone="deduction"
            />
            <FormulaRow
              step={6}
              label={t('formula.takeHome.label')}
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
