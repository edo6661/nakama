import type { BadgeProps } from '@/components/ui/badge'
import type { PayrollStatus, PayslipDetail } from '@/features/payroll/types/payroll.types'
import i18n from '@/i18n'
import {
  formatDateTime,
  formatMonthYear,
  getMonthOptions,
  WIB_TIME_ZONE,
} from '@/lib/format'
import { formatIDR } from '@/lib/money'

export { formatIDR }

export function getPayrollMonthOptions(): Array<{ value: number; label: string }> {
  return getMonthOptions()
}

export function formatPeriodLabel(month: number | undefined, year: number | undefined): string {
  return formatMonthYear(month, year, { fallback: i18n.t('payroll:period.unknown') })
}

export function getCurrentWibMonthYear(): { month: number; year: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date())

  const monthPart = parts.find((p) => p.type === 'month')?.value
  const yearPart = parts.find((p) => p.type === 'year')?.value

  return {
    month: monthPart ? Number.parseInt(monthPart, 10) : new Date().getMonth() + 1,
    year: yearPart ? Number.parseInt(yearPart, 10) : new Date().getFullYear(),
  }
}

export function formatPayrollWibDateTime(isoDate: string | null | undefined): string {
  return formatDateTime(isoDate, { includeZone: true, day: 'numeric', englishLocale: 'en-US' })
}

// backend enum → i18n key (payroll namespace)
export const PAYROLL_STATUS_KEYS = {
  DRAFT: 'status.draft',
  CALCULATED: 'status.calculated',
  REVIEWED_BY_HC: 'status.reviewedByHc',
  FINALIZED: 'status.finalized',
} as const

type PayrollStatusKey = (typeof PAYROLL_STATUS_KEYS)[PayrollStatus]

// unknown enums fall back to the raw value instead of crashing
export function getPayrollStatusLabel(
  t: (key: PayrollStatusKey) => string,
  status: PayrollStatus | string,
): string {
  return Object.hasOwn(PAYROLL_STATUS_KEYS, status)
    ? t(PAYROLL_STATUS_KEYS[status as PayrollStatus])
    : status
}

export function getPayrollStatusBadgeVariant(
  status: PayrollStatus | string,
): NonNullable<BadgeProps['variant']> {
  switch (status) {
    case 'DRAFT':
      return 'secondary'
    case 'CALCULATED':
      return 'warning'
    case 'REVIEWED_BY_HC':
      return 'default'
    case 'FINALIZED':
      return 'success'
    default:
      return 'outline'
  }
}

export interface PayrollAllowedActions {
  canCalculate: boolean
  canRecalculate: boolean
  canMarkReviewed: boolean
  canFinalize: boolean
  canDeleteDraft: boolean
  canDownloadPdf: boolean
}

// mirrors backend transition guards so ui only offers actions that can succeed
export function getAllowedActions(status: PayrollStatus | string): PayrollAllowedActions {
  return {
    canCalculate: status === 'DRAFT',
    canRecalculate: status === 'CALCULATED' || status === 'REVIEWED_BY_HC',
    canMarkReviewed: status === 'CALCULATED',
    canFinalize: status === 'REVIEWED_BY_HC',
    canDeleteDraft: status === 'DRAFT',
    canDownloadPdf: status === 'FINALIZED',
  }
}

export function getPayslipTotals(payslip: PayslipDetail): {
  grossEarnings: number
  totalDeductions: number
} {
  const grossEarnings = payslip.basic_salary + payslip.allowance
  const totalDeductions =
    payslip.alpha_cut + payslip.bpjs_kes_cut + payslip.bpjs_tk_cut + payslip.pph21_ter_cut
  return { grossEarnings, totalDeductions }
}

// statutory rates (mirror backend domain/payroll.go) used only to label formulas; amounts come from the slip
export const BPJS_RATES = {
  kesEmployee: 0.01,
  kesEmployer: 0.04,
  jhtEmployee: 0.02,
  jpEmployee: 0.01,
  jkk: 0.0024,
  jkm: 0.003,
} as const

export function formatRatePercent(fraction: number): string {
  return `${Number((fraction * 100).toFixed(2))}%`
}

export interface PayslipTaxBreakdown {
  taxableGross: number
  terCategory: string
  terRate: number
  employerKes: number
  jkk: number
  jkm: number
}

export interface PayslipFormulaValues {
  fixedWage: number
  alphaPerDay: number | null
  alphaCapped: boolean
  kesBasis: number | null
  kesCapApplied: boolean
  jhtPart: number
  jpBasis: number | null
  jpCapApplied: boolean
  jpPart: number | null
  // null when the slip predates the snapshot; never recompute tax from today's ptkp/ter table
  tax: PayslipTaxBreakdown | null
}

export function getPayslipFormulaValues(payslip: PayslipDetail): PayslipFormulaValues {
  const fixedWage = payslip.basic_salary + payslip.allowance
  const alphaPerDay = payslip.working_days > 0 ? payslip.basic_salary / payslip.working_days : null
  const alphaCapped =
    alphaPerDay !== null &&
    payslip.alpha_count > 0 &&
    alphaPerDay * payslip.alpha_count > payslip.basic_salary
  const kesBasis = payslip.bpjs_kes_basis
  const jpBasis = payslip.bpjs_jp_basis

  const tax: PayslipTaxBreakdown | null =
    payslip.taxable_gross !== null &&
    payslip.ter_category !== null &&
    payslip.ter_rate !== null &&
    kesBasis !== null
      ? {
          taxableGross: payslip.taxable_gross,
          terCategory: payslip.ter_category,
          terRate: payslip.ter_rate,
          employerKes: kesBasis * BPJS_RATES.kesEmployer,
          jkk: fixedWage * BPJS_RATES.jkk,
          jkm: fixedWage * BPJS_RATES.jkm,
        }
      : null

  return {
    fixedWage,
    alphaPerDay,
    alphaCapped,
    kesBasis,
    kesCapApplied: kesBasis !== null && kesBasis < fixedWage,
    jhtPart: fixedWage * BPJS_RATES.jhtEmployee,
    jpBasis,
    jpCapApplied: jpBasis !== null && jpBasis < fixedWage,
    jpPart: jpBasis !== null ? jpBasis * BPJS_RATES.jpEmployee : null,
    tax,
  }
}
