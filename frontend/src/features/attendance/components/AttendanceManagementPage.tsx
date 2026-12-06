import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  CalendarOff,
  Check,
  ClipboardList,
  Filter,
  Loader2,
  Play,
  Search,
  TimerReset,
  X,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ReasonDialog } from '@/components/ui/reason-dialog'
import { ReasonText } from '@/components/ui/reason-text'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { AttendancePhotoThumbs } from '@/features/attendance/components/AttendancePhotoThumbs'
import {
  formatWibDateTime,
  formatWibTime,
  getAttendanceStatusBadgeVariant,
  getCorrectionStatusBadgeVariant,
  startAndEndOfCurrentWibMonth,
  toWibDateInputValue,
} from '@/features/attendance/components/attendanceUtils'
import {
  getAttendanceErrorMessage,
  useAttendanceCorrectionsQuery,
  useAttendancesQuery,
  useCronLogsQuery,
  useEmployeeSchedulesQuery,
  useReviewCorrectionMutation,
  useRunAutoAlphaMutation,
  useUpsertSchedulesMutation,
} from '@/features/attendance/hooks/useAttendance'
import type {
  AttendanceCorrection,
  AttendanceRecord,
} from '@/features/attendance/types/attendance.types'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { useEmployeesQuery } from '@/features/employees/hooks/useEmployees'
import { useShiftsQuery } from '@/features/master-data/hooks/useMasterData'
import { getApiFieldError } from '@/lib/api'
import {
  parseEnumParam,
  parseIsoDateParam,
  useSearchParamState,
  type SearchParamParser,
} from '@/lib/searchParams'
import { cn } from '@/lib/utils'

const MANAGE_TABS = ['recap', 'corrections', 'schedules'] as const

type ManageTab = (typeof MANAGE_TABS)[number]

const parseManageTab = parseEnumParam<ManageTab>(MANAGE_TABS)

const RECAP_STATUSES = ['PRESENT', 'LATE', 'ALPHA', 'LEAVE', 'SICK'] as const

const parseRecapStatus = parseEnumParam<(typeof RECAP_STATUSES)[number] | ''>(RECAP_STATUSES)

// empty keeps the "cleared date input = unbounded" behaviour distinct from the month default
const parseRecapDate: SearchParamParser<string> = (raw) =>
  raw === '' ? '' : parseIsoDateParam(raw)

const scheduleSchema = z.object({
  employee_id: z.string().trim().min(1, 'Select an employee'),
  shift_id: z.string().trim().min(1, 'Select a shift'),
  schedule_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Schedule date must use YYYY-MM-DD'),
  is_day_off: z.boolean(),
})

type ScheduleFormValues = z.infer<typeof scheduleSchema>

export function AttendanceManagementPage() {
  const { user } = useAuth()
  const isHC = user?.active_role === 'HC'
  const [activeTab, setActiveTab] = useSearchParamState('tab', parseManageTab, 'recap')

  // pending total for tab label; invalidate via correctionsRoot after submit/review
  const pendingCorrectionsQuery = useAttendanceCorrectionsQuery({
    status: 'PENDING',
    limit: 1,
    offset: 0,
  })
  const pendingCount = pendingCorrectionsQuery.data?.total ?? 0

  const tabs: ReadonlyArray<{ id: ManageTab; label: string; hcOnly?: boolean }> = [
    { id: 'recap', label: 'Daily / Monthly Recap' },
    { id: 'corrections', label: 'Correction Approvals' },
    { id: 'schedules', label: 'Schedules & Cron Demo', hcOnly: true },
  ]

  const visibleTabs = tabs.filter((tab) => !tab.hcOnly || isHC)
  const resolvedTab = visibleTabs.some((tab) => tab.id === activeTab)
    ? activeTab
    : 'recap'

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
              Attendance Monitor
            </Badge>
            {isHC ? <Badge variant="success">HC</Badge> : <Badge variant="outline">Manager</Badge>}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Attendance Management
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Monitor team attendance, review correction requests
            {isHC ? ', manage day-off schedules, and simulate the 23:59 WIB auto-alpha cron.' : '.'}
          </p>
        </div>
        <Link to="/attendance" className={cn(buttonVariants({ variant: 'outline' }), 'w-fit')}>
          Back to My Attendance
        </Link>
      </div>

      <div
        role="tablist"
        aria-label="Attendance management sections"
        className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-muted/50 p-1.5"
      >
        {visibleTabs.map((tab) => {
          const isActive = resolvedTab === tab.id
          const showPendingCount = tab.id === 'corrections' && pendingCount > 0
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-background/60 hover:text-foreground',
              )}
            >
              <span>
                {showPendingCount ? `${tab.label} (${pendingCount})` : tab.label}
              </span>
              {showPendingCount ? (
                <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                  Pending
                </Badge>
              ) : null}
            </button>
          )
        })}
      </div>

      {resolvedTab === 'recap' ? <RecapTab /> : null}
      {resolvedTab === 'corrections' ? <CorrectionsTab /> : null}
      {resolvedTab === 'schedules' && isHC ? <SchedulesCronTab /> : null}
    </div>
  )
}

function RecapTab() {
  const monthRange = useMemo(() => startAndEndOfCurrentWibMonth(), [])
  const [startDate, setStartDate] = useSearchParamState(
    'from',
    parseRecapDate,
    monthRange.start_date,
  )
  const [endDate, setEndDate] = useSearchParamState('to', parseRecapDate, monthRange.end_date)
  const [status, setStatus] = useSearchParamState('status', parseRecapStatus, '')
  const [search, setSearch] = useState('')

  const listQuery = useAttendancesQuery({
    start_date: startDate || undefined,
    end_date: endDate || undefined,
    status: status || undefined,
    limit: 100,
    offset: 0,
  })

  const filtered = useMemo(() => {
    const items = listQuery.data?.items ?? []
    const needle = search.trim().toLowerCase()
    if (!needle) return items
    return items.filter((item) => {
      const name = item.employee_name?.toLowerCase() ?? ''
      const nik = item.employee_nik?.toLowerCase() ?? ''
      return name.includes(needle) || nik.includes(needle)
    })
  }, [listQuery.data?.items, search])

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Attendance Recap</CardTitle>
        <CardDescription>
          Filter by date range and status. Name search is applied client-side on the loaded page.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="recap_start">Start Date</Label>
            <Input
              id="recap_start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="recap_end">End Date</Label>
            <Input
              id="recap_end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="recap_status">Status</Label>
            <Select
              id="recap_status"
              value={status}
              onChange={(e) => setStatus(parseRecapStatus(e.target.value) ?? '')}
            >
              <option value="">All statuses</option>
              {RECAP_STATUSES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="recap_search">Employee Search</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="recap_search"
                className="pl-9"
                placeholder="Name or NIK"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Filter className="h-3.5 w-3.5" aria-hidden="true" />
          Showing {filtered.length} of {listQuery.data?.total ?? 0} records
        </div>

        {listQuery.isLoading ? (
          <RowsSkeleton />
        ) : listQuery.isError ? (
          <ErrorBanner
            message={getAttendanceErrorMessage(listQuery.error, 'Unable to load attendances.')}
            onRetry={() => {
              void listQuery.refetch()
            }}
          />
        ) : filtered.length === 0 ? (
          <EmptyState message="No attendance records match the current filters." />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Clock In</TableHead>
                  <TableHead>Clock Out</TableHead>
                  <TableHead>Selfies</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Score</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((record) => (
                  <TableRow key={record.id}>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium text-foreground">
                          {record.employee_name ?? 'Unknown'}
                        </span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {record.employee_nik ?? record.employee_id}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{record.attendance_date}</TableCell>
                    <TableCell>{formatWibTime(record.clock_in)}</TableCell>
                    <TableCell>{formatWibTime(record.clock_out)}</TableCell>
                    <TableCell>
                      <AttendancePhotoThumbs
                        size="sm"
                        attendanceDate={record.attendance_date}
                        clockInPhotoUrl={record.clock_in_photo_url}
                        clockOutPhotoUrl={record.clock_out_photo_url}
                        onRefresh={() => {
                          void listQuery.refetch()
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={getAttendanceStatusBadgeVariant(record.status)}>
                          {record.status}
                        </Badge>
                        {record.corrected_at ? (
                          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                            Corrected
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {typeof record.similarity_score === 'number'
                        ? record.similarity_score.toFixed(4)
                        : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function CorrectionsTab() {
  const [statusFilter, setStatusFilter] = useState('PENDING')
  const correctionsQuery = useAttendanceCorrectionsQuery({
    status: statusFilter || undefined,
    limit: 50,
    offset: 0,
  })
  const reviewMutation = useReviewCorrectionMutation()
  const [rejectTarget, setRejectTarget] = useState<AttendanceCorrection | null>(null)
  const [rejectError, setRejectError] = useState<string | null>(null)
  const [rejectFieldError, setRejectFieldError] = useState<string | null>(null)

  const items = correctionsQuery.data?.items ?? []

  const clearRejectErrors = () => {
    setRejectError(null)
    setRejectFieldError(null)
  }

  const openRejectDialog = (item: AttendanceCorrection) => {
    clearRejectErrors()
    setRejectTarget(item)
  }

  const closeRejectDialog = () => {
    setRejectTarget(null)
    clearRejectErrors()
  }

  const handleConfirmReject = async (reason: string) => {
    if (!rejectTarget) {
      return
    }
    clearRejectErrors()
    try {
      await reviewMutation.mutateAsync({
        id: rejectTarget.id,
        payload: { status: 'REJECTED', review_note: reason },
      })
      closeRejectDialog()
    } catch (err) {
      // toast alone is hidden behind the native dialog top layer
      const fieldError = getApiFieldError(err, 'review_note')
      setRejectFieldError(fieldError)
      setRejectError(
        fieldError ? null : getAttendanceErrorMessage(err, 'Unable to review attendance correction.'),
      )
    }
  }

  // load attendance rows for the same date span so "current vs proposed" times stay accurate
  const attendanceRange = useMemo(() => {
    const dates = items
      .map((item) => item.attendance_date)
      .filter((value): value is string => Boolean(value))
      .sort()
    if (dates.length === 0) {
      const month = startAndEndOfCurrentWibMonth()
      return { start_date: month.start_date, end_date: month.end_date }
    }
    return { start_date: dates[0], end_date: dates[dates.length - 1] }
  }, [items])

  const attendancesQuery = useAttendancesQuery(
    {
      start_date: attendanceRange.start_date,
      end_date: attendanceRange.end_date,
      limit: 200,
      offset: 0,
    },
    correctionsQuery.isSuccess,
  )

  const attendanceById = useMemo(() => {
    const map = new Map<string, AttendanceRecord>()
    for (const item of attendancesQuery.data?.items ?? []) {
      map.set(item.id, item)
    }
    return map
  }, [attendancesQuery.data?.items])

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <CardTitle className="text-lg">Correction Approvals</CardTitle>
            <CardDescription>
              Compare proposed times against the current attendance record, then approve or reject.
            </CardDescription>
          </div>
          <div className="w-full max-w-xs space-y-2">
            <Label htmlFor="correction_status_filter">Status Filter</Label>
            <Select
              id="correction_status_filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All</option>
              <option value="PENDING">PENDING</option>
              <option value="APPROVED">APPROVED</option>
              <option value="REJECTED">REJECTED</option>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {correctionsQuery.isLoading ? (
          <RowsSkeleton />
        ) : correctionsQuery.isError ? (
          <ErrorBanner
            message={getAttendanceErrorMessage(
              correctionsQuery.error,
              'Unable to load correction requests.',
            )}
            onRetry={() => {
              void correctionsQuery.refetch()
            }}
          />
        ) : items.length === 0 ? (
          <EmptyState message="No correction requests for the selected status." />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Current Times</TableHead>
                  <TableHead>Proposed Times</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => {
                  const current = attendanceById.get(item.attendance_id)
                  const isPending = item.status === 'PENDING'
                  const reviewingThis =
                    reviewMutation.isPending && reviewMutation.variables?.id === item.id

                  return (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium text-foreground">
                            {item.employee_name ?? 'Unknown'}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {item.employee_nik ?? item.employee_id}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          <span>{item.attendance_date ?? '—'}</span>
                          {item.attendance_status ? (
                            <Badge
                              variant={getAttendanceStatusBadgeVariant(item.attendance_status)}
                              className="w-fit"
                            >
                              {item.attendance_status}
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {current
                          ? `${formatWibDateTime(current.clock_in)} → ${formatWibDateTime(current.clock_out)}`
                          : 'Current times unavailable'}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-foreground">
                        {item.proposed_clock_in
                          ? formatWibDateTime(item.proposed_clock_in)
                          : 'unchanged'}{' '}
                        →{' '}
                        {item.proposed_clock_out
                          ? formatWibDateTime(item.proposed_clock_out)
                          : 'unchanged'}
                      </TableCell>
                      <TableCell className="max-w-56 truncate text-xs text-muted-foreground">
                        {item.reason}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant={getCorrectionStatusBadgeVariant(item.status)}>
                            {item.status}
                          </Badge>
                          {item.status === 'REJECTED' ? (
                            <ReasonText text={item.review_note} />
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {isPending ? (
                          <div className="flex justify-end gap-1">
                            <IconButton
                              label="Approve"
                              aria-label={`Approve correction for ${item.employee_name ?? 'employee'}`}
                              className="text-primary hover:text-primary"
                              disabled={reviewMutation.isPending}
                              onClick={() => {
                                void reviewMutation.mutateAsync({
                                  id: item.id,
                                  payload: { status: 'APPROVED' },
                                })
                              }}
                              icon={
                                reviewingThis ? (
                                  <Loader2 className="animate-spin" aria-hidden="true" />
                                ) : (
                                  <Check aria-hidden="true" />
                                )
                              }
                            />
                            <IconButton
                              label="Reject"
                              aria-label={`Reject correction for ${item.employee_name ?? 'employee'}`}
                              destructive
                              disabled={reviewMutation.isPending}
                              onClick={() => openRejectDialog(item)}
                              icon={<X aria-hidden="true" />}
                            />
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {item.approved_by_name
                              ? `By ${item.approved_by_name}`
                              : formatWibDateTime(item.action_at)}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <ReasonDialog
        open={rejectTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            closeRejectDialog()
          }
        }}
        title="Reject Correction Request"
        description="The employee will see your reason in their correction history."
        label="Rejection reason"
        placeholder="Explain why this correction is rejected..."
        confirmLabel="Confirm Rejection"
        isPending={reviewMutation.isPending}
        error={rejectError}
        fieldError={rejectFieldError}
        onReasonChange={clearRejectErrors}
        onConfirm={handleConfirmReject}
      >
        {rejectTarget ? (
          <div className="space-y-1 rounded-md border border-border bg-muted/50 p-3 text-sm">
            <p className="font-semibold text-foreground">
              {rejectTarget.employee_name ?? 'Unknown'} · {rejectTarget.attendance_date ?? '—'}
            </p>
            <p className="text-xs text-muted-foreground">{rejectTarget.reason}</p>
          </div>
        ) : null}
      </ReasonDialog>
    </Card>
  )
}

function SchedulesCronTab() {
  const today = toWibDateInputValue()
  const [rangeStart, setRangeStart] = useState(today)
  const [rangeEnd, setRangeEnd] = useState(today)
  const [cronDate, setCronDate] = useState(today)

  const schedulesQuery = useEmployeeSchedulesQuery({
    start_date: rangeStart || undefined,
    end_date: rangeEnd || undefined,
  })
  const employeesQuery = useEmployeesQuery({ limit: 100, offset: 0 })
  const shiftsQuery = useShiftsQuery()
  const cronLogsQuery = useCronLogsQuery(50, true)
  const upsertMutation = useUpsertSchedulesMutation()
  const runCronMutation = useRunAutoAlphaMutation()

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<ScheduleFormValues>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: {
      employee_id: '',
      shift_id: '',
      schedule_date: today,
      is_day_off: true,
    },
  })

  const isDayOff = watch('is_day_off')

  const onSubmitSchedule = handleSubmit(async (values) => {
    await upsertMutation.mutateAsync({
      items: [
        {
          employee_id: values.employee_id,
          shift_id: values.shift_id,
          schedule_date: values.schedule_date,
          is_day_off: values.is_day_off,
        },
      ],
    })
    reset({
      employee_id: values.employee_id,
      shift_id: values.shift_id,
      schedule_date: values.schedule_date,
      is_day_off: values.is_day_off,
    })
  })

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <CalendarOff className="h-5 w-5 text-primary" aria-hidden="true" />
            Employee Schedules & Day-Off
          </CardTitle>
          <CardDescription>
            Upsert special schedules (<code className="font-mono text-xs">employee_schedules</code>) including day-off overrides.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={onSubmitSchedule} noValidate>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="schedule_employee">Employee</Label>
              <Select id="schedule_employee" disabled={upsertMutation.isPending} {...register('employee_id')}>
                <option value="">Select employee</option>
                {(employeesQuery.data?.items ?? []).map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.nik})
                  </option>
                ))}
              </Select>
              {errors.employee_id ? (
                <p className="text-xs text-destructive">{errors.employee_id.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="schedule_shift">Shift</Label>
              <Select id="schedule_shift" disabled={upsertMutation.isPending} {...register('shift_id')}>
                <option value="">Select shift</option>
                {(shiftsQuery.data ?? []).map((shift) => (
                  <option key={shift.id} value={shift.id}>
                    {shift.name} ({shift.start_time.slice(0, 5)}–{shift.end_time.slice(0, 5)})
                  </option>
                ))}
              </Select>
              {errors.shift_id ? (
                <p className="text-xs text-destructive">{errors.shift_id.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="schedule_date">Schedule Date</Label>
              <Input
                id="schedule_date"
                type="date"
                disabled={upsertMutation.isPending}
                {...register('schedule_date')}
              />
              {errors.schedule_date ? (
                <p className="text-xs text-destructive">{errors.schedule_date.message}</p>
              ) : null}
            </div>

            <div className="flex items-center gap-2 sm:col-span-2">
              <input
                id="schedule_day_off"
                type="checkbox"
                className="h-4 w-4 rounded border border-input text-primary"
                checked={isDayOff}
                onChange={(e) => setValue('is_day_off', e.target.checked, { shouldValidate: true })}
                disabled={upsertMutation.isPending}
              />
              <Label htmlFor="schedule_day_off" className="font-normal">
                Mark as day off (<code className="font-mono text-xs">is_day_off</code>)
              </Label>
            </div>

            <div className="sm:col-span-2">
              <Button type="submit" disabled={isSubmitting || upsertMutation.isPending}>
                {upsertMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Saving...
                  </>
                ) : (
                  'Save Schedule'
                )}
              </Button>
            </div>
          </form>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="sched_range_start">List From</Label>
              <Input
                id="sched_range_start"
                type="date"
                value={rangeStart}
                onChange={(e) => setRangeStart(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sched_range_end">List To</Label>
              <Input
                id="sched_range_end"
                type="date"
                value={rangeEnd}
                onChange={(e) => setRangeEnd(e.target.value)}
              />
            </div>
          </div>

          {schedulesQuery.isLoading ? (
            <RowsSkeleton />
          ) : schedulesQuery.isError ? (
            <ErrorBanner
              message={getAttendanceErrorMessage(
                schedulesQuery.error,
                'Unable to load employee schedules.',
              )}
              onRetry={() => {
                void schedulesQuery.refetch()
              }}
            />
          ) : (schedulesQuery.data ?? []).length === 0 ? (
            <EmptyState message="No schedules found in the selected range." />
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Employee</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Shift</TableHead>
                    <TableHead>Day Off</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(schedulesQuery.data ?? []).map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium text-foreground">
                            {item.employee_name ?? 'Unknown'}
                          </span>
                          <span className="font-mono text-xs text-muted-foreground">
                            {item.employee_nik ?? item.employee_id}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>{item.schedule_date}</TableCell>
                      <TableCell>{item.shift_name ?? item.shift_id}</TableCell>
                      <TableCell>
                        <Badge variant={item.is_day_off ? 'warning' : 'success'}>
                          {item.is_day_off ? 'YES' : 'NO'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <TimerReset className="h-5 w-5 text-primary" aria-hidden="true" />
            Simulate Cron Auto-Alpha (23:59 WIB)
          </CardTitle>
          <CardDescription>
            Manually trigger the daily auto-alpha evaluation for a selected date without waiting for
            the scheduler.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-2">
              <Label htmlFor="cron_date">Target Date</Label>
              <Input
                id="cron_date"
                type="date"
                value={cronDate}
                onChange={(e) => setCronDate(e.target.value)}
                disabled={runCronMutation.isPending}
              />
            </div>
            <Button
              type="button"
              disabled={runCronMutation.isPending || !cronDate}
              onClick={() => {
                void runCronMutation.mutateAsync({ date: cronDate })
              }}
            >
              {runCronMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Running...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" aria-hidden="true" />
                  Run Auto-Alpha
                </>
              )}
            </Button>
          </div>

          <div>
            <h3 className="mb-3 text-sm font-semibold text-foreground">Cron Execution Logs</h3>
            {cronLogsQuery.isLoading ? (
              <RowsSkeleton />
            ) : cronLogsQuery.isError ? (
              <ErrorBanner
                message={getAttendanceErrorMessage(
                  cronLogsQuery.error,
                  'Unable to load cron logs.',
                )}
                onRetry={() => {
                  void cronLogsQuery.refetch()
                }}
              />
            ) : (cronLogsQuery.data ?? []).length === 0 ? (
              <EmptyState message="No cron executions logged yet for this company." />
            ) : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Executed At</TableHead>
                      <TableHead>Job</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Processed</TableHead>
                      <TableHead>Error</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(cronLogsQuery.data ?? []).map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="text-xs">
                          {formatWibDateTime(log.executed_at)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{log.job_name}</TableCell>
                        <TableCell>
                          <Badge
                            variant={log.status === 'SUCCESS' ? 'success' : 'destructive'}
                          >
                            {log.status}
                          </Badge>
                        </TableCell>
                        <TableCell>{log.records_processed}</TableCell>
                        <TableCell className="max-w-48 truncate text-xs text-muted-foreground">
                          {log.error_message ?? '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}

function RowsSkeleton() {
  return (
    <div className="space-y-2">
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-10 w-full" />
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
      {message}
    </div>
  )
}

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-2">
        <span>{message}</span>
        <Button type="button" size="sm" variant="outline" className="w-fit" onClick={onRetry}>
          Retry
        </Button>
      </div>
    </div>
  )
}
