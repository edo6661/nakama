import type { BadgeProps } from '@/components/ui/badge'

export const KPI_QUARTERS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 1, label: 'Q1 (Jan - Mar)' },
  { value: 2, label: 'Q2 (Apr - Jun)' },
  { value: 3, label: 'Q3 (Jul - Sep)' },
  { value: 4, label: 'Q4 (Oct - Dec)' },
]

export function getCurrentWibPeriod(): { quarter: number; year: number } {
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(now)

  const yearPart = parts.find((p) => p.type === 'year')?.value
  const monthPart = parts.find((p) => p.type === 'month')?.value
  const year = yearPart ? Number(yearPart) : now.getFullYear()
  const month = monthPart ? Number(monthPart) : now.getMonth() + 1
  const quarter = Math.floor((month - 1) / 3) + 1

  return { quarter, year }
}

export function getPerformanceBadgeVariant(
  category: string,
): NonNullable<BadgeProps['variant']> {
  switch (category) {
    case 'Exceeds Expectations':
      return 'success'
    case 'Meets Expectations':
      return 'default'
    case 'Needs Improvement':
      return 'warning'
    case 'Below Expectations':
      return 'destructive'
    default:
      return 'secondary'
  }
}

export function formatWeightedScore(score: number): string {
  return Number.isFinite(score) ? score.toFixed(2) : '0.00'
}
