import {
  AlertCircle,
  CalendarDays,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Users,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatLeaveDateRange } from '@/features/leave/components/leaveUtils'
import {
  getLeaveErrorMessage,
  useMyLeaveRequestsQuery,
  useTeamLeaveCalendarQuery,
} from '@/features/leave/hooks/useLeave'
import type { LeaveRequest } from '@/features/leave/types/leave.types'
import { useHolidaysQuery } from '@/features/master-data/hooks/useMasterData'
import type { Holiday } from '@/features/master-data/types/master.types'
import {
  formatDate,
  formatMonthYear,
  getWeekdayLabels,
  toWibIsoDateString,
} from '@/lib/format'
import { cn } from '@/lib/utils'

interface MonthCursor {
  year: number
  month: number // 1-12
}

interface CalendarDayCell {
  date: string
  dayOfMonth: number
  inMonth: boolean
  isToday: boolean
  isWeekend: boolean
  leaves: LeaveRequest[]
  holiday: Holiday | null
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

function monthKey(cursor: MonthCursor): string {
  return `${cursor.year}-${pad2(cursor.month)}`
}

function parseYearMonth(isoDate: string): MonthCursor {
  const [y, m] = isoDate.split('-').map(Number)
  return { year: y, month: m }
}

function shiftMonth(cursor: MonthCursor, delta: number): MonthCursor {
  const idx = cursor.year * 12 + (cursor.month - 1) + delta
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 }
}

function defaultSelectedDate(cursor: MonthCursor, todayKey: string): string {
  const today = parseYearMonth(todayKey)
  if (today.year === cursor.year && today.month === cursor.month) return todayKey
  return dateKey(cursor.year, cursor.month, 1)
}

function weekdayIndexMonFirst(year: number, month: number, day: number): number {
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return dow === 0 ? 6 : dow - 1
}

function isWeekendDate(year: number, month: number, day: number): boolean {
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return dow === 0 || dow === 6
}

function eachDateInMonth(start: string, end: string, monthStart: string, monthEnd: string): string[] {
  const clampedStart = start < monthStart ? monthStart : start
  const clampedEnd = end > monthEnd ? monthEnd : end
  if (clampedStart > clampedEnd) return []

  const out: string[] = []
  let cur = clampedStart
  while (cur <= clampedEnd) {
    out.push(cur)
    const [y, m, d] = cur.split('-').map(Number)
    const next = new Date(Date.UTC(y, m - 1, d + 1))
    cur = `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`
  }
  return out
}

function shortEmployeeName(req: LeaveRequest, fallback: string): string {
  const raw = req.employee_name?.trim()
  if (!raw) return fallback
  const first = raw.split(/\s+/)[0]
  return first || raw
}

export interface TeamLeaveCalendarProps {
  /** True for HC (company-wide) and direct managers (subordinates + self); false for regular employees (self + holidays). */
  canViewTeam: boolean
  /** Optional subtitle override when embedded on approvals vs personal leave page. */
  scope?: 'approvals' | 'leave'
}

export function TeamLeaveCalendar({ canViewTeam, scope = 'leave' }: TeamLeaveCalendarProps) {
  const { t } = useTranslation('leave')
  const { t: tCommon } = useTranslation('common')
  const todayKey = toWibIsoDateString()
  const [cursor, setCursor] = useState<MonthCursor>(() => parseYearMonth(todayKey))
  const [selectedDate, setSelectedDate] = useState<string>(todayKey)

  const currentMonthKey = monthKey(cursor)
  const daysInMonth = new Date(Date.UTC(cursor.year, cursor.month, 0)).getUTCDate()
  const monthStart = dateKey(cursor.year, cursor.month, 1)
  const monthEnd = dateKey(cursor.year, cursor.month, daysInMonth)

  const teamQuery = useTeamLeaveCalendarQuery(currentMonthKey, canViewTeam)
  // omit year so leaves spanning Dec->Jan still appear in both months
  const myLeavesQuery = useMyLeaveRequestsQuery()
  const holidaysQuery = useHolidaysQuery(cursor.year)

  const approvedLeaves = useMemo(() => {
    const byId = new Map<string, LeaveRequest>()
    if (canViewTeam) {
      for (const req of teamQuery.data ?? []) {
        if (req.status === 'APPROVED') {
          byId.set(req.id, req)
        }
      }
    }
    for (const req of myLeavesQuery.data ?? []) {
      if (req.status === 'APPROVED' && !byId.has(req.id)) {
        byId.set(req.id, req)
      }
    }
    return Array.from(byId.values())
  }, [canViewTeam, myLeavesQuery.data, teamQuery.data])

  const leavesByDate = useMemo(() => {
    const map = new Map<string, LeaveRequest[]>()
    for (const req of approvedLeaves) {
      for (const d of eachDateInMonth(req.start_date, req.end_date, monthStart, monthEnd)) {
        const list = map.get(d)
        if (list) {
          list.push(req)
        } else {
          map.set(d, [req])
        }
      }
    }
    return map
  }, [approvedLeaves, monthEnd, monthStart])

  const holidayByDate = useMemo(() => {
    const map = new Map<string, Holiday>()
    for (const h of holidaysQuery.data ?? []) {
      map.set(h.holiday_date, h)
    }
    return map
  }, [holidaysQuery.data])

  const cells = useMemo(() => {
    const lead = weekdayIndexMonFirst(cursor.year, cursor.month, 1)
    const out: CalendarDayCell[] = []

    for (let i = 0; i < lead; i += 1) {
      out.push({
        date: '',
        dayOfMonth: 0,
        inMonth: false,
        isToday: false,
        isWeekend: false,
        leaves: [],
        holiday: null,
      })
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = dateKey(cursor.year, cursor.month, day)
      out.push({
        date,
        dayOfMonth: day,
        inMonth: true,
        isToday: date === todayKey,
        isWeekend: isWeekendDate(cursor.year, cursor.month, day),
        leaves: leavesByDate.get(date) ?? [],
        holiday: holidayByDate.get(date) ?? null,
      })
    }

    while (out.length % 7 !== 0) {
      out.push({
        date: '',
        dayOfMonth: 0,
        inMonth: false,
        isToday: false,
        isWeekend: false,
        leaves: [],
        holiday: null,
      })
    }

    return out
  }, [cursor.month, cursor.year, daysInMonth, holidayByDate, leavesByDate, todayKey])

  const selectedCell = useMemo(
    () => cells.find((c) => c.inMonth && c.date === selectedDate) ?? null,
    [cells, selectedDate],
  )

  const changeMonth = (delta: number) => {
    const next = shiftMonth(cursor, delta)
    setCursor(next)
    setSelectedDate(defaultSelectedDate(next, todayKey))
  }

  const jumpToToday = () => {
    const next = parseYearMonth(todayKey)
    setCursor(next)
    setSelectedDate(todayKey)
  }

  const isLoading = canViewTeam
    ? teamQuery.isLoading || holidaysQuery.isLoading
    : myLeavesQuery.isLoading || holidaysQuery.isLoading
  // when canViewTeam is true (e.g. hc without an employee row), a 404 on /requests/me must not block the team calendar
  const hasError = canViewTeam
    ? teamQuery.isError || holidaysQuery.isError
    : myLeavesQuery.isError || holidaysQuery.isError
  const firstError = canViewTeam
    ? (teamQuery.error ?? holidaysQuery.error)
    : (myLeavesQuery.error ?? holidaysQuery.error)
  const isFetching =
    (canViewTeam && teamQuery.isFetching) || myLeavesQuery.isFetching || holidaysQuery.isFetching

  const refetchAll = () => {
    if (canViewTeam) void teamQuery.refetch()
    void myLeavesQuery.refetch()
    void holidaysQuery.refetch()
  }

  const weekdayLabels = getWeekdayLabels('short')
  const monthLabel = formatMonthYear(cursor.month, cursor.year)
  const selfFallback = t('fallback.self')

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <CardTitle as="h2" className="flex items-center gap-2 text-lg">
              <CalendarRange className="h-5 w-5 text-primary" aria-hidden="true" />
              {canViewTeam ? t('calendar.titleTeam') : t('calendar.titleSelf')}
            </CardTitle>
            <CardDescription className="mt-1">
              {canViewTeam
                ? scope === 'approvals'
                  ? t('calendar.descriptionApprovals')
                  : t('calendar.descriptionTeam')
                : t('calendar.descriptionSelf')}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="button" size="sm" variant="outline" onClick={jumpToToday}>
              {t('calendar.today')}
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={t('calendar.previousMonth')}
              onClick={() => changeMonth(-1)}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <p className="min-w-36 text-center text-sm font-medium text-foreground">
              {monthLabel}
            </p>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={t('calendar.nextMonth')}
              onClick={() => changeMonth(1)}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label={tCommon('actions.refresh')}
              onClick={refetchAll}
              disabled={isFetching}
            >
              <RefreshCw
                className={cn('h-4 w-4', isFetching && 'animate-spin')}
                aria-hidden="true"
              />
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {hasError ? (
          <div className="flex flex-col items-start justify-between gap-4 rounded-md border border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-foreground">{t('calendar.loadFailedTitle')}</p>
                <p className="text-sm text-muted-foreground">
                  {getLeaveErrorMessage(firstError, t('calendar.loadFailed'))}
                </p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={refetchAll}>
              {tCommon('actions.tryAgain')}
            </Button>
          </div>
        ) : isLoading ? (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 35 }).map((_, idx) => (
                <Skeleton key={idx} className="h-14 sm:h-20 w-full rounded-md" />
              ))}
            </div>
            <Skeleton className="h-64 w-full rounded-md" />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
            <div className="space-y-3">
              <div className="grid grid-cols-7 gap-1 sm:gap-1.5" role="row">
                {weekdayLabels.map((label) => (
                  <div
                    key={label}
                    className="py-1 text-center text-xs font-medium text-muted-foreground"
                  >
                    {label}
                  </div>
                ))}
              </div>

              <div
                className="grid grid-cols-7 gap-1 sm:gap-1.5"
                role="grid"
                aria-label={t('calendar.gridLabel', { month: monthLabel })}
              >
                {cells.map((cell, idx) => {
                  if (!cell.inMonth) {
                    return (
                      <div
                        key={`pad-${idx}`}
                        aria-hidden="true"
                        className="min-h-13 sm:min-h-20 rounded-md border border-transparent bg-muted/20"
                      />
                    )
                  }

                  const isSelected = cell.date === selectedDate
                  const visibleLeaves = cell.leaves.slice(0, 2)
                  const overflowCount = cell.leaves.length - visibleLeaves.length

                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => setSelectedDate(cell.date)}
                      aria-pressed={isSelected}
                      aria-label={t('calendar.dayAriaLabel', {
                        date: formatDate(cell.date),
                        count: cell.leaves.length,
                      })}
                      className={cn(
                        'flex min-h-13 sm:min-h-20 flex-col items-start justify-between rounded-md border p-1 sm:p-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        cell.holiday
                          ? 'border-warning/50 bg-warning/10 hover:bg-warning/20'
                          : cell.leaves.length > 0
                            ? 'border-success/40 bg-success/10 hover:bg-success/15'
                            : cell.isWeekend
                              ? 'border-border bg-muted/40 text-muted-foreground hover:bg-muted/60'
                              : 'border-border bg-card hover:bg-muted/40',
                        cell.isToday && 'ring-2 ring-primary/60',
                        isSelected && 'border-primary ring-2 ring-primary',
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span
                          className={cn(
                            'inline-flex h-5 min-w-5 items-center justify-center rounded px-1 text-xs font-semibold',
                            cell.isToday
                              ? 'bg-primary text-primary-foreground'
                              : 'text-foreground',
                          )}
                        >
                          {cell.dayOfMonth}
                        </span>

                        {cell.holiday ? (
                          <span
                            className="h-2 w-2 shrink-0 rounded-full bg-warning"
                            title={cell.holiday.name}
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>

                      {/* mobile compact indicator */}
                      <div className="flex w-full items-center gap-1 sm:hidden">
                        {cell.leaves.length > 0 ? (
                          <span className="inline-flex items-center rounded bg-success/20 px-1 text-[10px] font-medium text-success-text">
                            {cell.leaves.length}
                          </span>
                        ) : null}
                      </div>

                      {/* desktop leave chips (max 2 + overflow) */}
                      <div className="hidden w-full space-y-0.5 sm:block">
                        {cell.holiday ? (
                          <p className="truncate rounded bg-warning/20 px-1 py-0.5 text-[10px] font-medium text-warning-text">
                            {cell.holiday.name}
                          </p>
                        ) : null}
                        {visibleLeaves.map((req) => (
                          <p
                            key={req.id}
                            className="truncate rounded bg-success/20 px-1 py-0.5 text-[10px] font-medium text-success-text"
                            title={`${req.employee_name || selfFallback} — ${req.leave_type_name || t('fallback.leaveType')}`}
                          >
                            {shortEmployeeName(req, selfFallback)}
                          </p>
                        ))}
                        {overflowCount > 0 ? (
                          <p className="px-1 text-[10px] font-medium text-muted-foreground">
                            {t('calendar.moreCount', { count: overflowCount })}
                          </p>
                        ) : null}
                      </div>
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-primary bg-primary/20" aria-hidden="true" />
                  {t('calendar.legend.today')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-warning/50 bg-warning/20" aria-hidden="true" />
                  {t('calendar.legend.holiday')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-success/40 bg-success/20" aria-hidden="true" />
                  {t('calendar.legend.approvedLeave')}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-border bg-muted/50" aria-hidden="true" />
                  {t('calendar.legend.weekend')}
                </span>
              </div>
            </div>

            <aside
              aria-label={t('calendar.detailPanelLabel')}
              className="min-h-64 rounded-lg border border-border bg-muted/20 p-4"
            >
              {selectedCell ? (
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                        {t('calendar.selectedDay')}
                      </p>
                      <h3 className="mt-0.5 text-base font-semibold text-foreground">
                        {formatDate(selectedCell.date)}
                      </h3>
                    </div>
                    {selectedCell.isToday ? (
                      <Badge variant="default">{t('calendar.legend.today')}</Badge>
                    ) : null}
                  </div>

                  {selectedCell.holiday ? (
                    <div className="rounded-md border border-warning/40 bg-warning/10 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-warning-text">
                          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('calendar.holidayLabel')}
                        </span>
                        <Badge variant="outline">
                          {selectedCell.holiday.is_national
                            ? t('calendar.holidayNational')
                            : t('calendar.holidayCompany')}
                        </Badge>
                      </div>
                      <p className="mt-1 text-sm font-medium text-foreground">
                        {selectedCell.holiday.name}
                      </p>
                    </div>
                  ) : null}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('calendar.onLeaveHeading')}
                      </span>
                      <Badge variant="secondary">
                        {t('calendar.personCount', { count: selectedCell.leaves.length })}
                      </Badge>
                    </div>

                    {selectedCell.leaves.length === 0 ? (
                      <p className="rounded-md border border-dashed border-border bg-card p-3 text-xs text-muted-foreground">
                        {t('calendar.noLeavesOnDay')}
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {selectedCell.leaves.map((req) => (
                          <li
                            key={req.id}
                            className="rounded-md border border-border bg-card p-2.5 text-sm"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate font-medium text-foreground">
                                  {req.employee_name || selfFallback}
                                </p>
                                {req.employee_nik ? (
                                  <p className="text-xs text-muted-foreground">{req.employee_nik}</p>
                                ) : null}
                              </div>
                              <Badge variant="success" className="shrink-0">
                                {req.leave_type_name || t('fallback.leaveType')}
                              </Badge>
                            </div>
                            <p className="mt-1.5 text-xs text-muted-foreground">
                              {formatLeaveDateRange(req.start_date, req.end_date)} ·{' '}
                              {t('units.workingDayCount', { count: req.total_days })}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              ) : null}
            </aside>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
