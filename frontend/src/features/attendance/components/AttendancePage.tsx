import {
  AlertCircle,
  CalendarDays,
  ClipboardList,
  Fingerprint,
  PencilLine,
  ScrollText,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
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
import { IconButton } from '@/components/ui/icon-button'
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
  getAttendanceStatusLabel,
  getCorrectionStatusBadgeVariant,
  getCorrectionStatusLabel,
  startAndEndOfCurrentWibMonth,
  summarizeMonthAttendance,
  type AttendanceTranslator,
} from '@/features/attendance/components/attendanceUtils'
import {
  getAttendanceErrorMessage,
  useAttendanceCorrectionsQuery,
  useMyAttendanceHistoryQuery,
} from '@/features/attendance/hooks/useAttendance'
import type { AttendanceRecord } from '@/features/attendance/types/attendance.types'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'

function formatProposedClocks(
  t: AttendanceTranslator,
  clockIn: string | null | undefined,
  clockOut: string | null | undefined,
  attendanceDate?: string | null,
): string {
  const formatSide = (value: string | null | undefined) => {
    if (!value) return t('common.unchanged')
    if (attendanceDate && value.startsWith(attendanceDate)) {
      return `${formatWibTime(value)} WIB`
    }
    return formatWibDateTime(value)
  }
  return `${formatSide(clockIn)} → ${formatSide(clockOut)}`
}

export function AttendancePage() {
  const { t } = useTranslation('attendance')
  const { t: tCommon } = useTranslation('common')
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
    <div className="flex flex-col gap-6 pb-20">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <Fingerprint className="h-3.5 w-3.5" aria-hidden="true" />
              {t('page.badge')}
            </Badge>
            <Badge variant="outline">{t('page.timezoneBadge')}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('page.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('page.description')}</p>
        </div>

        {canManage ? (
          <Link
            to="/attendance/manage"
            className={cn(buttonVariants({ variant: 'outline' }), 'w-fit')}
          >
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            {t('page.monitorLink')}
          </Link>
        ) : null}
      </div>

      <WebcamClockWidget />

      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryCard
          title={t('status.present')}
          value={summary.present}
          description={t('page.summary.presentDescription')}
          loading={historyQuery.isLoading}
        />
        <SummaryCard
          title={t('status.late')}
          value={summary.late}
          description={t('page.summary.lateDescription')}
          loading={historyQuery.isLoading}
        />
        <SummaryCard
          title={t('status.alpha')}
          value={summary.alpha}
          description={t('page.summary.alphaDescription')}
          loading={historyQuery.isLoading}
        />
      </div>

      <AttendanceMonthCalendar />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle as="h2" className="flex items-center gap-2 text-lg">
                <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
                {t('page.history.title')}
              </CardTitle>
              <CardDescription className="mt-1">
                {t('page.history.range', {
                  start: monthRange.start_date,
                  end: monthRange.end_date,
                  count: historyQuery.data?.total ?? 0,
                })}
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
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-2">
                <span>
                  {getAttendanceErrorMessage(historyQuery.error, t('page.history.loadFailed'))}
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
          ) : records.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
              <p className="text-sm font-medium text-foreground">{t('page.history.emptyTitle')}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('page.history.emptyDescription')}
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {records.map((record) => (
                  <div
                    key={record.id}
                    className="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          {formatDate(record.attendance_date)}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge variant={getAttendanceStatusBadgeVariant(record.status)}>
                            {getAttendanceStatusLabel(t, record.status)}
                          </Badge>
                          {record.corrected_at ? (
                            <Badge variant="secondary" className="px-1.5 py-0 text-xs">
                              {t('common.corrected')}
                            </Badge>
                          ) : null}
                        </div>
                      </div>
                      <IconButton
                        label={t('page.history.requestCorrection')}
                        onClick={() => setCorrectionTarget(record)}
                        icon={<PencilLine aria-hidden="true" />}
                      />
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-sm">
                      <div>
                        <dt className="text-xs text-muted-foreground">{t('common.clockIn')}</dt>
                        <dd className="font-medium text-foreground">
                          {formatWibTime(record.clock_in)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">{t('common.clockOut')}</dt>
                        <dd className="font-medium text-foreground">
                          {formatWibTime(record.clock_out)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">
                          {t('page.history.similarity')}
                        </dt>
                        <dd className="font-mono text-sm text-muted-foreground">
                          {typeof record.similarity_score === 'number'
                            ? `${(record.similarity_score * 100).toFixed(1)}%`
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground">{t('page.history.photos')}</dt>
                        <dd className="mt-1">
                          <AttendancePhotoThumbs
                            attendanceDate={record.attendance_date}
                            clockInPhotoUrl={record.clock_in_photo_url}
                            clockOutPhotoUrl={record.clock_out_photo_url}
                            onRefresh={() => {
                              void historyQuery.refetch()
                            }}
                          />
                        </dd>
                      </div>
                    </dl>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-x-auto rounded-lg border border-border md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('common.date')}</TableHead>
                      <TableHead>{t('common.clockIn')}</TableHead>
                      <TableHead>{t('common.clockOut')}</TableHead>
                      <TableHead>{t('page.history.photos')}</TableHead>
                      <TableHead>{tCommon('labels.status')}</TableHead>
                      <TableHead>{t('page.history.similarity')}</TableHead>
                      <TableHead className="text-right">{t('page.history.action')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.map((record) => (
                      <TableRow key={record.id}>
                        <TableCell className="font-medium text-foreground">
                          {formatDate(record.attendance_date)}
                        </TableCell>
                        <TableCell>{formatWibTime(record.clock_in)}</TableCell>
                        <TableCell>{formatWibTime(record.clock_out)}</TableCell>
                        <TableCell>
                          <AttendancePhotoThumbs
                            attendanceDate={record.attendance_date}
                            clockInPhotoUrl={record.clock_in_photo_url}
                            clockOutPhotoUrl={record.clock_out_photo_url}
                            onRefresh={() => {
                              void historyQuery.refetch()
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={getAttendanceStatusBadgeVariant(record.status)}>
                              {getAttendanceStatusLabel(t, record.status)}
                            </Badge>
                            {record.corrected_at ? (
                              <Badge variant="secondary" className="px-1.5 py-0 text-xs">
                                {t('common.corrected')}
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-sm text-muted-foreground">
                          {typeof record.similarity_score === 'number'
                            ? `${(record.similarity_score * 100).toFixed(1)}%`
                            : '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          <IconButton
                            label={t('page.history.requestCorrection')}
                            onClick={() => setCorrectionTarget(record)}
                            icon={<PencilLine aria-hidden="true" />}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ScrollText className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('page.corrections.title')}
          </CardTitle>
          <CardDescription className="mt-1">
            {t('page.corrections.description', { count: correctionsQuery.data?.total ?? 0 })}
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
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="flex flex-col gap-2">
                <span>
                  {getAttendanceErrorMessage(correctionsQuery.error, t('page.corrections.loadFailed'))}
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
                  {tCommon('actions.retry')}
                </Button>
              </div>
            </div>
          ) : correctionItems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
              <p className="text-sm font-medium text-foreground">
                {t('page.corrections.emptyTitle')}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('page.corrections.emptyDescription')}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('common.date')}</TableHead>
                    <TableHead>{t('common.proposedTimes')}</TableHead>
                    <TableHead>{tCommon('labels.reason')}</TableHead>
                    <TableHead>{tCommon('labels.status')}</TableHead>
                    <TableHead>{t('page.corrections.submitted')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {correctionItems.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium text-foreground">
                        {item.attendance_date ? formatDate(item.attendance_date) : '—'}
                      </TableCell>
                      <TableCell className="text-sm text-foreground">
                        {formatProposedClocks(
                          t,
                          item.proposed_clock_in,
                          item.proposed_clock_out,
                          item.attendance_date,
                        )}
                      </TableCell>
                      <TableCell className="max-w-xs whitespace-normal break-words text-sm text-muted-foreground">
                        {item.reason}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant={getCorrectionStatusBadgeVariant(item.status)}>
                            {getCorrectionStatusLabel(tCommon, item.status)}
                          </Badge>
                          {item.status === 'REJECTED' ? (
                            <ReasonText text={item.review_note} />
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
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
        <CardTitle as="h2" className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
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
