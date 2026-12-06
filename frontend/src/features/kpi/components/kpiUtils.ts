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

export type KpiPerformanceCategory =
  | 'Exceeds Expectations'
  | 'Meets Expectations'
  | 'Needs Improvement'
  | 'Below Expectations'

export const KPI_PERFORMANCE_CATEGORIES: ReadonlyArray<{
  label: KpiPerformanceCategory
  threshold: string
}> = [
  { label: 'Exceeds Expectations', threshold: '≥ 90' },
  { label: 'Meets Expectations', threshold: '≥ 75' },
  { label: 'Needs Improvement', threshold: '≥ 60' },
  { label: 'Below Expectations', threshold: '< 60' },
]

export interface AddTargetStateInput {
  hasEmployee: boolean
  isLoading: boolean
  isSelf: boolean
  remainingWeight: number
  isError: boolean
}

export interface AddTargetState {
  disabled: boolean
  reason: string | null
}

// mirrors backend authorizeManagerOrHC and 100% quarterly weight cap for UI hints
export function getAddTargetState({
  hasEmployee,
  isLoading,
  isSelf,
  remainingWeight,
  isError,
}: AddTargetStateInput): AddTargetState {
  if (isLoading) {
    return { disabled: true, reason: null }
  }
  if (!hasEmployee) {
    return { disabled: true, reason: 'Select an employee first.' }
  }
  if (isSelf) {
    return {
      disabled: true,
      reason: "You can't manage your own KPI targets. Your direct manager or HC sets them.",
    }
  }
  if (remainingWeight <= 0) {
    return {
      disabled: true,
      reason: 'Weight budget is fully allocated (100%). Edit or delete an existing target to free weight.',
    }
  }
  if (isError) {
    return {
      disabled: true,
      reason: "Couldn't load KPI data. Retry to continue.",
    }
  }
  return {
    disabled: false,
    reason: `${remainingWeight}% weight available.`,
  }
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
