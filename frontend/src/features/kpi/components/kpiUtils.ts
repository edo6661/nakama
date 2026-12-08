import type { ParseKeys, TFunction } from 'i18next'

import type { BadgeProps } from '@/components/ui/badge'
import type { KpiItem } from '@/features/kpi/types/kpi.types'
import { formatNumber, WIB_TIME_ZONE } from '@/lib/format'

export type KpiTranslator = TFunction<'kpi'>

type KpiKey = ParseKeys<'kpi'>

const KPI_QUARTER_KEYS = [
  { value: 1, key: 'quarters.q1' },
  { value: 2, key: 'quarters.q2' },
  { value: 3, key: 'quarters.q3' },
  { value: 4, key: 'quarters.q4' },
] as const satisfies ReadonlyArray<{ value: number; key: KpiKey }>

// built at render so labels follow the active language
export function getKpiQuarterOptions(t: KpiTranslator): Array<{ value: number; label: string }> {
  return KPI_QUARTER_KEYS.map((q) => ({ value: q.value, label: t(q.key) }))
}

// keeps the "Q{n} {year}" format in both languages
export function formatKpiPeriod(t: KpiTranslator, quarter: number, year: number): string {
  return t('period', { quarter, year })
}

export function getCurrentWibPeriod(): { quarter: number; year: number } {
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: WIB_TIME_ZONE,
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

// backend sends these english category strings; they stay the lookup keys
export type KpiPerformanceCategory =
  | 'Exceeds Expectations'
  | 'Meets Expectations'
  | 'Needs Improvement'
  | 'Below Expectations'
  | 'No Targets'

const KPI_CATEGORY_KEYS = {
  'Exceeds Expectations': 'categories.exceeds',
  'Meets Expectations': 'categories.meets',
  'Needs Improvement': 'categories.needsImprovement',
  'Below Expectations': 'categories.below',
  'No Targets': 'categories.noTargets',
} as const satisfies Record<KpiPerformanceCategory, KpiKey>

function isKpiPerformanceCategory(value: string): value is KpiPerformanceCategory {
  return Object.prototype.hasOwnProperty.call(KPI_CATEGORY_KEYS, value)
}

// unknown categories fall back to the raw backend value instead of crashing
export function getKpiCategoryLabel(
  t: KpiTranslator,
  category: string | null | undefined,
): string {
  if (!category) {
    return ''
  }
  return isKpiPerformanceCategory(category) ? t(KPI_CATEGORY_KEYS[category]) : category
}

export const KPI_PERFORMANCE_CATEGORIES: ReadonlyArray<{
  category: KpiPerformanceCategory
  threshold: string
}> = [
  { category: 'Exceeds Expectations', threshold: '≥ 90' },
  { category: 'Meets Expectations', threshold: '≥ 75' },
  { category: 'Needs Improvement', threshold: '≥ 60' },
  { category: 'Below Expectations', threshold: '< 60' },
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
export function getAddTargetState(
  { hasEmployee, isLoading, isSelf, remainingWeight, isError }: AddTargetStateInput,
  t: KpiTranslator,
): AddTargetState {
  if (isLoading) {
    return { disabled: true, reason: null }
  }
  if (!hasEmployee) {
    return { disabled: true, reason: t('addTarget.selectEmployee') }
  }
  if (isSelf) {
    return { disabled: true, reason: t('addTarget.self') }
  }
  if (remainingWeight <= 0) {
    return { disabled: true, reason: t('addTarget.fullyAllocated') }
  }
  if (isError) {
    return { disabled: true, reason: t('addTarget.loadFailed') }
  }
  return {
    disabled: false,
    reason: t('addTarget.available', { percent: formatNumber(remainingWeight) }),
  }
}

// score 0 without feedback means the manager has not reviewed the item yet
export function isKpiItemReviewed(item: Pick<KpiItem, 'score' | 'feedback'>): boolean {
  return item.score > 0 || Boolean(item.feedback?.trim())
}

export function hasAnyReviewedKpi(items: ReadonlyArray<Pick<KpiItem, 'score' | 'feedback'>>): boolean {
  return items.some(isKpiItemReviewed)
}

export function getKpiScoreCategory(score: number): KpiPerformanceCategory {
  if (score >= 90) return 'Exceeds Expectations'
  if (score >= 75) return 'Meets Expectations'
  if (score >= 60) return 'Needs Improvement'
  return 'Below Expectations'
}

export function getPerformanceBadgeVariant(
  category: string,
): NonNullable<BadgeProps['variant']> {
  switch (category) {
    case 'Exceeds Expectations':
      return 'success'
    case 'Meets Expectations':
      return 'outline'
    case 'Needs Improvement':
      return 'warning'
    case 'Below Expectations':
      return 'destructive'
    default:
      return 'secondary'
  }
}

// distinguishes Meets Expectations (outline + success border/text) from No Targets (secondary)
export function getPerformanceBadgeClassName(category: string): string | undefined {
  if (category === 'Meets Expectations') {
    return 'border-success/50 text-success'
  }
  return undefined
}

// locale decimal separator (85.50 / 85,50); formatNumber falls back to 0 on non-finite
export function formatWeightedScore(score: number): string {
  return formatNumber(score, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}
