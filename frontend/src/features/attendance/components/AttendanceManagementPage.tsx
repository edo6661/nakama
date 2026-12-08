import {
  AlertCircle,
  ArrowRight,
  Check,
  ClipboardList,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react'
import { type KeyboardEvent, useMemo, useRef, useState } from 'react'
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
  toWibDateInputValue,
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
  useSearchParamsPatch,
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

const parseCorrectionStatusEnum = parseEnumParam<(typeof CORRECTION_STATUSES)[number]>(
  CORRECTION_STATUSES,
)

// empty string keeps "All" distinct from the default PENDING filter
const parseCorrectionStatus: SearchParamParser<string> = (raw) =>
  raw === '' ? '' : parseCorrectionStatusEnum(raw)

// empty keeps the "cleared date input = unbounded" behaviour distinct from the month default
const parseRecapDate: SearchParamParser<string> = (raw) =>
  raw === '' ? '' : parseIsoDateParam(raw)

export function AttendanceManagementPage() {
  const { t } = useTranslation('attendance')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const isHC = user?.active_role === 'HC'
  const [activeTab, setActiveTab] = useSearchParamState('tab', parseManageTab, 'recap')
  const tabRefs = useRef<Record<ManageTab, HTMLButtonElement | null>>({
    recap: null,
    corrections: null,
  })

  // pending total for summary & tab label; invalidate via correctionsRoot after submit/review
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

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % tabs.length
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1
    }
    if (nextIndex === null) {
      return
    }
    event.preventDefault()
    const nextTab = tabs[nextIndex].id
    setActiveTab(nextTab)
    tabRefs.current[nextTab]?.focus()
  }

  return (
    <div className="flex flex-col gap-6 pb-16 sm:pb-0">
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

      <TodaySummaryStrip
        pendingCount={pendingCount}
        pendingLoading={pendingCorrectionsQuery.isLoading}
        onOpenCorrections={() => setActiveTab('corrections')}
      />

      <div
        role="tablist"
        aria-label={t('monitor.tablistLabel')}
        className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-muted/50 p-1.5"
      >
        {tabs.map((tab, index) => {
          const isActive = resolvedTab === tab.id
          const showPendingCount = tab.id === 'corrections' && pendingCount > 0
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el
              }}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`panel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={cn(
                'inline-flex min-h-11 items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-9',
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
                <Badge variant="warning">{tCommon('status.pending')}</Badge>
              ) : null}
            </button>
          )
        })}
      </div>

      <div
        role="tabpanel"
        id={`panel-${resolvedTab}`}
        aria-labelledby={`tab-${resolvedTab}`}
      >
        {resolvedTab === 'recap' ? <RecapTab /> : <CorrectionsTab />}
      </div>
    </div>
  )
}

function TodaySummaryStrip({
  pendingCount,
  pendingLoading,
  onOpenCorrections,
}: {
  pendingCount: number
  pendingLoading: boolean
  onOpenCorrections: () => void
}) {
  const { t } = useTranslation('attendance')
  const todayWib = useMemo(() => toWibDateInputValue(), [])
  const todayQuery = useAttendancesQuery({
    start_date: todayWib,
    end_date: todayWib,
    limit: 200,
    offset: 0,
  })

  const counts = useMemo(() => {
    const items = todayQuery.data?.items ?? []
    let present = 0
    let late = 0
    let alpha = 0
    let leave = 0
    for (const item of items) {
      const status = item.status.toUpperCase()
      if (status === 'PRESENT') present += 1
      else if (status === 'LATE') late += 1
      else if (status === 'ALPHA') alpha += 1
      else if (status === 'LEAVE' || status === 'SICK') leave += 1
    }
    return { present, late, alpha, leave }
  }, [todayQuery.data?.items])

  const capped = (todayQuery.data?.total ?? 0) > (todayQuery.data?.items?.length ?? 0)
  const formatCount = (value: number) => {
    if (todayQuery.isError) return '—'
    return capped ? `${value}+` : String(value)
  }

  return (
    <section aria-label={t('monitor.summary.title')} className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{t('monitor.summary.title')}</h2>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {t('monitor.summary.dateLabel', { date: todayWib })}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <SummaryTile
          label={t('monitor.summary.present')}
          value={formatCount(counts.present)}
          loading={todayQuery.isLoading}
          tone="success"
        />
        <SummaryTile
          label={t('monitor.summary.late')}
          value={formatCount(counts.late)}
          loading={todayQuery.isLoading}
          tone="warning"
        />
        <SummaryTile
          label={t('monitor.summary.alpha')}
          value={formatCount(counts.alpha)}
          loading={todayQuery.isLoading}
          tone="destructive"
        />
        <SummaryTile
          label={t('monitor.summary.leave')}
          value={formatCount(counts.leave)}
          loading={todayQuery.isLoading}
          tone="neutral"
        />
        <button
          type="button"
          onClick={onOpenCorrections}
          className={cn(
            'col-span-2 flex flex-col justify-between rounded-lg border px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:col-span-1',
            pendingCount > 0
              ? 'border-warning/50 bg-warning/5 hover:bg-warning/10'
              : 'border-border bg-card hover:bg-muted/40',
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-muted-foreground">
              {t('monitor.summary.pendingCorrections')}
            </span>
            {pendingCount > 0 ? (
              <span className="h-2 w-2 shrink-0 rounded-full bg-warning" aria-hidden="true" />
            ) : null}
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            {pendingLoading ? (
              <Skeleton className="h-7 w-10" />
            ) : (
              <span
                className={cn(
                  'text-2xl font-bold tracking-tight tabular-nums',
                  pendingCount > 0 ? 'text-foreground' : 'text-muted-foreground',
                )}
              >
                {pendingCount}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
              {t('monitor.summary.reviewAction')}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </div>
        </button>
      </div>
    </section>
  )
}

function SummaryTile({
  label,
  value,
  loading,
  tone,
}: {
  label: string
  value: string
  loading: boolean
  tone: 'success' | 'warning' | 'destructive' | 'neutral'
}) {
  const dotClass =
    tone === 'success'
      ? 'bg-success'
      : tone === 'warning'
        ? 'bg-warning'
        : tone === 'destructive'
          ? 'bg-destructive'
          : 'bg-muted-foreground'

  return (
    <div className="flex flex-col justify-between rounded-lg border border-border bg-card px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <span className={cn('h-2 w-2 shrink-0 rounded-full', dotClass)} aria-hidden="true" />
      </div>
      <div className="mt-1.5">
        {loading ? (
          <Skeleton className="h-7 w-10" />
        ) : (
          <span
            className={cn(
              'text-2xl font-bold tracking-tight tabular-nums',
              tone === 'destructive' && value !== '0'
                ? 'text-destructive-text'
                : 'text-foreground',
            )}
          >
            {value}
          </span>
        )}
      </div>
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
  const patchSearchParams = useSearchParamsPatch()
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

  const hasActiveFilters =
    startDate !== monthRange.start_date ||
    endDate !== monthRange.end_date ||
    status !== '' ||
    search.trim() !== ''

  const handleResetFilters = () => {
    patchSearchParams({ from: null, to: null, status: null })
    setSearch('')
  }

  const totalRecords = listQuery.data?.total ?? 0
  const loadedCount = listQuery.data?.items?.length ?? 0
  const isPageCapped = totalRecords > loadedCount

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="text-lg">{t('monitor.recap.title')}</CardTitle>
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
                className={cn('pl-9', search ? 'pr-9' : undefined)}
                placeholder={t('monitor.recap.searchPlaceholder')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search ? (
                <button
                  type="button"
                  aria-label={t('monitor.recap.clearSearch')}
                  onClick={() => setSearch('')}
                  className="absolute top-1/2 right-1.5 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {t('monitor.recap.showing', {
                shown: filtered.length,
                count: totalRecords,
              })}
            </span>
            {isPageCapped ? (
              <span className="text-muted-foreground">
                · {t('monitor.recap.pageCapNotice', { limit: 100 })}
              </span>
            ) : null}
          </div>
          {hasActiveFilters ? (
            <Button type="button" size="sm" variant="outline" onClick={handleResetFilters}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('monitor.recap.resetFilters')}
            </Button>
          ) : null}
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
          <EmptyState
            message={t('monitor.recap.empty')}
            actionLabel={hasActiveFilters ? t('monitor.recap.resetFilters') : undefined}
            onAction={hasActiveFilters ? handleResetFilters : undefined}
          />
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {filtered.map((record) => (
                <div
                  key={record.id}
                  className="space-y-3 rounded-lg border border-border bg-background p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {record.employee_name ?? t('common.unknownEmployee')}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        {record.employee_nik ?? record.employee_id}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                      <Badge variant={getAttendanceStatusBadgeVariant(record.status)}>
                        {getAttendanceStatusLabel(t, record.status)}
                      </Badge>
                      {record.corrected_at ? (
                        <Badge variant="secondary">{t('common.corrected')}</Badge>
                      ) : null}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-2.5 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">{t('common.date')}</p>
                      <p className="font-mono tabular-nums text-foreground">
                        {record.attendance_date}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">{t('monitor.recap.score')}</p>
                      <p className="font-mono tabular-nums text-foreground">
                        {typeof record.similarity_score === 'number'
                          ? record.similarity_score.toFixed(4)
                          : '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">
                        {t('monitor.recap.clockInWib')}
                      </p>
                      <p className="tabular-nums text-foreground">
                        {formatWibTime(record.clock_in)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">
                        {t('monitor.recap.clockOutWib')}
                      </p>
                      <p className="tabular-nums text-foreground">
                        {formatWibTime(record.clock_out)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-2.5">
                    <span className="text-xs text-muted-foreground">
                      {t('monitor.recap.selfies')}
                    </span>
                    <AttendancePhotoThumbs
                      size="sm"
                      attendanceDate={record.attendance_date}
                      clockInPhotoUrl={record.clock_in_photo_url}
                      clockOutPhotoUrl={record.clock_out_photo_url}
                      onRefresh={() => {
                        void listQuery.refetch()
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('common.employee')}</TableHead>
                    <TableHead>{t('common.date')}</TableHead>
                    <TableHead>{t('monitor.recap.clockInWib')}</TableHead>
                    <TableHead>{t('monitor.recap.clockOutWib')}</TableHead>
                    <TableHead>{t('monitor.recap.selfies')}</TableHead>
                    <TableHead>{tCommon('labels.status')}</TableHead>
                    <TableHead className="text-right">{t('monitor.recap.score')}</TableHead>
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
                      <TableCell className="whitespace-nowrap font-mono tabular-nums">
                        {record.attendance_date}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatWibTime(record.clock_in)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatWibTime(record.clock_out)}
                      </TableCell>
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
                            <Badge variant="secondary">{t('common.corrected')}</Badge>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm tabular-nums text-muted-foreground">
                        {typeof record.similarity_score === 'number'
                          ? record.similarity_score.toFixed(4)
                          : '—'}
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
  )
}

function CorrectionsTab() {
  const { t } = useTranslation('attendance')
  const { t: tCommon } = useTranslation('common')
  const [statusFilter, setStatusFilter] = useSearchParamState(
    'c_status',
    parseCorrectionStatus,
    'PENDING',
  )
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
  const totalRequests = correctionsQuery.data?.total ?? items.length

  const clearRejectErrors = () => {
    setRejectError(null)
    setRejectFieldError(null)
  }

  const openRejectDialog = (item: AttendanceCorrection) => {
    // blur active trigger so any open tooltip dismisses before top-layer dialog opens
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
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
            <CardTitle as="h2" className="text-lg">{t('monitor.corrections.title')}</CardTitle>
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
      <CardContent className="space-y-4">
        {!correctionsQuery.isLoading && !correctionsQuery.isError ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Filter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              {t('monitor.corrections.showing', {
                shown: items.length,
                count: totalRequests,
              })}
            </span>
          </div>
        ) : null}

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
          <EmptyState
            message={t('monitor.corrections.empty')}
            actionLabel={statusFilter !== '' ? t('monitor.corrections.showAllStatuses') : undefined}
            onAction={statusFilter !== '' ? () => setStatusFilter('') : undefined}
          />
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {items.map((item) => {
                const current = attendanceById.get(item.attendance_id)
                const isPending = item.status === 'PENDING'
                const approvingThis =
                  reviewMutation.isPending &&
                  reviewMutation.variables?.id === item.id &&
                  reviewMutation.variables?.payload.status === 'APPROVED'

                return (
                  <div
                    key={item.id}
                    className="space-y-3 rounded-lg border border-border bg-background p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground">
                          {item.employee_name ?? t('common.unknownEmployee')}
                        </p>
                        <p className="font-mono text-xs text-muted-foreground">
                          {item.employee_nik ?? item.employee_id}
                        </p>
                      </div>
                      <Badge variant={getCorrectionStatusBadgeVariant(item.status)}>
                        {getCorrectionStatusLabel(tCommon, item.status)}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-mono tabular-nums text-foreground">
                        {item.attendance_date ?? '—'}
                      </span>
                      {item.attendance_status ? (
                        <Badge variant={getAttendanceStatusBadgeVariant(item.attendance_status)}>
                          {getAttendanceStatusLabel(t, item.attendance_status)}
                        </Badge>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-1 gap-2 border-t border-border pt-2.5 text-sm">
                      <div>
                        <p className="text-xs text-muted-foreground">
                          {t('monitor.corrections.currentTimesWib')}
                        </p>
                        {attendancesQuery.isLoading ? (
                          <Skeleton className="mt-1 h-4 w-40" />
                        ) : current ? (
                          <div className="space-y-0.5 tabular-nums text-muted-foreground">
                            <p>
                              {t('monitor.corrections.inLabel')}: {formatWibDateTime(current.clock_in)}
                            </p>
                            <p>
                              {t('monitor.corrections.outLabel')}: {formatWibDateTime(current.clock_out)}
                            </p>
                          </div>
                        ) : (
                          <p className="text-muted-foreground">
                            {t('monitor.corrections.currentUnavailable')}
                          </p>
                        )}
                      </div>

                      <div>
                        <p className="text-xs text-muted-foreground">
                          {t('monitor.corrections.proposedTimesWib')}
                        </p>
                        <div className="space-y-0.5 font-medium tabular-nums text-foreground">
                          <p>
                            {t('monitor.corrections.inLabel')}:{' '}
                            {item.proposed_clock_in
                              ? formatWibDateTime(item.proposed_clock_in)
                              : t('common.unchanged')}
                          </p>
                          <p>
                            {t('monitor.corrections.outLabel')}:{' '}
                            {item.proposed_clock_out
                              ? formatWibDateTime(item.proposed_clock_out)
                              : t('common.unchanged')}
                          </p>
                        </div>
                      </div>

                      <div>
                        <p className="text-xs text-muted-foreground">{tCommon('labels.reason')}</p>
                        <p className="whitespace-normal break-words text-sm text-foreground">
                          {item.reason}
                        </p>
                      </div>

                      {item.status === 'REJECTED' ? (
                        <ReasonText text={item.review_note} />
                      ) : null}
                    </div>

                    <div className="flex items-center justify-end gap-2 border-t border-border pt-2.5">
                      {isPending ? (
                        <>
                          <IconButton
                            label={tCommon('actions.approve')}
                            aria-label={t('monitor.corrections.approveAria', {
                              name:
                                item.employee_name ?? t('monitor.corrections.employeeFallback'),
                            })}
                            className="text-primary hover:text-primary"
                            disabled={reviewMutation.isPending}
                            onClick={() => {
                              reviewMutation.mutate({
                                id: item.id,
                                payload: { status: 'APPROVED' },
                              })
                            }}
                            icon={
                              approvingThis ? (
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
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {item.approved_by_name
                            ? t('monitor.corrections.reviewedBy', { name: item.approved_by_name })
                            : formatWibDateTime(item.action_at)}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('common.employee')}</TableHead>
                    <TableHead>{t('common.date')}</TableHead>
                    <TableHead>{t('monitor.corrections.currentTimesWib')}</TableHead>
                    <TableHead>{t('monitor.corrections.proposedTimesWib')}</TableHead>
                    <TableHead>{tCommon('labels.reason')}</TableHead>
                    <TableHead>{tCommon('labels.status')}</TableHead>
                    <TableHead className="text-right">{tCommon('labels.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => {
                    const current = attendanceById.get(item.attendance_id)
                    const isPending = item.status === 'PENDING'
                    const approvingThis =
                      reviewMutation.isPending &&
                      reviewMutation.variables?.id === item.id &&
                      reviewMutation.variables?.payload.status === 'APPROVED'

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
                            <span className="whitespace-nowrap font-mono tabular-nums">
                              {item.attendance_date ?? '—'}
                            </span>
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
                        <TableCell className="text-sm text-muted-foreground">
                          {attendancesQuery.isLoading ? (
                            <Skeleton className="h-4 w-28" />
                          ) : current ? (
                            <div className="space-y-0.5 whitespace-nowrap tabular-nums">
                              <p>
                                {t('monitor.corrections.inLabel')}: {formatWibDateTime(current.clock_in)}
                              </p>
                              <p>
                                {t('monitor.corrections.outLabel')}: {formatWibDateTime(current.clock_out)}
                              </p>
                            </div>
                          ) : (
                            <span>{t('monitor.corrections.currentUnavailable')}</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm font-medium text-foreground">
                          <div className="space-y-0.5 whitespace-nowrap tabular-nums">
                            <p>
                              {t('monitor.corrections.inLabel')}:{' '}
                              {item.proposed_clock_in
                                ? formatWibDateTime(item.proposed_clock_in)
                                : t('common.unchanged')}
                            </p>
                            <p>
                              {t('monitor.corrections.outLabel')}:{' '}
                              {item.proposed_clock_out
                                ? formatWibDateTime(item.proposed_clock_out)
                                : t('common.unchanged')}
                            </p>
                          </div>
                        </TableCell>
                        <TableCell className="max-w-xs whitespace-normal break-words text-sm text-foreground">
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
                                  reviewMutation.mutate({
                                    id: item.id,
                                    payload: { status: 'APPROVED' },
                                  })
                                }}
                                icon={
                                  approvingThis ? (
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
          </>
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
    <div className="space-y-2 rounded-md border border-border p-3">
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  )
}

function EmptyState({
  message,
  actionLabel,
  onAction,
}: {
  message: string
  actionLabel?: string
  onAction?: () => void
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
      <ClipboardList className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
      <p className="text-sm text-muted-foreground">{message}</p>
      {actionLabel && onAction ? (
        <Button type="button" size="sm" variant="outline" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  )
}

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation('common')
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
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
