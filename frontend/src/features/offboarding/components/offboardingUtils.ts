import type { BadgeProps } from '@/components/ui/badge'
import type { ClearanceItem, OffboardingStatus } from '@/features/offboarding/types/offboarding.types'
import { formatDate, formatDateTime, WIB_TIME_ZONE } from '@/lib/format'

export function getOffboardingStatusBadgeVariant(
  status: OffboardingStatus,
): NonNullable<BadgeProps['variant']> {
  switch (status) {
    case 'APPROVED':
    case 'COMPLETED':
      return 'success'
    case 'REJECTED':
      return 'destructive'
    case 'CANCELLED':
      return 'outline'
    case 'PENDING':
    default:
      return 'warning'
  }
}

export function formatOffboardingDate(value: string | null | undefined): string {
  return formatDate(value)
}

export function formatOffboardingDateTime(value: string | null | undefined): string {
  return formatDateTime(value)
}

export function getCurrentWibDateInput(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function getClearanceProgress(items: ClearanceItem[] | null | undefined): {
  done: number
  total: number
} {
  if (!items || items.length === 0) {
    return { done: 0, total: 0 }
  }
  const done = items.filter((item) => item.done).length
  return { done, total: items.length }
}
