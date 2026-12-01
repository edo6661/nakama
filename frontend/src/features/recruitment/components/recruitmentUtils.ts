import type { BadgeProps } from '@/components/ui/badge'
import type {
  ApplicantStage,
  ManpowerRequestStatus,
} from '@/features/recruitment/types/recruitment.types'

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
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

export function getTodayIsoDateWib(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026'
  const month = parts.find((p) => p.type === 'month')?.value ?? '01'
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${year}-${month}-${day}`
}

export function getPlusDaysIsoDateWib(days: number): string {
  const target = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(target)

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026'
  const month = parts.find((p) => p.type === 'month')?.value ?? '01'
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${year}-${month}-${day}`
}
