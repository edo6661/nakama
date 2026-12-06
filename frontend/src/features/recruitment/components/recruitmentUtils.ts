import type { BadgeProps } from '@/components/ui/badge'
import type {
  ApplicantStage,
  ManpowerRequest,
  ManpowerRequestStatus,
} from '@/features/recruitment/types/recruitment.types'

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
  if (!isoDate) {
    return '-'
  }
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) {
    return '-'
  }
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

function toWibIsoDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026'
  const month = parts.find((p) => p.type === 'month')?.value ?? '01'
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${year}-${month}-${day}`
}

export function formatOnboardedRelativeDate(isoDate: string | null | undefined): string {
  if (!isoDate) {
    return '-'
  }
  const target = new Date(isoDate)
  if (Number.isNaN(target.getTime())) {
    return '-'
  }

  const todayMs = Date.parse(`${toWibIsoDate(new Date())}T00:00:00Z`)
  const targetMs = Date.parse(`${toWibIsoDate(target)}T00:00:00Z`)
  const diffDays = Math.max(0, Math.round((todayMs - targetMs) / (24 * 60 * 60 * 1000)))

  if (diffDays === 0) {
    return 'today'
  }
  if (diffDays === 1) {
    return 'yesterday'
  }
  if (diffDays < 30) {
    return `${diffDays} days ago`
  }
  return formatRecruitmentDate(isoDate)
}

export function getTodayIsoDateWib(): string {
  return toWibIsoDate(new Date())
}

export function getPlusDaysIsoDateWib(days: number): string {
  return toWibIsoDate(new Date(Date.now() + days * 24 * 60 * 60 * 1000))
}
