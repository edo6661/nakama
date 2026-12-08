import { AlertCircle, CalendarRange, ChevronLeft, ChevronRight } from 'lucide-react'
import type { ParseKeys } from 'i18next'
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
import { AttendancePhotoThumbs } from '@/features/attendance/components/AttendancePhotoThumbs'
import {
  formatWibTime,
  getAttendanceStatusBadgeVariant,
  getAttendanceStatusLabel,
  startAndEndOfWibMonth,
  toWibDateInputValue,
} from '@/features/attendance/components/attendanceUtils'
import {
  getAttendanceErrorMessage,
  useMyAttendanceHistoryQuery,
} from '@/features/attendance/hooks/useAttendance'
import type { AttendanceRecord } from '@/features/attendance/types/attendance.types'
import { useMyLeaveRequestsQuery } from '@/features/leave/hooks/useLeave'
import type { LeaveRequest } from '@/features/leave/types/leave.types'
import { useHolidaysQuery } from '@/features/master-data/hooks/useMasterData'
import type { Holiday } from '@/features/master-data/types/master.types'
import { formatDate, formatMonthYear, getWeekdayLabels } from '@/lib/format'
import { cn } from '@/lib/utils'

type DayKind = 'present' | 'late' | 'alpha' | 'leave' | 'holiday' | 'weekend' | 'empty'

type DayKindKey = Extract<ParseKeys<'attendance'>, `calendar.kind.${DayKind}`>

interface CalendarDay {
  date: string
  dayOfMonth: number
  inMonth: boolean
  isToday: boolean
  isWeekend: boolean
  kind: DayKind
  attendance: AttendanceRecord | null
  leave: LeaveRequest | null
  holiday: Holiday | null
}

interface MonthCursor {
  year: number
  month: number // 1–12
}

function parseYearMonth(dateStr: string): MonthCursor {
  const [y, m] = dateStr.split('-').map(Number)
  return { year: y, month: m }
}

function shiftMonth(cursor: MonthCursor, delta: number): MonthCursor {
  const idx = cursor.year * 12 + (cursor.month - 1) + delta
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 }
}

// auto-select today (or the 1st) so the detail panel never collapses between months
function defaultSelectedDate(cursor: MonthCursor, todayKey: string): string {
  const today = parseYearMonth(todayKey)
  if (today.year === cursor.year && today.month === cursor.month) return todayKey
  return `${cursor.year}-${String(cursor.month).padStart(2, '0')}-01`
}

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`
}

function weekdayIndexMonFirst(year: number, month: number, day: number): number {
  // 0 = mon … 6 = sun from utc calendar date
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return dow === 0 ? 6 : dow - 1
}

function isWeekendDate(year: number, month: number, day: number): boolean {
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return dow === 0 || dow === 6
}

function eachDateInclusive(start: string, end: string): string[] {
  const out: string[] = []
  let cur = start
  while (cur <= end) {
    out.push(cur)
    const [y, m, d] = cur.split('-').map(Number)
    const next = new Date(Date.UTC(y, m - 1, d + 1))
    cur = `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`
  }
  return out
}

function resolveKind(args: {
  attendance: AttendanceRecord | null
  leave: LeaveRequest | null
  holiday: Holiday | null
  isWeekend: boolean
}): DayKind {
  const status = args.attendance?.status?.toUpperCase()
  if (status === 'PRESENT') return 'present'
  if (status === 'LATE') return 'late'
  if (status === 'ALPHA') return 'alpha'
  if (status === 'LEAVE' || status === 'SICK') return 'leave'
  if (args.leave) return 'leave'
  if (args.holiday) return 'holiday'
  if (args.isWeekend) return 'weekend'
  return 'empty'
}

const KIND_CELL: Record<DayKind, string> = {
  present:
    'border-success/40 bg-success/15 text-foreground hover:bg-success/25 focus-visible:ring-success',
  late: 'border-2 border-warning/60 bg-warning/15 text-foreground hover:bg-warning/25 focus-visible:ring-warning',
  alpha:
    'border-dashed border-destructive/50 bg-destructive/15 text-foreground hover:bg-destructive/25 focus-visible:ring-destructive',
  leave:
    'border-dotted border-secondary-foreground/40 bg-secondary text-secondary-foreground hover:bg-secondary/80 focus-visible:ring-ring',
  holiday: 'border-muted-foreground/30 bg-muted text-foreground hover:bg-muted/80 focus-visible:ring-ring',
  weekend: 'border-border bg-muted/40 text-muted-foreground hover:bg-muted/60 focus-visible:ring-ring',
  empty: 'border-border bg-card text-foreground hover:bg-muted/40 focus-visible:ring-ring',
}

// one fixed height shared by day and pad cells keeps rows aligned
const CELL_HEIGHT = 'min-h-11 h-11'
const LAYOUT_CLASS = 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start'
// stable panel height so switching days/months does not shift the page
const PANEL_MIN_HEIGHT = 'min-h-72 w-full'

const KIND_LABEL_KEYS = {
  present: 'calendar.kind.present',
  late: 'calendar.kind.late',
  alpha: 'calendar.kind.alpha',
  leave: 'calendar.kind.leave',
  holiday: 'calendar.kind.holiday',
  weekend: 'calendar.kind.weekend',
  empty: 'calendar.kind.empty',
} as const satisfies Record<DayKind, DayKindKey>

const LEGEND: { kind: DayKind; swatch: string }[] = [
  { kind: 'weekend', swatch: 'bg-muted/60 border-border' },
  { kind: 'holiday', swatch: 'bg-muted border-muted-foreground/30' },
  { kind: 'present', swatch: 'bg-success/20 border-success/40' },
  { kind: 'late', swatch: 'bg-warning/20 border-2 border-warning/60' },
  { kind: 'alpha', swatch: 'bg-destructive/20 border-dashed border-destructive/50' },
  { kind: 'leave', swatch: 'bg-secondary border-dotted border-secondary-foreground/40' },
  { kind: 'empty', swatch: 'bg-card border-border' },
]

export function AttendanceMonthCalendar() {
  const { t } = useTranslation('attendance')
  const { t: tCommon } = useTranslation('common')
  const todayKey = toWibDateInputValue()
  const initial = parseYearMonth(todayKey)
  const [cursor, setCursor] = useState<MonthCursor>(initial)
  const [selectedDate, setSelectedDate] = useState<string | null>(todayKey)

  const monthRange = useMemo(
    () => startAndEndOfWibMonth(cursor.year, cursor.month),
    [cursor.year, cursor.month],
  )

  const historyQuery = useMyAttendanceHistoryQuery({
    start_date: monthRange.start_date,
    end_date: monthRange.end_date,
    limit: 100,
    offset: 0,
  })
  // omit year so leave spanning Dec→Jan still overlays on January days
  const leaveQuery = useMyLeaveRequestsQuery()
  const holidaysQuery = useHolidaysQuery(cursor.year)

  const attendanceByDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>()
    for (const record of historyQuery.data?.items ?? []) {
      map.set(record.attendance_date, record)
    }
    return map
  }, [historyQuery.data?.items])

  const leaveByDate = useMemo(() => {
    const map = new Map<string, LeaveRequest>()
    for (const req of leaveQuery.data ?? []) {
      if (req.status !== 'APPROVED') continue
      for (const d of eachDateInclusive(req.start_date, req.end_date)) {
        map.set(d, req)
      }
    }
    return map
  }, [leaveQuery.data])

  const holidayByDate = useMemo(() => {
    const map = new Map<string, Holiday>()
    for (const h of holidaysQuery.data ?? []) {
      map.set(h.holiday_date, h)
    }
    return map
  }, [holidaysQuery.data])

  const days = useMemo(() => {
    const { year, month } = cursor
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const lead = weekdayIndexMonFirst(year, month, 1)
    const cells: CalendarDay[] = []

    for (let i = 0; i < lead; i += 1) {
      cells.push({
        date: '',
        dayOfMonth: 0,
        inMonth: false,
        isToday: false,
        isWeekend: false,
        kind: 'empty',
        attendance: null,
        leave: null,
        holiday: null,
      })
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = dateKey(year, month, day)
      const attendance = attendanceByDate.get(date) ?? null
      const leave = leaveByDate.get(date) ?? null
      const holiday = holidayByDate.get(date) ?? null
      const weekend = isWeekendDate(year, month, day)
      cells.push({
        date,
        dayOfMonth: day,
        inMonth: true,
        isToday: date === todayKey,
        isWeekend: weekend,
        kind: resolveKind({ attendance, leave, holiday, isWeekend: weekend }),
        attendance,
        leave,
        holiday,
      })
    }

    while (cells.length % 7 !== 0) {
      cells.push({
        date: '',
        dayOfMonth: 0,
        inMonth: false,
        isToday: false,
        isWeekend: false,
        kind: 'empty',
        attendance: null,
        leave: null,
        holiday: null,
      })
    }

    return cells
  }, [attendanceByDate, cursor, holidayByDate, leaveByDate, todayKey])

  const selected = useMemo(
    () => days.find((d) => d.inMonth && d.date === selectedDate) ?? null,
    [days, selectedDate],
  )

  const changeMonth = (delta: number) => {
    const next = shiftMonth(cursor, delta)
    setCursor(next)
    setSelectedDate(defaultSelectedDate(next, todayKey))
  }

  const loading = historyQuery.isLoading || leaveQuery.isLoading || holidaysQuery.isLoading
  // only advertise holiday in legend when master data returned rows
  const holidayAvailable = (holidaysQuery.data?.length ?? 0) > 0
  // computed at render so labels follow a language switch; grid stays monday-first
  const weekdayLabels = getWeekdayLabels('short')
  const monthLabel = formatMonthYear(cursor.month, cursor.year)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle as="h2" className="flex items-center gap-2 text-lg">
              <CalendarRange className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('calendar.title')}
            </CardTitle>
            <CardDescription className="mt-1">{t('calendar.description')}</CardDescription>
          </div>
          <div className="flex items-center gap-1">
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
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {loading ? (
          // sized like the compact grid + panel so the page does not jump
          <div className={LAYOUT_CLASS}>
            <Skeleton className="h-72 w-full max-w-xl" />
            <Skeleton className={PANEL_MIN_HEIGHT} />
          </div>
        ) : historyQuery.isError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="flex flex-col gap-2">
              <span>
                {getAttendanceErrorMessage(historyQuery.error, t('calendar.loadFailed'))}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-fit"
                onClick={() => {
                  void historyQuery.refetch()
                }}
              >
                {tCommon('actions.retry')}
              </Button>
            </div>
          </div>
        ) : (
          <div className={LAYOUT_CLASS}>
            <div className="w-full max-w-xl space-y-3">
              <div
                className="grid grid-cols-7 gap-1"
                role="grid"
                aria-label={t('calendar.gridLabel', { month: monthLabel })}
              >
                {weekdayLabels.map((label, index) => (
                  <div
                    key={index}
                    className="pb-0.5 text-center text-xs font-medium uppercase tracking-wide text-muted-foreground"
                    role="columnheader"
                  >
                    {label}
                  </div>
                ))}
                {days.map((day, index) => {
                  if (!day.inMonth) {
                    return <div key={`pad-${index}`} className={CELL_HEIGHT} aria-hidden="true" />
                  }
                  const selectedRing =
                    selectedDate === day.date ? 'ring-2 ring-ring ring-offset-1 ring-offset-background' : ''
                  return (
                    <button
                      key={day.date}
                      type="button"
                      role="gridcell"
                      aria-label={[
                        day.date,
                        t(KIND_LABEL_KEYS[day.kind]),
                        day.attendance?.corrected_at ? t('calendar.correctedLower') : null,
                        day.isToday ? t('calendar.today') : null,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      aria-pressed={selectedDate === day.date}
                      onClick={() => setSelectedDate(day.date)}
                      onFocus={() => setSelectedDate(day.date)}
                      className={cn(
                        'relative flex flex-col items-center justify-center rounded-md border text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                        CELL_HEIGHT,
                        KIND_CELL[day.kind],
                        day.isToday && 'border-primary font-bold',
                        selectedRing,
                      )}
                    >
                      <span>{day.dayOfMonth}</span>
                      {day.holiday && day.kind !== 'holiday' ? (
                        <span
                          className="absolute bottom-1 h-1 w-1 rounded-full bg-muted-foreground/70"
                          aria-hidden="true"
                        />
                      ) : null}
                      {day.attendance?.corrected_at ? (
                        <span
                          className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>
                  )
                })}
              </div>

              <ul className="flex flex-wrap gap-x-3 gap-y-1" aria-label={t('calendar.legendLabel')}>
                {LEGEND.filter((item) => item.kind !== 'holiday' || holidayAvailable).map((item) => (
                  <li key={item.kind} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      className={cn('inline-block h-2.5 w-2.5 rounded-sm border', item.swatch)}
                      aria-hidden="true"
                    />
                    {t(KIND_LABEL_KEYS[item.kind])}
                  </li>
                ))}
                <li className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                  {t('common.corrected')}
                </li>
                {holidayAvailable ? (
                  <li className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full bg-muted-foreground/70"
                      aria-hidden="true"
                    />
                    {t('calendar.holidayDot')}
                  </li>
                ) : null}
              </ul>
            </div>

            <DayDetailPanel
              day={selected}
              onRefreshPhotos={() => {
                void historyQuery.refetch()
              }}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function DayDetailPanel({
  day,
  onRefreshPhotos,
}: {
  day: CalendarDay | null
  onRefreshPhotos: () => void
}) {
  const { t } = useTranslation('attendance')

  if (!day) {
    return (
      <div
        className={cn(
          PANEL_MIN_HEIGHT,
          'rounded-lg border border-dashed border-border bg-muted/20 px-3 py-4 text-sm text-muted-foreground',
        )}
      >
        {t('calendar.detail.selectPrompt')}
      </div>
    )
  }

  const formattedDate = formatDate(day.date, {
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  return (
    <div
      className={cn(PANEL_MIN_HEIGHT, 'rounded-lg border border-border bg-muted/10 px-3 py-3 sm:px-4')}
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-foreground">{formattedDate}</p>
        {day.attendance ? (
          <Badge variant={getAttendanceStatusBadgeVariant(day.attendance.status)}>
            {getAttendanceStatusLabel(t, day.attendance.status)}
          </Badge>
        ) : day.leave ? (
          <Badge variant="secondary">{t('calendar.kind.leave')}</Badge>
        ) : day.holiday ? (
          <Badge variant="outline">{t('calendar.kind.holiday')}</Badge>
        ) : day.isWeekend ? (
          <Badge variant="outline">{t('calendar.kind.weekend')}</Badge>
        ) : (
          <Badge variant="outline">{t('calendar.kind.empty')}</Badge>
        )}
        {day.attendance?.corrected_at ? (
          <Badge variant="secondary" className="px-1.5 py-0 text-xs">
            {t('common.corrected')}
          </Badge>
        ) : null}
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">{t('calendar.detail.clockIn')}</dt>
          <dd className="font-medium text-foreground">
            {formatWibTime(day.attendance?.clock_in)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">{t('calendar.detail.clockOut')}</dt>
          <dd className="font-medium text-foreground">
            {formatWibTime(day.attendance?.clock_out)}
          </dd>
        </div>
        {day.leave ? (
          <div className="col-span-2">
            <dt className="text-xs text-muted-foreground">{t('calendar.detail.leave')}</dt>
            <dd className="text-foreground">
              <span className="font-medium">
                {day.leave.leave_type_name ?? t('calendar.detail.approvedLeave')}
              </span>
              {day.leave.reason ? (
                <span className="mt-0.5 block text-xs text-muted-foreground">{day.leave.reason}</span>
              ) : null}
            </dd>
          </div>
        ) : null}
        {day.holiday ? (
          <div className="col-span-2">
            <dt className="text-xs text-muted-foreground">{t('calendar.detail.holiday')}</dt>
            <dd className="font-medium text-foreground">
              {day.holiday.name}
              {day.holiday.is_national ? (
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                  {t('calendar.detail.national')}
                </span>
              ) : null}
            </dd>
          </div>
        ) : null}
        {!day.attendance && !day.leave && !day.holiday && !day.isWeekend ? (
          <div className="col-span-2">
            <dt className="sr-only">{t('calendar.detail.note')}</dt>
            <dd className="text-xs text-muted-foreground">{t('calendar.detail.noRecord')}</dd>
          </div>
        ) : null}
      </dl>

      {day.attendance ? (
        <div className="mt-4 border-t border-border pt-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            {t('calendar.detail.selfieEvidence')}
          </p>
          {day.attendance.clock_in_photo_url || day.attendance.clock_out_photo_url ? (
            <AttendancePhotoThumbs
              attendanceDate={day.date}
              clockInPhotoUrl={day.attendance.clock_in_photo_url}
              clockOutPhotoUrl={day.attendance.clock_out_photo_url}
              size="lg"
              showLabels
              onRefresh={onRefreshPhotos}
            />
          ) : (
            <p className="text-xs text-muted-foreground">{t('calendar.detail.noPhotos')}</p>
          )}
        </div>
      ) : null}
    </div>
  )
}
