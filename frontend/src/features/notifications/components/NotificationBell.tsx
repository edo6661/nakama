import {
  AlertCircle,
  Bell,
  BriefcaseBusiness,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  ReceiptText,
  RefreshCw,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/hooks/useAuth'
import {
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useNotifications,
} from '@/features/notifications/hooks/useNotifications'
import type {
  NotificationItem,
  NotificationType,
} from '@/features/notifications/types/notification.types'
import { formatRelative } from '@/lib/format'
import { cn } from '@/lib/utils'

function getNotificationIcon(type: NotificationType) {
  switch (type) {
    case 'LEAVE_SUBMITTED':
      return CalendarClock
    case 'LEAVE_REVIEWED':
      return CheckCircle2
    case 'CORRECTION_SUBMITTED':
    case 'CORRECTION_REVIEWED':
      return Clock
    case 'PAYSLIP_PUBLISHED':
      return ReceiptText
    case 'MANPOWER_SUBMITTED':
      return BriefcaseBusiness
    default:
      return Bell
  }
}

export function NotificationBell() {
  const { t } = useTranslation('notifications')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const notificationsQuery = useNotifications()
  const markReadMutation = useMarkNotificationReadMutation()
  const markAllReadMutation = useMarkAllNotificationsReadMutation()

  const isTenantScoped = Boolean(user && user.active_company_id)
  // mobile header grows a second row when the company switcher is visible
  const hasMobileCompanyRow = (user?.companies.length ?? 0) > 1

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen])

  if (!isTenantScoped) {
    return null
  }

  const items = notificationsQuery.data?.items ?? []
  const unreadCount = notificationsQuery.data?.unread_count ?? 0
  const unreadLabel = unreadCount > 99 ? '99+' : String(unreadCount)
  const unreadSummary =
    unreadCount === 1
      ? t('unread_one', { count: unreadCount })
      : t('unread_other', { count: unreadCount })
  const bellLabel =
    unreadCount > 0
      ? unreadCount === 1
        ? t('bellLabelUnread_one', { count: unreadCount })
        : t('bellLabelUnread_other', { count: unreadCount })
      : t('bellLabel')

  const handleItemClick = (item: NotificationItem) => {
    if (!item.is_read) {
      markReadMutation.mutate(item.id)
    }
    setIsOpen(false)
    if (item.link_path) {
      navigate(item.link_path)
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={bellLabel}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-none text-destructive-foreground shadow-xs"
          >
            {unreadLabel}
          </span>
        ) : null}
      </Button>

      {isOpen ? (
        <div
          role="dialog"
          aria-label={t('feedLabel')}
          className={cn(
            'fixed inset-x-3 z-50 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-lg sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96',
            hasMobileCompanyRow ? 'top-[7.75rem] sm:top-auto' : 'top-[4.25rem]',
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">{t('title')}</h2>
              {unreadCount > 0 ? (
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                  {unreadSummary}
                </Badge>
              ) : null}
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={unreadCount === 0 || markAllReadMutation.isPending}
              onClick={() => markAllReadMutation.mutate()}
              className="h-auto min-h-7 px-2 py-1 text-xs whitespace-normal text-muted-foreground hover:text-foreground"
            >
              <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t('markAllRead')}
            </Button>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {notificationsQuery.isPending ? (
              <div className="flex flex-col gap-3 p-4">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : notificationsQuery.isError ? (
              <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
                <AlertCircle className="h-6 w-6 text-destructive-text" aria-hidden="true" />
                <p className="text-sm font-medium text-foreground">{t('loadErrorTitle')}</p>
                <p className="text-xs text-muted-foreground">{t('loadErrorDescription')}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void notificationsQuery.refetch()}
                  className="mt-1"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {tCommon('actions.retry')}
                </Button>
              </div>
            ) : items.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-1.5 px-4 py-10 text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Bell className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-1 text-sm font-medium text-foreground">{t('emptyTitle')}</p>
                <p className="text-xs text-muted-foreground">{t('emptyDescription')}</p>
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {items.map((item) => {
                  const Icon = getNotificationIcon(item.type)
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleItemClick(item)}
                        className={cn(
                          'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/70 focus-visible:bg-accent/70 focus-visible:outline-none',
                          !item.is_read && 'bg-accent/40',
                        )}
                      >
                        <div
                          className={cn(
                            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                            item.is_read
                              ? 'bg-muted text-muted-foreground'
                              : 'bg-primary/15 text-primary',
                          )}
                        >
                          <Icon className="h-4 w-4" aria-hidden="true" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className={cn(
                                'truncate text-sm text-foreground',
                                !item.is_read ? 'font-semibold' : 'font-medium',
                              )}
                            >
                              {item.title}
                            </p>
                            <span className="shrink-0 text-[11px] text-muted-foreground">
                              {formatRelative(item.created_at, { fallback: '' })}
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                            {item.message}
                          </p>
                        </div>

                        {!item.is_read ? (
                          <span
                            aria-label={t('unreadMark')}
                            className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary"
                          />
                        ) : null}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
