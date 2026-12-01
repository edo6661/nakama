import type { BadgeProps } from '@/components/ui/badge'
import type { LeaveRequest, LeaveStatus } from '@/features/leave/types/leave.types'

const WIB_TIME_ZONE = 'Asia/Jakarta'

export const MAX_LEAVE_ATTACHMENT_BYTES = 5 * 1024 * 1024

export const ALLOWED_LEAVE_ATTACHMENT_TYPES: ReadonlyArray<string> = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]

export function getCurrentWibYear(): number {
  const yearStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
  }).format(new Date())
  return Number(yearStr) || new Date().getFullYear()
}

export function getTodayWibDateInput(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function getLeaveStatusBadgeVariant(
  status: LeaveStatus | string,
): NonNullable<BadgeProps['variant']> {
  switch (status.toUpperCase()) {
    case 'APPROVED':
      return 'success'
    case 'REJECTED':
      return 'destructive'
    case 'PENDING':
      return 'warning'
    case 'CANCELLED':
    default:
      return 'outline'
  }
}

export function formatLeaveDate(dateStr: string | null | undefined): string {
  if (!dateStr) {
    return '—'
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) {
    return dateStr
  }
  const [, year, month, day] = match
  const utcDate = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return utcDate.toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function formatLeaveDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) {
    return formatLeaveDate(startDate)
  }
  return `${formatLeaveDate(startDate)} – ${formatLeaveDate(endDate)}`
}

export function formatLeaveWibDateTime(value: string | null | undefined): string {
  if (!value) {
    return '—'
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return `${date.toLocaleString('en-GB', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })} WIB`
}

export function getPendingDaysByLeaveType(
  requests: ReadonlyArray<LeaveRequest>,
  periodYear: number,
): Record<string, number> {
  const map: Record<string, number> = {}
  for (const req of requests) {
    if (req.status !== 'PENDING') {
      continue
    }
    const reqYear = Number(req.start_date.slice(0, 4))
    if (reqYear !== periodYear) {
      continue
    }
    map[req.leave_type_id] = (map[req.leave_type_id] ?? 0) + req.total_days
  }
  return map
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}
