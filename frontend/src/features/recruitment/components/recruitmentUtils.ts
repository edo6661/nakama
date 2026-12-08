import type { ParseKeys, TFunction } from 'i18next'

import type { BadgeProps } from '@/components/ui/badge'
import type {
  ApplicantStage,
  ManpowerRequest,
  ManpowerRequestStatus,
} from '@/features/recruitment/types/recruitment.types'
import i18n from '@/i18n'
import {
  formatDate,
  formatRelativeDays,
  getWibDayDiff,
  parseDateValue,
  toWibIsoDateString,
} from '@/lib/format'

type RecruitmentKey = ParseKeys<'recruitment'>
export type RecruitmentTranslator = TFunction<'recruitment'>

const MANPOWER_STATUS_KEYS = {
  PENDING: 'status.pending',
  APPROVED: 'status.approved',
  REJECTED: 'status.rejected',
} as const satisfies Record<ManpowerRequestStatus, RecruitmentKey>

const APPLICANT_STAGE_KEYS = {
  APPLIED: 'stage.applied',
  SCREENING: 'stage.screening',
  INTERVIEW: 'stage.interview',
  OFFERING: 'stage.offering',
  HIRED: 'stage.hired',
  REJECTED: 'stage.rejected',
} as const satisfies Record<ApplicantStage, RecruitmentKey>

// lazy zod message so schema-level rules follow the active language at validation time
export function recruitmentZodMessage(
  key: Extract<RecruitmentKey, `validation.${string}`>,
  params?: Record<string, string | number>,
): { error: () => string } {
  return { error: () => i18n.t(key, { ns: 'recruitment', ...params }) }
}

// who can review a pending request, derived from the company policy and requester's manager
export function getManpowerPendingReviewerLabel(
  t: RecruitmentTranslator,
  item: Pick<ManpowerRequest, 'approval_policy' | 'requester_manager_name'>,
): string {
  if (item.approval_policy === 'HC_DEPARTMENT') {
    return t('reviewer.hcTeam')
  }
  if (item.requester_manager_name) {
    // preserve uppercase acronym if seeded manager name is "Sm"
    const reviewerName =
      item.requester_manager_name.trim().toUpperCase() === 'SM'
        ? 'SM'
        : item.requester_manager_name
    return t('reviewer.managerOrHc', { name: reviewerName })
  }
  return t('reviewer.hc')
}

// unknown backend enums fall back to the raw value instead of crashing
export function getManpowerStatusLabel(t: RecruitmentTranslator, status: string): string {
  const key = MANPOWER_STATUS_KEYS[status as ManpowerRequestStatus]
  return key ? t(key) : status
}

export function getManpowerStatusBadgeVariant(
  status: ManpowerRequestStatus,
): NonNullable<BadgeProps['variant']> {
  switch (status) {
    case 'PENDING':
      return 'warning'
    case 'APPROVED':
      return 'success'
    case 'REJECTED':
      return 'destructive'
    default:
      return 'outline'
  }
}

export function getApplicantStageLabel(t: RecruitmentTranslator, stage: string): string {
  const key = APPLICANT_STAGE_KEYS[stage as ApplicantStage]
  return key ? t(key) : stage
}

export function getApplicantStageBadgeVariant(
  stage: ApplicantStage,
): NonNullable<BadgeProps['variant']> {
  switch (stage) {
    case 'APPLIED':
      return 'secondary'
    case 'SCREENING':
      return 'outline'
    case 'INTERVIEW':
      return 'warning'
    case 'OFFERING':
      return 'default'
    case 'HIRED':
      return 'success'
    case 'REJECTED':
      return 'destructive'
    default:
      return 'outline'
  }
}

export function formatRecruitmentDate(isoDate: string | null | undefined): string {
  return formatDate(isoDate, { fallback: '-', day: 'numeric', englishLocale: 'en-US' })
}

export function formatOnboardedRelativeDate(isoDate: string | null | undefined): string {
  const target = parseDateValue(isoDate)
  if (!target) {
    return '-'
  }
  // onboarding never lies in the future; clock skew still reads as today
  const daysAgo = Math.max(0, -getWibDayDiff(target))
  if (daysAgo < 30) {
    return formatRelativeDays(-daysAgo)
  }
  return formatRecruitmentDate(isoDate)
}

export function getTodayIsoDateWib(): string {
  return toWibIsoDateString(new Date())
}

export function getPlusDaysIsoDateWib(days: number): string {
  return toWibIsoDateString(new Date(Date.now() + days * 24 * 60 * 60 * 1000))
}

// validates untrusted URLs before rendering links or validating careers inputs
export function toSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) {
    return null
  }
  const trimmed = raw.trim()
  if (!trimmed || /\s/.test(trimmed)) {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null
    }
    return parsed.toString()
  } catch {
    return null
  }
}
