import type { ParseKeys, TFunction } from 'i18next'

import type { BadgeProps } from '@/components/ui/badge'
import type { LeaveRequest, LeaveStatus } from '@/features/leave/types/leave.types'
import { formatDate, formatDateTime, toWibIsoDateString, WIB_TIME_ZONE } from '@/lib/format'

export type CommonTranslator = TFunction<'common'>

const LEAVE_STATUS_KEYS = {
  PENDING: 'status.pending',
  APPROVED: 'status.approved',
  REJECTED: 'status.rejected',
  CANCELLED: 'status.cancelled',
} as const satisfies Record<LeaveStatus, ParseKeys<'common'>>

// unknown backend enums fall back to the raw value instead of crashing
export function getLeaveStatusLabel(t: CommonTranslator, status: string): string {
  const key = LEAVE_STATUS_KEYS[status.toUpperCase() as LeaveStatus]
  return key ? t(key) : status
}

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
  return toWibIsoDateString(new Date())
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
  return formatDate(dateStr)
}

export function formatLeaveDateRange(startDate: string, endDate: string): string {
  if (startDate === endDate) {
    return formatLeaveDate(startDate)
  }
  return `${formatLeaveDate(startDate)} – ${formatLeaveDate(endDate)}`
}

export function formatLeaveWibDateTime(value: string | null | undefined): string {
  return formatDateTime(value, { includeZone: true })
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
