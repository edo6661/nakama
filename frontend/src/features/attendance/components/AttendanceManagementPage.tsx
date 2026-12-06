import {
  AlertCircle,
  Check,
  ClipboardList,
  Filter,
  Loader2,
  Search,
  X,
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
  getAttendanceStatusLabel,
  getCorrectionStatusBadgeVariant,
  getCorrectionStatusLabel,
  startAndEndOfCurrentWibMonth,
} from '@/features/attendance/components/attendanceUtils'
import {
  getAttendanceErrorMessage,
  useAttendanceCorrectionsQuery,
  useAttendancesQuery,
  useReviewCorrectionMutation,
} from '@/features/attendance/hooks/useAttendance'
import type {
  AttendanceCorrection,
  AttendanceRecord,
} from '@/features/attendance/types/attendance.types'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { getApiFieldError } from '@/lib/api'
import {
  parseEnumParam,
  parseIsoDateParam,
  useSearchParamState,
  type SearchParamParser,
} from '@/lib/searchParams'
import { cn } from '@/lib/utils'

const MANAGE_TABS = ['recap', 'corrections'] as const

type ManageTab = (typeof MANAGE_TABS)[number]

const parseManageTab = parseEnumParam<ManageTab>(MANAGE_TABS)

const RECAP_STATUSES = ['PRESENT', 'LATE', 'ALPHA', 'LEAVE', 'SICK'] as const

const CORRECTION_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const

const parseRecapStatus = parseEnumParam<(typeof RECAP_STATUSES)[number] | ''>(RECAP_STATUSES)

// empty keeps the "cleared date input = unbounded" behaviour distinct from the month default
const parseRecapDate: SearchParamParser<string> = (raw) =>
  raw === '' ? '' : parseIsoDateParam(raw)

export function AttendanceManagementPage() {
  const { t } = useTranslation('attendance')
  const { t: tCommon } = useTranslation('common')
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

  const tabs: ReadonlyArray<{ id: ManageTab; label: string }> = [
    { id: 'recap', label: t('monitor.tabs.recap') },
    { id: 'corrections', label: t('monitor.tabs.corrections') },
  ]

  const resolvedTab: ManageTab = tabs.some((tab) => tab.id === activeTab) ? activeTab : 'recap'

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
              {t('monitor.badge')}
            </Badge>
            {isHC ? (
              <Badge variant="success">{tCommon('roles.hc')}</Badge>
            ) : (
              <Badge variant="outline">{t('monitor.manager')}</Badge>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('monitor.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('monitor.description')}</p>
        </div>
        <Link to="/attendance" className={cn(buttonVariants({ variant: 'outline' }), 'w-fit')}>
          {t('monitor.back')}
        </Link>
      </div>

      <div
        role="tablist"
        aria-label={t('monitor.tablistLabel')}
        className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-muted/50 p-1.5"
      >
        {tabs.map((tab) => {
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
                {showPendingCount
                  ? t('monitor.tabs.withCount', { label: tab.label, count: pendingCount })
                  : tab.label}
              </span>
              {showPendingCount ? (
                <Badge variant="warning" className="px-1.5 py-0 text-[10px]">
                  {tCommon('status.pending')}
                </Badge>
              ) : null}
            </button>
          )
        })}
      </div>

      {resolvedTab === 'recap' ? <RecapTab /> : null}
      {resolvedTab === 'corrections' ? <CorrectionsTab /> : null}
    </div>
  )
}

function RecapTab() {
  const { t } = useTranslation('attendance')
  const { t: tCommon } = useTranslation('common')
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
        <CardTitle className="text-lg">{t('monitor.recap.title')}</CardTitle>
        <CardDescription>{t('monitor.recap.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="recap_start">{t('monitor.recap.startDate')}</Label>
            <Input
              id="recap_start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="recap_end">{t('monitor.recap.endDate')}</Label>
            <Input
              id="recap_end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="recap_status">{tCommon('labels.status')}</Label>
            <Select
              id="recap_status"
              value={status}
              onChange={(e) => setStatus(parseRecapStatus(e.target.value) ?? '')}
            >
              <option value="">{t('monitor.recap.allStatuses')}</option>
              {RECAP_STATUSES.map((option) => (
                <option key={option} value={option}>
                  {getAttendanceStatusLabel(t, option)}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="recap_search">{t('monitor.recap.search')}</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="recap_search"
                className="pl-9"
                placeholder={t('monitor.recap.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Filter className="h-3.5 w-3.5" aria-hidden="true" />
          {t('monitor.recap.showing', {
            shown: filtered.length,
            count: listQuery.data?.total ?? 0,
          })}
        </div>

        {listQuery.isLoading ? (
          <RowsSkeleton />
        ) : listQuery.isError ? (
          <ErrorBanner
            message={getAttendanceErrorMessage(listQuery.error, t('monitor.recap.loadFailed'))}
            onRetry={() => {
              void listQuery.refetch()
            }}
          />
        ) : filtered.length === 0 ? (
          <EmptyState message={t('monitor.recap.empty')} />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common.employee')}</TableHead>
                  <TableHead>{t('common.date')}</TableHead>
                  <TableHead>{t('common.clockIn')}</TableHead>
                  <TableHead>{t('common.clockOut')}</TableHead>
                  <TableHead>{t('monitor.recap.selfies')}</TableHead>
                  <TableHead>{tCommon('labels.status')}</TableHead>
                  <TableHead>{t('monitor.recap.score')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((record) => (
                  <TableRow key={record.id}>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium text-foreground">
                          {record.employee_name ?? t('common.unknownEmployee')}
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
                          {getAttendanceStatusLabel(t, record.status)}
                        </Badge>
                        {record.corrected_at ? (
                          <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                            {t('common.corrected')}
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
  const { t } = useTranslation('attendance')
  const { t: tCommon } = useTranslation('common')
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
        fieldError ? null : getAttendanceErrorMessage(err, t('monitor.corrections.reviewFailed')),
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
            <CardTitle className="text-lg">{t('monitor.corrections.title')}</CardTitle>
            <CardDescription>{t('monitor.corrections.description')}</CardDescription>
          </div>
          <div className="w-full max-w-xs space-y-2">
            <Label htmlFor="correction_status_filter">{t('monitor.corrections.statusFilter')}</Label>
            <Select
              id="correction_status_filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">{tCommon('labels.all')}</option>
              {CORRECTION_STATUSES.map((option) => (
                <option key={option} value={option}>
                  {getCorrectionStatusLabel(tCommon, option)}
                </option>
              ))}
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
              t('monitor.corrections.loadFailed'),
            )}
            onRetry={() => {
              void correctionsQuery.refetch()
            }}
          />
        ) : items.length === 0 ? (
          <EmptyState message={t('monitor.corrections.empty')} />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common.employee')}</TableHead>
                  <TableHead>{t('common.date')}</TableHead>
                  <TableHead>{t('common.currentTimes')}</TableHead>
                  <TableHead>{t('common.proposedTimes')}</TableHead>
                  <TableHead>{tCommon('labels.reason')}</TableHead>
                  <TableHead>{tCommon('labels.status')}</TableHead>
                  <TableHead className="text-right">{tCommon('labels.actions')}</TableHead>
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
                            {item.employee_name ?? t('common.unknownEmployee')}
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
                              {getAttendanceStatusLabel(t, item.attendance_status)}
                            </Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {current
                          ? `${formatWibDateTime(current.clock_in)} → ${formatWibDateTime(current.clock_out)}`
                          : t('monitor.corrections.currentUnavailable')}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-foreground">
                        {item.proposed_clock_in
                          ? formatWibDateTime(item.proposed_clock_in)
                          : t('common.unchanged')}{' '}
                        →{' '}
                        {item.proposed_clock_out
                          ? formatWibDateTime(item.proposed_clock_out)
                          : t('common.unchanged')}
                      </TableCell>
                      <TableCell className="max-w-56 truncate text-xs text-muted-foreground">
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
                      <TableCell className="text-right">
                        {isPending ? (
                          <div className="flex justify-end gap-1">
                            <IconButton
                              label={tCommon('actions.approve')}
                              aria-label={t('monitor.corrections.approveAria', {
                                name:
                                  item.employee_name ?? t('monitor.corrections.employeeFallback'),
                              })}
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
                              label={tCommon('actions.reject')}
                              aria-label={t('monitor.corrections.rejectAria', {
                                name:
                                  item.employee_name ?? t('monitor.corrections.employeeFallback'),
                              })}
                              destructive
                              disabled={reviewMutation.isPending}
                              onClick={() => openRejectDialog(item)}
                              icon={<X aria-hidden="true" />}
                            />
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {item.approved_by_name
                              ? t('monitor.corrections.reviewedBy', { name: item.approved_by_name })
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
        title={t('monitor.reject.title')}
        description={t('monitor.reject.description')}
        label={t('monitor.reject.label')}
        placeholder={t('monitor.reject.placeholder')}
        confirmLabel={t('monitor.reject.confirm')}
        isPending={reviewMutation.isPending}
        error={rejectError}
        fieldError={rejectFieldError}
        onReasonChange={clearRejectErrors}
        onConfirm={handleConfirmReject}
      >
        {rejectTarget ? (
          <div className="space-y-1 rounded-md border border-border bg-muted/50 p-3 text-sm">
            <p className="font-semibold text-foreground">
              {rejectTarget.employee_name ?? t('common.unknownEmployee')} ·{' '}
              {rejectTarget.attendance_date ?? '—'}
            </p>
            <p className="text-xs text-muted-foreground">{rejectTarget.reason}</p>
          </div>
        ) : null}
      </ReasonDialog>
    </Card>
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
  const { t } = useTranslation('common')
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-2">
        <span>{message}</span>
        <Button type="button" size="sm" variant="outline" className="w-fit" onClick={onRetry}>
          {t('actions.retry')}
        </Button>
      </div>
    </div>
  )
}
