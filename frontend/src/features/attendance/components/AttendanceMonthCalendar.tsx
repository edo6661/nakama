import { AlertCircle, CalendarRange, ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'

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
import {
  formatWibTime,
  getAttendanceStatusBadgeVariant,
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
import { cn } from '@/lib/utils'

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

type DayKind = 'present' | 'late' | 'alpha' | 'leave' | 'holiday' | 'weekend' | 'empty'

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

function monthLabel(cursor: MonthCursor): string {
  const anchor = new Date(Date.UTC(cursor.year, cursor.month - 1, 1))
  return anchor.toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  })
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
  late: 'border-warning/40 bg-warning/15 text-foreground hover:bg-warning/25 focus-visible:ring-warning',
  alpha:
    'border-destructive/40 bg-destructive/15 text-foreground hover:bg-destructive/25 focus-visible:ring-destructive',
  leave:
    'border-secondary-foreground/20 bg-secondary text-secondary-foreground hover:bg-secondary/80 focus-visible:ring-ring',
  holiday: 'border-muted-foreground/30 bg-muted text-foreground hover:bg-muted/80 focus-visible:ring-ring',
  weekend: 'border-border bg-muted/40 text-muted-foreground hover:bg-muted/60 focus-visible:ring-ring',
  empty: 'border-border bg-card text-foreground hover:bg-muted/40 focus-visible:ring-ring',
}

const LEGEND: { kind: DayKind; label: string; swatch: string }[] = [
  { kind: 'weekend', label: 'Weekend', swatch: 'bg-muted/60 border-border' },
  { kind: 'holiday', label: 'Holiday', swatch: 'bg-muted border-muted-foreground/30' },
  { kind: 'present', label: 'Present', swatch: 'bg-success/20 border-success/40' },
  { kind: 'late', label: 'Late', swatch: 'bg-warning/20 border-warning/40' },
  { kind: 'alpha', label: 'Alpha', swatch: 'bg-destructive/20 border-destructive/40' },
  { kind: 'leave', label: 'Leave', swatch: 'bg-secondary border-secondary-foreground/20' },
  { kind: 'empty', label: 'Empty', swatch: 'bg-card border-border' },
]

export function AttendanceMonthCalendar() {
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

  const loading = historyQuery.isLoading || leaveQuery.isLoading || holidaysQuery.isLoading
  // only advertise holiday in legend when master data returned rows
  const holidayAvailable = (holidaysQuery.data?.length ?? 0) > 0

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <CalendarRange className="h-5 w-5 text-primary" aria-hidden="true" />
              Month Overview
            </CardTitle>
            <CardDescription className="mt-1">
              Attendance, leave, and holidays for the selected month (WIB).
            </CardDescription>
          </div>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Previous month"
              onClick={() => {
                setCursor((c) => shiftMonth(c, -1))
                setSelectedDate(null)
              }}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <p className="min-w-36 text-center text-sm font-medium text-foreground">
              {monthLabel(cursor)}
            </p>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Next month"
              onClick={() => {
                setCursor((c) => shiftMonth(c, 1))
                setSelectedDate(null)
              }}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : historyQuery.isError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="flex flex-col gap-2">
              <span>
                {getAttendanceErrorMessage(
                  historyQuery.error,
                  'Unable to load attendance calendar.',
                )}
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
                Retry
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div
              className="grid grid-cols-7 gap-1 sm:gap-1.5"
              role="grid"
              aria-label={`Attendance calendar for ${monthLabel(cursor)}`}
            >
              {WEEKDAY_LABELS.map((label) => (
                <div
                  key={label}
                  className="px-0.5 pb-1 text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:text-xs"
                  role="columnheader"
                >
                  {label}
                </div>
              ))}
              {days.map((day, index) => {
                if (!day.inMonth) {
                  return <div key={`pad-${index}`} className="aspect-square sm:min-h-12" />
                }
                const selectedRing =
                  selectedDate === day.date ? 'ring-2 ring-ring ring-offset-1 ring-offset-background' : ''
                return (
                  <button
                    key={day.date}
                    type="button"
                    role="gridcell"
                    aria-label={`${day.date}, ${day.kind}`}
                    aria-pressed={selectedDate === day.date}
                    onClick={() => setSelectedDate(day.date)}
                    onFocus={() => setSelectedDate(day.date)}
                    className={cn(
                      'relative flex aspect-square flex-col items-center justify-center rounded-md border text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-background sm:min-h-12',
                      KIND_CELL[day.kind],
                      selectedRing,
                      day.isToday && 'font-semibold',
                    )}
                  >
                    <span>{day.dayOfMonth}</span>
                    {day.holiday && day.kind !== 'holiday' ? (
                      <span
                        className="absolute bottom-1 h-1 w-1 rounded-full bg-muted-foreground/70"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                )
              })}
            </div>

            <ul className="flex flex-wrap gap-x-3 gap-y-2" aria-label="Calendar legend">
              {LEGEND.filter((item) => item.kind !== 'holiday' || holidayAvailable).map((item) => (
                <li key={item.kind} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    className={cn('inline-block h-3 w-3 rounded-sm border', item.swatch)}
                    aria-hidden="true"
                  />
                  {item.label}
                </li>
              ))}
            </ul>

            <DayDetailPanel day={selected} />
          </>
        )}
      </CardContent>
    </Card>
  )
}

function DayDetailPanel({ day }: { day: CalendarDay | null }) {
  if (!day) {
    return (
      <div className="rounded-lg border border-dashed border-border bg-muted/20 px-3 py-4 text-sm text-muted-foreground">
        Select a day to view attendance and leave details.
      </div>
    )
  }

  const statusLabel = day.attendance?.status ?? (day.leave ? 'LEAVE' : day.holiday ? 'HOLIDAY' : day.isWeekend ? 'WEEKEND' : 'EMPTY')
  const formattedDate = new Date(`${day.date}T00:00:00+07:00`).toLocaleDateString('en-GB', {
    timeZone: 'Asia/Jakarta',
    weekday: 'long',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })

  return (
    <div className="rounded-lg border border-border bg-muted/10 px-3 py-3 sm:px-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-foreground">{formattedDate}</p>
        {day.attendance ? (
          <Badge variant={getAttendanceStatusBadgeVariant(day.attendance.status)}>
            {day.attendance.status}
          </Badge>
        ) : day.leave ? (
          <Badge variant="secondary">Leave</Badge>
        ) : day.holiday ? (
          <Badge variant="outline">Holiday</Badge>
        ) : day.isWeekend ? (
          <Badge variant="outline">Weekend</Badge>
        ) : (
          <Badge variant="outline">{statusLabel}</Badge>
        )}
        {day.attendance?.corrected_at ? (
          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
            Corrected
          </Badge>
        ) : null}
      </div>

      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Clock in</dt>
          <dd className="font-medium text-foreground">
            {formatWibTime(day.attendance?.clock_in)}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Clock out</dt>
          <dd className="font-medium text-foreground">
            {formatWibTime(day.attendance?.clock_out)}
          </dd>
        </div>
        {day.leave ? (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Leave</dt>
            <dd className="text-foreground">
              <span className="font-medium">{day.leave.leave_type_name ?? 'Approved leave'}</span>
              {day.leave.reason ? (
                <span className="mt-0.5 block text-xs text-muted-foreground">{day.leave.reason}</span>
              ) : null}
            </dd>
          </div>
        ) : null}
        {day.holiday ? (
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Holiday</dt>
            <dd className="font-medium text-foreground">
              {day.holiday.name}
              {day.holiday.is_national ? (
                <span className="ml-1.5 text-xs font-normal text-muted-foreground">(national)</span>
              ) : null}
            </dd>
          </div>
        ) : null}
        {!day.attendance && !day.leave && !day.holiday && !day.isWeekend ? (
          <div className="sm:col-span-2">
            <dt className="sr-only">Note</dt>
            <dd className="text-xs text-muted-foreground">No attendance recorded for this day.</dd>
          </div>
        ) : null}
      </dl>
    </div>
  )
}
