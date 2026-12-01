import type { BadgeProps } from '@/components/ui/badge'
import type { PayrollStatus, PayslipDetail } from '@/features/payroll/types/payroll.types'

const MONTH_LABELS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

export const PAYROLL_MONTH_OPTIONS = MONTH_LABELS.map((label, index) => ({
  value: index + 1,
  label,
}))

export function formatIDR(amount: number | null | undefined): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(safe)
}

export function formatPeriodLabel(month: number | undefined, year: number | undefined): string {
  if (!month || !year || month < 1 || month > 12) {
    return 'Unknown Period'
  }
  return `${MONTH_LABELS[month - 1]} ${year}`
}

export function getCurrentWibMonthYear(): { month: number; year: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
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
  if (!isoDate) {
    return '—'
  }
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  const formatted = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
  return `${formatted} WIB`
}

export function getPayrollStatusLabel(status: PayrollStatus | string): string {
  switch (status) {
    case 'DRAFT':
      return 'Draft'
    case 'CALCULATED':
      return 'Calculated'
    case 'REVIEWED_BY_HC':
      return 'Reviewed by HC'
    case 'FINALIZED':
      return 'Finalized'
    default:
      return status
  }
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

export function getPayslipTotals(payslip: PayslipDetail): {
  grossEarnings: number
  totalDeductions: number
} {
  const grossEarnings = payslip.basic_salary + payslip.allowance
  const totalDeductions =
    payslip.alpha_cut + payslip.bpjs_kes_cut + payslip.bpjs_tk_cut + payslip.pph21_ter_cut
  return { grossEarnings, totalDeductions }
}
