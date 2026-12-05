import type { BadgeProps } from '@/components/ui/badge'
import type { AttendanceRecord, AttendanceStatus } from '@/features/attendance/types/attendance.types'

const EARTH_RADIUS_METERS = 6_371_000
const WIB_TIME_ZONE = 'Asia/Jakarta'

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)))
  return EARTH_RADIUS_METERS * c
}

export function formatWibTime(value: string | Date | null | undefined, withSeconds = false): string {
  if (!value) {
    return '—'
  }
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return date.toLocaleTimeString('en-GB', {
    timeZone: WIB_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined,
    hour12: false,
  })
}

export function formatWibDateTime(value: string | Date | null | undefined): string {
  if (!value) {
    return '—'
  }
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return date.toLocaleString('en-GB', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function formatWibClockLabel(now: Date): string {
  return now.toLocaleTimeString('en-GB', {
    timeZone: WIB_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

export function formatWibDateLabel(now: Date): string {
  return now.toLocaleDateString('en-GB', {
    timeZone: WIB_TIME_ZONE,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export function toWibDateInputValue(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date)
}

export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) {
    return ''
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  // datetime-local expects local wall time; convert from utc instant via wib parts
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? ''

  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

// treat datetime-local wall clock as asia/jakarta when building rfc3339 for backend
export function datetimeLocalToRfc3339(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) {
    return ''
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(trimmed)
  if (!match) {
    return new Date(trimmed).toISOString()
  }
  const [, y, m, d, hh, mm] = match
  const utcMs = Date.UTC(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh) - 7,
    Number(mm),
    0,
    0,
  )
  return new Date(utcMs).toISOString()
}

export function getAttendanceStatusBadgeVariant(
  status: string,
): NonNullable<BadgeProps['variant']> {
  switch (status.toUpperCase()) {
    case 'PRESENT':
      return 'success'
    case 'LATE':
      return 'warning'
    case 'ALPHA':
      return 'destructive'
    case 'LEAVE':
    case 'SICK':
      return 'secondary'
    default:
      return 'outline'
  }
}

export function getCorrectionStatusBadgeVariant(
  status: string,
): NonNullable<BadgeProps['variant']> {
  switch (status.toUpperCase()) {
    case 'APPROVED':
      return 'success'
    case 'REJECTED':
      return 'destructive'
    case 'PENDING':
      return 'warning'
    default:
      return 'outline'
  }
}

export function summarizeMonthAttendance(records: AttendanceRecord[]): {
  present: number
  late: number
  alpha: number
} {
  const summary = { present: 0, late: 0, alpha: 0 }
  for (const record of records) {
    const status = record.status.toUpperCase() as AttendanceStatus | string
    if (status === 'PRESENT') summary.present += 1
    if (status === 'LATE') summary.late += 1
    if (status === 'ALPHA') summary.alpha += 1
  }
  return summary
}

export function startAndEndOfWibMonth(
  year: number,
  month: number,
): {
  start_date: string
  end_date: string
} {
  const start_date = `${year}-${String(month).padStart(2, '0')}-01`
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const end_date = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  return { start_date, end_date }
}

export function startAndEndOfCurrentWibMonth(now = new Date()): {
  start_date: string
  end_date: string
} {
  const today = toWibDateInputValue(now)
  const [year, month] = today.split('-').map(Number)
  return startAndEndOfWibMonth(year, month)
}
