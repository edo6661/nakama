import {
  AlertCircle,
  Ban,
  CalendarClock,
  CalendarRange,
  CheckSquare,
  ExternalLink,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  UserX,
} from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { FilePreviewDialog } from '@/components/ui/file-preview-dialog'
import { IconButton } from '@/components/ui/icon-button'
import { InlineAlert } from '@/components/ui/inline-alert'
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
import { useAuth } from '@/features/auth/hooks/useAuth'
import { useMyProfileQuery } from '@/features/employees/hooks/useEmployees'
import { LeaveBalanceCards } from '@/features/leave/components/LeaveBalanceCards'
import { LeaveRequestDialog } from '@/features/leave/components/LeaveRequestDialog'
import { TeamLeaveCalendar } from '@/features/leave/components/TeamLeaveCalendar'
import {
  formatLeaveDateRange,
  formatLeaveWibDateTime,
  getCurrentWibYear,
  getLeaveStatusBadgeVariant,
  getLeaveStatusLabel,
  getPendingDaysByLeaveType,
} from '@/features/leave/components/leaveUtils'
import {
  getLeaveErrorMessage,
  getReportsToRequiredMessage,
  useCancelLeaveMutation,
  useMyLeaveBalancesQuery,
  useMyLeaveRequestsQuery,
  useOpenLeaveAttachmentMutation,
} from '@/features/leave/hooks/useLeave'
import type { LeaveRequest } from '@/features/leave/types/leave.types'
import { getFileExtension } from '@/lib/filePreview'
import { usePresignedFilePreview } from '@/lib/usePresignedFilePreview'
import { cn } from '@/lib/utils'

function ExpandableReason({ text }: { text: string }) {
  const { t: tCommon } = useTranslation('common')
  const [expanded, setExpanded] = useState(false)
  const value = text.trim()
  const isLong = value.length > 90

  return (
    <div className="text-sm text-muted-foreground">
      <p className={cn('wrap-break-word whitespace-normal', !expanded && 'line-clamp-2')}>{value}</p>
      {isLong ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-0.5 inline-flex min-h-7 cursor-pointer items-center py-0.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          {expanded ? tCommon('labels.showLess') : tCommon('labels.showMore')}
        </button>
      ) : null}
    </div>
  )
}

export function LeavePage() {
  const { t } = useTranslation('leave')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const currentYear = useMemo(() => getCurrentWibYear(), [])
  const [selectedYear, setSelectedYear] = useState<number>(currentYear)
  const [activeView, setActiveView] = useState<'overview' | 'calendar'>('overview')
  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [isRequestDialogOpen, setIsRequestDialogOpen] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<LeaveRequest | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)

  const yearOptions = useMemo(() => [currentYear - 1, currentYear, currentYear + 1], [currentYear])

  const balancesQuery = useMyLeaveBalancesQuery(selectedYear)
  const requestsQuery = useMyLeaveRequestsQuery(selectedYear)
  const profileQuery = useMyProfileQuery()
  const cancelMutation = useCancelLeaveMutation()
  const { mutateAsync: fetchAttachmentUrl } = useOpenLeaveAttachmentMutation()

  const fetchPreviewUrl = useCallback(
    async (req: LeaveRequest) => {
      const res = await fetchAttachmentUrl(req.id)
      return res.url
    },
    [fetchAttachmentUrl],
  )

  const formatPreviewError = useCallback(
    (err: unknown) => getLeaveErrorMessage(err, t('attachment.openFailed')),
    [t],
  )

  const filePreview = usePresignedFilePreview<LeaveRequest>({
    fetchUrl: fetchPreviewUrl,
    formatError: formatPreviewError,
  })

  const previewFileName = useMemo(() => {
    if (!filePreview.target) {
      return null
    }
    const ext =
      getFileExtension(filePreview.target.attachment_url) || getFileExtension(filePreview.url)
    const typeName = filePreview.target.leave_type_name || t('fallback.leaveType')
    return `${t('attachment.fileName', { type: typeName })}${ext}`
  }, [filePreview.target, filePreview.url, t])

  const balances = balancesQuery.data ?? []
  const requests = useMemo(() => requestsQuery.data ?? [], [requestsQuery.data])
  const filteredRequests = useMemo(() => {
    if (statusFilter === 'ALL') {
      return requests
    }
    return requests.filter((req) => req.status === statusFilter)
  }, [requests, statusFilter])
  const canAccessApprovals = user?.active_role === 'HC' || user?.is_manager === true
  const isHC = user?.active_role === 'HC'
  // backend stays the source of truth; this only pre-empts a guaranteed REPORTS_TO_REQUIRED
  const isMissingManager = profileQuery.data !== undefined && !profileQuery.data.reports_to_id

  const pendingDaysByType = useMemo(
    () => getPendingDaysByLeaveType(requests, selectedYear),
    [requests, selectedYear],
  )

  const handleOpenAttachment = (request: LeaveRequest) => {
    void filePreview.openPreview(request)
  }

  const handleConfirmCancel = async () => {
    if (!cancelTarget) {
      return
    }
    setCancelError(null)
    try {
      await cancelMutation.mutateAsync(cancelTarget.id)
      setCancelTarget(null)
    } catch (err) {
      // toast alone is hidden behind the native dialog top layer, so surface it inline
      setCancelError(getLeaveErrorMessage(err, t('page.cancel.failedFallback')))
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-16">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              {t('page.badge')}
            </Badge>
            <Badge variant="outline">{t('page.yearBadge', { year: selectedYear })}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('page.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('page.description')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeView === 'overview' ? (
            <div className="w-28">
              <Select
                aria-label={t('page.yearFilterLabel')}
                value={String(selectedYear)}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
              >
                {yearOptions.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          {canAccessApprovals ? (
            <Link to="/leaves/approvals" className={cn(buttonVariants({ variant: 'outline' }))}>
              <CheckSquare className="h-4 w-4" aria-hidden="true" />
              {t('page.approvalQueue')}
            </Link>
          ) : null}

          <Button onClick={() => setIsRequestDialogOpen(true)} disabled={isMissingManager}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('page.requestLeave')}
          </Button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label={t('page.viewTabsLabel')}
        className="inline-flex w-fit rounded-lg border border-border bg-muted/40 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'overview'}
          onClick={() => setActiveView('overview')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            activeView === 'overview'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <CalendarClock className="h-4 w-4" aria-hidden="true" />
          {t('page.tabs.overview')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'calendar'}
          onClick={() => setActiveView('calendar')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            activeView === 'calendar'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <CalendarRange className="h-4 w-4" aria-hidden="true" />
          {canAccessApprovals ? t('page.tabs.teamCalendar') : t('page.tabs.calendar')}
        </button>
      </div>

      {activeView === 'calendar' ? (
        <TeamLeaveCalendar canViewTeam={canAccessApprovals} scope="leave" />
      ) : (
        <>

      {isMissingManager && profileQuery.data ? (
        <div
          role="status"
          className="flex flex-col items-start justify-between gap-3 rounded-md border border-warning/40 bg-warning/10 p-4 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <UserX className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                {t('page.missingManager.title')}
              </p>
              <p className="text-sm text-muted-foreground">
                {getReportsToRequiredMessage(user?.active_role)}
              </p>
            </div>
          </div>
          <Link
            to={isHC ? `/employees/${profileQuery.data.id}` : '/profile'}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'shrink-0')}
          >
            {isHC ? t('page.missingManager.openProfileHc') : t('page.missingManager.viewProfile')}
          </Link>
        </div>
      ) : null}

      <section aria-labelledby="leave-balances-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="leave-balances-heading" className="text-base font-semibold text-foreground">
            {t('page.ledger.title', { year: selectedYear })}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              void balancesQuery.refetch()
              void requestsQuery.refetch()
            }}
            disabled={balancesQuery.isFetching || requestsQuery.isFetching}
          >
            <RefreshCw
              className={cn(
                'h-3.5 w-3.5',
                (balancesQuery.isFetching || requestsQuery.isFetching) && 'animate-spin',
              )}
              aria-hidden="true"
            />
            {tCommon('actions.refresh')}
          </Button>
        </div>

        <LeaveBalanceCards
          balances={balances}
          isLoading={balancesQuery.isLoading}
          isError={balancesQuery.isError}
          errorMessage={
            balancesQuery.error
              ? getLeaveErrorMessage(balancesQuery.error, t('page.ledger.loadFailed'))
              : undefined
          }
          onRetry={() => {
            void balancesQuery.refetch()
          }}
          pendingDaysByType={pendingDaysByType}
        />
      </section>

      <Card>
        <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="text-base">{t('page.history.title')}</CardTitle>
            <CardDescription>
              {t('page.history.description', { year: selectedYear })}
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-36">
              <Select
                aria-label={t('page.history.statusFilterLabel')}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="ALL">{t('page.history.filterAll')}</option>
                <option value="PENDING">{tCommon('status.pending')}</option>
                <option value="APPROVED">{tCommon('status.approved')}</option>
                <option value="REJECTED">{tCommon('status.rejected')}</option>
                <option value="CANCELLED">{tCommon('status.cancelled')}</option>
              </Select>
            </div>
            {!requestsQuery.isLoading ? (
              <Badge variant="secondary" className="w-fit">
                {t('units.requestCount', { count: filteredRequests.length })}
              </Badge>
            ) : null}
          </div>
        </CardHeader>

        <CardContent>
          {requestsQuery.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between gap-4 rounded-md border border-border p-3"
                >
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-3 w-52" />
                  </div>
                  <Skeleton className="h-6 w-20" />
                </div>
              ))}
            </div>
          ) : requestsQuery.isError ? (
            <div className="flex flex-col items-start justify-between gap-4 rounded-md border border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {t('page.history.loadFailedTitle')}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {getLeaveErrorMessage(requestsQuery.error, t('page.history.loadFailed'))}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void requestsQuery.refetch()
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {tCommon('actions.retry')}
              </Button>
            </div>
          ) : requests.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border py-12 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Inbox className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                {t('page.history.emptyTitle', { year: selectedYear })}
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                {t('page.history.emptyDescription')}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => setIsRequestDialogOpen(true)}
                disabled={isMissingManager}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t('page.requestLeave')}
              </Button>
            </div>
          ) : filteredRequests.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border py-12 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Inbox className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                {t('page.history.emptyFilteredTitle', { year: selectedYear })}
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                {t('page.history.emptyFilteredDescription')}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => setStatusFilter('ALL')}
              >
                {t('page.history.clearFilter')}
              </Button>
            </div>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {filteredRequests.map((req) => {
                  const isOpeningThis = filePreview.isLoading && filePreview.target?.id === req.id
                  return (
                    <div
                      key={req.id}
                      className="space-y-2.5 rounded-md border border-border bg-card p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-foreground">
                            {req.leave_type_name || t('fallback.leaveType')}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatLeaveDateRange(req.start_date, req.end_date)} ·{' '}
                            <span className="font-medium text-foreground">{req.total_days}</span>{' '}
                            {t('units.workingDay', { count: req.total_days })}
                          </p>
                        </div>
                        <Badge variant={getLeaveStatusBadgeVariant(req.status)} className="shrink-0">
                          {getLeaveStatusLabel(tCommon, req.status)}
                        </Badge>
                      </div>

                      <ExpandableReason text={req.reason} />

                      {req.approved_by_name ? (
                        <p className="text-xs text-muted-foreground">
                          {t('page.history.approvedBy', { name: req.approved_by_name })}
                        </p>
                      ) : null}

                      {req.status === 'REJECTED' ? (
                        <ReasonText
                          text={req.review_note}
                          label={t('page.history.rejectionReasonLabel')}
                          className="max-w-none"
                        />
                      ) : null}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                        <span className="text-xs text-muted-foreground">
                          {t('page.history.submitted', {
                            date: formatLeaveWibDateTime(req.created_at),
                          })}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {req.attachment_url ? (
                            <IconButton
                              label={t('attachment.view')}
                              disabled={isOpeningThis}
                              onClick={() => {
                                handleOpenAttachment(req)
                              }}
                              icon={
                                isOpeningThis ? (
                                  <Loader2 className="animate-spin" aria-hidden="true" />
                                ) : (
                                  <ExternalLink aria-hidden="true" />
                                )
                              }
                            />
                          ) : null}
                          {req.status === 'PENDING' ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="text-destructive-text hover:bg-destructive/10"
                              onClick={() => {
                                setCancelError(null)
                                setCancelTarget(req)
                              }}
                              disabled={cancelMutation.isPending}
                            >
                              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('page.history.cancelRequest')}
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="hidden md:block">
                <Table aria-label={t('page.history.tableLabel')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('page.history.columns.leaveType')}</TableHead>
                      <TableHead>{t('page.history.columns.dateRange')}</TableHead>
                      <TableHead>{t('page.history.columns.duration')}</TableHead>
                      <TableHead>{t('page.history.columns.reason')}</TableHead>
                      <TableHead>{t('page.history.columns.attachment')}</TableHead>
                      <TableHead>{t('page.history.columns.status')}</TableHead>
                      <TableHead className="text-right">{t('page.history.columns.action')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredRequests.map((req) => {
                      const isOpeningThis =
                        filePreview.isLoading && filePreview.target?.id === req.id
                      return (
                        <TableRow key={req.id}>
                          <TableCell className="font-medium">
                            <div>{req.leave_type_name || t('fallback.leaveType')}</div>
                            <div className="text-xs font-normal text-muted-foreground">
                              {t('page.history.submitted', {
                                date: formatLeaveWibDateTime(req.created_at),
                              })}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">
                            {formatLeaveDateRange(req.start_date, req.end_date)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <span className="font-semibold text-foreground">{req.total_days}</span>{' '}
                            <span className="text-xs text-muted-foreground">
                              {t('units.workingDay', { count: req.total_days })}
                            </span>
                          </TableCell>
                          <TableCell className="max-w-xs">
                            <ExpandableReason text={req.reason} />
                          </TableCell>
                          <TableCell>
                            {req.attachment_url ? (
                              <IconButton
                                label={t('attachment.view')}
                                disabled={isOpeningThis}
                                onClick={() => {
                                  handleOpenAttachment(req)
                                }}
                                icon={
                                  isOpeningThis ? (
                                    <Loader2 className="animate-spin" aria-hidden="true" />
                                  ) : (
                                    <ExternalLink aria-hidden="true" />
                                  )
                                }
                              />
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col items-start gap-1">
                              <Badge variant={getLeaveStatusBadgeVariant(req.status)}>
                                {getLeaveStatusLabel(tCommon, req.status)}
                              </Badge>
                              {req.approved_by_name ? (
                                <span className="text-xs text-muted-foreground">
                                  {t('page.history.approvedBy', { name: req.approved_by_name })}
                                </span>
                              ) : null}
                              {req.status === 'REJECTED' ? (
                                <ReasonText
                                  text={req.review_note}
                                  label={t('page.history.rejectionReasonLabel')}
                                />
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            {req.status === 'PENDING' ? (
                              <IconButton
                                label={t('page.history.cancelRequest')}
                                destructive
                                onClick={() => {
                                  setCancelError(null)
                                  setCancelTarget(req)
                                }}
                                disabled={cancelMutation.isPending}
                                icon={<Ban aria-hidden="true" />}
                              />
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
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
      </Card>
        </>
      )}

      <LeaveRequestDialog
        open={isRequestDialogOpen}
        onOpenChange={setIsRequestDialogOpen}
        balances={balances}
        pendingDaysByType={pendingDaysByType}
      />

      <Dialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open && !cancelMutation.isPending) {
            setCancelTarget(null)
            setCancelError(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('page.cancel.title')}</DialogTitle>
            <DialogDescription>{t('page.cancel.description')}</DialogDescription>
          </DialogHeader>

          {cancelTarget ? (
            <div className="rounded-md border border-border bg-muted/50 p-3 text-sm">
              <p className="font-medium text-foreground">
                {t('page.cancel.summary', {
                  type: cancelTarget.leave_type_name || t('fallback.leaveType'),
                  duration: t('units.workingDayCount', { count: cancelTarget.total_days }),
                })}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatLeaveDateRange(cancelTarget.start_date, cancelTarget.end_date)}
              </p>
            </div>
          ) : null}

          {cancelError ? <InlineAlert>{cancelError}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCancelTarget(null)
                setCancelError(null)
              }}
              disabled={cancelMutation.isPending}
            >
              {t('page.cancel.keep')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                void handleConfirmCancel()
              }}
              disabled={cancelMutation.isPending}
            >
              {cancelMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('page.cancel.cancelling')}
                </>
              ) : (
                t('page.cancel.confirm')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FilePreviewDialog
        open={filePreview.open}
        onOpenChange={filePreview.onOpenChange}
        title={
          filePreview.target
            ? t('attachment.titleWithName', {
                name: filePreview.target.leave_type_name || t('fallback.leaveType'),
              })
            : t('attachment.preview')
        }
        description={
          filePreview.target
            ? `${formatLeaveDateRange(filePreview.target.start_date, filePreview.target.end_date)}`
            : undefined
        }
        url={filePreview.url}
        fileName={previewFileName}
        isLoading={filePreview.isLoading}
        errorMessage={filePreview.errorMessage}
        onRetry={filePreview.retry}
      />
    </div>
  )
}
