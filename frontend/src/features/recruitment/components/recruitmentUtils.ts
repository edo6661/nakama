import type { BadgeProps } from '@/components/ui/badge'
import type {
  ApplicantStage,
  ManpowerRequest,
  ManpowerRequestStatus,
} from '@/features/recruitment/types/recruitment.types'
import {
  formatDate,
  formatRelativeDays,
  getWibDayDiff,
  parseDateValue,
  toWibIsoDateString,
} from '@/lib/format'

// who can review a pending request, derived from the company policy and requester's manager
export function getManpowerPendingReviewerLabel(
  item: Pick<ManpowerRequest, 'approval_policy' | 'requester_manager_name'>,
): string {
  if (item.approval_policy === 'HC_DEPARTMENT') {
    return 'Awaiting review by HC team'
  }
  if (item.requester_manager_name) {
    return `Awaiting review by ${item.requester_manager_name} or HC`
  }
  return 'Awaiting review by HC'
}

export function getManpowerStatusLabel(status: ManpowerRequestStatus): string {
  switch (status) {
    case 'PENDING':
      return 'Pending'
    case 'APPROVED':
      return 'Approved'
    case 'REJECTED':
      return 'Rejected'
    default:
      return status
  }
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

export function getApplicantStageLabel(stage: ApplicantStage): string {
  switch (stage) {
    case 'APPLIED':
      return 'Applied'
    case 'SCREENING':
      return 'Screening'
    case 'INTERVIEW':
      return 'Interview'
    case 'OFFERING':
      return 'Offering'
    case 'HIRED':
      return 'Hired'
    case 'REJECTED':
      return 'Rejected'
    default:
      return stage
  }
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
