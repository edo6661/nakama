import {
  AlertCircle,
  CalendarDays,
  ClipboardList,
  Fingerprint,
  PencilLine,
  ScrollText,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { ReasonText } from '@/components/ui/reason-text'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { AttendanceMonthCalendar } from '@/features/attendance/components/AttendanceMonthCalendar'
import { AttendancePhotoThumbs } from '@/features/attendance/components/AttendancePhotoThumbs'
import { CorrectionRequestDialog } from '@/features/attendance/components/CorrectionRequestDialog'
import { WebcamClockWidget } from '@/features/attendance/components/WebcamClockWidget'
import {
  formatWibDateTime,
  formatWibTime,
  getAttendanceStatusBadgeVariant,
  getCorrectionStatusBadgeVariant,
  startAndEndOfCurrentWibMonth,
  summarizeMonthAttendance,
} from '@/features/attendance/components/attendanceUtils'
import {
  getAttendanceErrorMessage,
  useAttendanceCorrectionsQuery,
  useMyAttendanceHistoryQuery,
} from '@/features/attendance/hooks/useAttendance'
import type { AttendanceRecord } from '@/features/attendance/types/attendance.types'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { cn } from '@/lib/utils'

function formatProposedClocks(
  clockIn: string | null | undefined,
  clockOut: string | null | undefined,
): string {
  const inLabel = clockIn ? formatWibDateTime(clockIn) : 'unchanged'
  const outLabel = clockOut ? formatWibDateTime(clockOut) : 'unchanged'
  return `${inLabel} → ${outLabel}`
}

export function AttendancePage() {
  const { user } = useAuth()
  const monthRange = useMemo(() => startAndEndOfCurrentWibMonth(), [])
  const historyQuery = useMyAttendanceHistoryQuery({
    start_date: monthRange.start_date,
    end_date: monthRange.end_date,
    limit: 100,
    offset: 0,
  })
  // force self filter — HC/managers otherwise see company/team rows on this "My" list
  const myEmployeeId = user?.employee_id
  const correctionsQuery = useAttendanceCorrectionsQuery(
    {
      employee_id: myEmployeeId,
      limit: 50,
      offset: 0,
    },
    Boolean(myEmployeeId),
  )

  const [correctionTarget, setCorrectionTarget] = useState<AttendanceRecord | null>(null)

  const records = historyQuery.data?.items ?? []
  const correctionItems = correctionsQuery.data?.items ?? []
  const summary = useMemo(() => summarizeMonthAttendance(records), [records])
  const canManage = user?.active_role === 'HC' || user?.is_manager === true

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <Fingerprint className="h-3.5 w-3.5" aria-hidden="true" />
              Attendance
            </Badge>
            <Badge variant="outline">WIB · Asia/Jakarta</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">My Attendance</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Clock in and out with on-device face verification, review this month&apos;s history, and
            request corrections when needed.
          </p>
        </div>

        {canManage ? (
          <Link
            to="/attendance/manage"
            className={cn(buttonVariants({ variant: 'outline' }), 'w-fit')}
          >
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            Attendance Monitor
          </Link>
        ) : null}
      </div>

      <WebcamClockWidget />

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard
          title="Present"
          value={summary.present}
          description="On-time attendance this month"
          loading={historyQuery.isLoading}
        />
        <SummaryCard
          title="Late"
          value={summary.late}
          description="Clock-ins after shift tolerance"
          loading={historyQuery.isLoading}
        />
        <SummaryCard
          title="Alpha"
          value={summary.alpha}
          description="Absent without approved leave"
          loading={historyQuery.isLoading}
        />
      </div>

      <AttendanceMonthCalendar />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
                Personal History
              </CardTitle>
              <CardDescription className="mt-1">
                {monthRange.start_date} → {monthRange.end_date} ({historyQuery.data?.total ?? 0}{' '}
                records)
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {historyQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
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
                    'Unable to load attendance history.',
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
          ) : records.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
              <p className="text-sm font-medium text-foreground">No attendance records yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Clock-in today to start building this month&apos;s history.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Clock In</TableHead>
                    <TableHead>Clock Out</TableHead>
                    <TableHead>Photos</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Similarity</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {records.map((record) => (
                    <TableRow key={record.id}>
                      <TableCell className="font-medium text-foreground">
                        {record.attendance_date}
                      </TableCell>
                      <TableCell>{formatWibTime(record.clock_in)}</TableCell>
                      <TableCell>{formatWibTime(record.clock_out)}</TableCell>
                      <TableCell>
                        <AttendancePhotoThumbs
                          attendanceDate={record.attendance_date}
                          clockInPhotoUrl={record.clock_in_photo_url}
                          clockOutPhotoUrl={record.clock_out_photo_url}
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
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setCorrectionTarget(record)}
                        >
                          <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                          Request Correction
                        </Button>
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
            <ScrollText className="h-5 w-5 text-primary" aria-hidden="true" />
            My Correction Requests
          </CardTitle>
          <CardDescription className="mt-1">
            Track PENDING, APPROVED, and REJECTED attendance correction requests (
            {correctionsQuery.data?.total ?? 0} total).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {correctionsQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : correctionsQuery.isError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-2">
                <span>
                  {getAttendanceErrorMessage(
                    correctionsQuery.error,
                    'Unable to load correction requests.',
                  )}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-fit"
                  onClick={() => {
                    void correctionsQuery.refetch()
                  }}
                >
                  Retry
                </Button>
              </div>
            </div>
          ) : correctionItems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
              <p className="text-sm font-medium text-foreground">No correction requests yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Submit a correction from Personal History to see its status here.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Proposed Times</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Submitted</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {correctionItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium text-foreground">
                        {item.attendance_date ?? '—'}
                      </TableCell>
                      <TableCell className="text-xs text-foreground">
                        {formatProposedClocks(item.proposed_clock_in, item.proposed_clock_out)}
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
                      <TableCell className="text-xs text-muted-foreground">
                        {formatWibDateTime(item.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <CorrectionRequestDialog
        record={correctionTarget}
        open={Boolean(correctionTarget)}
        onOpenChange={(next) => {
          if (!next) setCorrectionTarget(null)
        }}
      />
    </div>
  )
}

function SummaryCard({
  title,
  value,
  description,
  loading,
}: {
  title: string
  value: number
  description: string
  loading: boolean
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-8 w-16" />
        ) : (
          <p className="text-3xl font-semibold tracking-tight text-foreground">{value}</p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  )
}
