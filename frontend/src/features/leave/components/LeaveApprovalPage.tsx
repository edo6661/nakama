import {
  AlertCircle,
  ArrowLeft,
  CalendarRange,
  Check,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  UsersRound,
  X,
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
import { useAuth } from '@/features/auth/hooks/useAuth'
import { TeamLeaveCalendar } from '@/features/leave/components/TeamLeaveCalendar'
import {
  formatLeaveDateRange,
  formatLeaveWibDateTime,
  getCurrentWibYear,
  getLeaveStatusBadgeVariant,
  getLeaveStatusLabel,
} from '@/features/leave/components/leaveUtils'
import {
  getLeaveErrorMessage,
  useAllocateBalancesMutation,
  useLeaveApprovalsQuery,
  useOpenLeaveAttachmentMutation,
  useReviewLeaveMutation,
} from '@/features/leave/hooks/useLeave'
import type {
  LeaveApprovalStatusFilter,
  LeaveRequest,
  LeaveReviewDecision,
} from '@/features/leave/types/leave.types'
import { getApiFieldError } from '@/lib/api'
import { getFileExtension } from '@/lib/filePreview'
import { usePresignedFilePreview } from '@/lib/usePresignedFilePreview'
import { cn } from '@/lib/utils'

interface ReviewDialogState {
  request: LeaveRequest
  decision: LeaveReviewDecision
}

function LeaveRequestSummary({ request }: { request: LeaveRequest }) {
  const { t } = useTranslation('leave')
  return (
    <div className="space-y-2 rounded-md border border-border bg-muted/50 p-3 text-sm">
      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-foreground">
          {request.employee_name || t('fallback.employee')}
        </span>
        <Badge variant="secondary">
          {t('units.workingDayCount', { count: request.total_days })}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        {request.leave_type_name || t('fallback.leaveType')} ·{' '}
        {formatLeaveDateRange(request.start_date, request.end_date)}
      </p>
      <p className="text-xs text-foreground">{request.reason}</p>
    </div>
  )
}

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

export function LeaveApprovalPage() {
  const { t } = useTranslation('leave')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const isHC = user?.active_role === 'HC'
  const currentYear = useMemo(() => getCurrentWibYear(), [])

  const [statusFilter, setStatusFilter] = useState<LeaveApprovalStatusFilter>('PENDING')
  const [activeView, setActiveView] = useState<'queue' | 'calendar'>('queue')
  const [searchTerm, setSearchTerm] = useState('')
  const [reviewState, setReviewState] = useState<ReviewDialogState | null>(null)
  const [isAllocateDialogOpen, setIsAllocateDialogOpen] = useState(false)
  const [reviewError, setReviewError] = useState<string | null>(null)
  const [reviewFieldError, setReviewFieldError] = useState<string | null>(null)
  const [allocateError, setAllocateError] = useState<string | null>(null)
  const [allocateYear, setAllocateYear] = useState<number>(currentYear)

  const allocateYearOptions = useMemo(
    () => [currentYear - 1, currentYear, currentYear + 1],
    [currentYear],
  )

  const approvalsQuery = useLeaveApprovalsQuery(statusFilter)
  const reviewMutation = useReviewLeaveMutation()
  const allocateMutation = useAllocateBalancesMutation()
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
    const name = t('attachment.fileNameWithEmployee', {
      employee: filePreview.target.employee_name || t('fallback.employee'),
      type: filePreview.target.leave_type_name || t('fallback.leaveType'),
    })
    return `${name}${ext}`
  }, [filePreview.target, filePreview.url, t])

  const approvals = useMemo(() => approvalsQuery.data ?? [], [approvalsQuery.data])

  const filteredApprovals = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    if (!query) {
      return approvals
    }
    return approvals.filter((item) => {
      const name = (item.employee_name ?? '').toLowerCase()
      const nik = (item.employee_nik ?? '').toLowerCase()
      const leaveType = (item.leave_type_name ?? '').toLowerCase()
      const reason = item.reason.toLowerCase()
      return (
        name.includes(query) ||
        nik.includes(query) ||
        leaveType.includes(query) ||
        reason.includes(query)
      )
    })
  }, [approvals, searchTerm])

  const handleOpenAttachment = (request: LeaveRequest) => {
    void filePreview.openPreview(request)
  }

  const handleConfirmReview = async (reviewNote?: string) => {
    if (!reviewState) {
      return
    }
    setReviewError(null)
    setReviewFieldError(null)
    try {
      await reviewMutation.mutateAsync({
        requestId: reviewState.request.id,
        payload:
          reviewState.decision === 'REJECTED'
            ? { decision: 'REJECTED', review_note: reviewNote }
            : { decision: reviewState.decision },
      })
      setReviewState(null)
    } catch (err) {
      // toast alone is hidden behind the native dialog top layer
      const fieldError = getApiFieldError(err, 'review_note')
      setReviewFieldError(fieldError)
      setReviewError(fieldError ? null : getLeaveErrorMessage(err, t('approvals.reviewFailed')))
    }
  }

  const closeReviewDialog = () => {
    setReviewState(null)
    setReviewError(null)
    setReviewFieldError(null)
  }

  const approveState = reviewState?.decision === 'APPROVED' ? reviewState : null
  const rejectState = reviewState?.decision === 'REJECTED' ? reviewState : null

  const closeAllocateDialog = (open: boolean) => {
    setIsAllocateDialogOpen(open)
    if (!open) {
      setAllocateError(null)
    }
  }

  const handleConfirmAllocate = async () => {
    setAllocateError(null)
    try {
      await allocateMutation.mutateAsync({ period_year: allocateYear })
      setIsAllocateDialogOpen(false)
    } catch (err) {
      setAllocateError(getLeaveErrorMessage(err, t('approvals.allocate.failed')))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
              {t('approvals.badge')}
            </Badge>
            {isHC ? (
              <Badge variant="secondary">{t('approvals.hcBadge')}</Badge>
            ) : (
              <Badge variant="outline">{tCommon('roles.manager')}</Badge>
            )}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('approvals.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isHC ? t('approvals.descriptionHc') : t('approvals.descriptionManager')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/leaves" className={cn(buttonVariants({ variant: 'outline' }))}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('approvals.myLeave')}
          </Link>

          {isHC ? (
            <Button onClick={() => setIsAllocateDialogOpen(true)}>
              <UsersRound className="h-4 w-4" aria-hidden="true" />
              {t('approvals.syncQuotas', { year: currentYear })}
            </Button>
          ) : null}
        </div>
      </div>

      <div
        role="tablist"
        aria-label={t('approvals.viewTabsLabel')}
        className="inline-flex w-fit rounded-lg border border-border bg-muted/40 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeView === 'queue'}
          onClick={() => setActiveView('queue')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            activeView === 'queue'
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <CheckSquare className="h-4 w-4" aria-hidden="true" />
          {t('approvals.tabs.queue')}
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
          {t('approvals.tabs.teamCalendar')}
        </button>
      </div>

      {activeView === 'calendar' ? (
        <TeamLeaveCalendar canViewTeam={true} scope="approvals" />
      ) : (
      <Card>
        <CardHeader className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle as="h2" className="text-base">
                {statusFilter === 'ALL' ? t('approvals.cardTitleAll') : t('approvals.cardTitle')}
              </CardTitle>
              {!approvalsQuery.isLoading ? (
                <Badge variant="secondary">
                  {t('units.requestCount', { count: filteredApprovals.length })}
                </Badge>
              ) : null}
            </div>
            <CardDescription>{t('approvals.cardDescription')}</CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:flex-nowrap">
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('approvals.searchPlaceholder')}
                aria-label={t('approvals.searchLabel')}
                className="pl-8"
              />
            </div>

            <div className="flex-1 sm:w-36 sm:flex-none">
              <Select
                aria-label={t('approvals.statusFilterLabel')}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as LeaveApprovalStatusFilter)}
              >
                <option value="PENDING">{t('approvals.filter.pending')}</option>
                <option value="ALL">{t('approvals.filter.all')}</option>
              </Select>
            </div>

            <Button
              variant="outline"
              size="icon"
              className="shrink-0"
              aria-label={t('approvals.refreshLabel')}
              onClick={() => {
                void approvalsQuery.refetch()
              }}
              disabled={approvalsQuery.isFetching}
            >
              <RefreshCw
                className={cn('h-4 w-4', approvalsQuery.isFetching && 'animate-spin')}
                aria-hidden="true"
              />
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {approvalsQuery.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <div
                  key={index}
                  className="flex flex-col justify-between gap-4 rounded-md border border-border p-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-4 w-44 max-w-full" />
                    <Skeleton className="h-3 w-full max-w-64" />
                  </div>
                  <div className="flex gap-2">
                    <Skeleton className="h-8 w-20" />
                    <Skeleton className="h-8 w-20" />
                  </div>
                </div>
              ))}
            </div>
          ) : approvalsQuery.isError ? (
            <div className="flex flex-col items-start justify-between gap-4 rounded-md border border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {t('approvals.loadFailedTitle')}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {getLeaveErrorMessage(approvalsQuery.error, t('approvals.loadFailed'))}
                  </p>
                </div>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void approvalsQuery.refetch()
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {tCommon('actions.retry')}
              </Button>
            </div>
          ) : filteredApprovals.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border py-12 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                {searchTerm.trim()
                  ? t('approvals.empty.noMatchTitle')
                  : t('approvals.empty.caughtUpTitle')}
              </p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                {searchTerm.trim()
                  ? t('approvals.empty.noMatchDescription')
                  : t('approvals.empty.caughtUpDescription')}
              </p>
              {searchTerm.trim() ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => setSearchTerm('')}
                >
                  {t('approvals.empty.clearSearch')}
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {filteredApprovals.map((req) => {
                  const isOwnRequest = Boolean(
                    user?.employee_id && req.employee_id === user.employee_id,
                  )
                  const isOpeningThis = filePreview.isLoading && filePreview.target?.id === req.id
                  const isPending = req.status === 'PENDING'

                  return (
                    <div
                      key={req.id}
                      className="space-y-2.5 rounded-md border border-border bg-card p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-foreground">
                            {req.employee_name || t('fallback.employee')}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {req.employee_nik
                              ? `${t('approvals.nik', { nik: req.employee_nik })} · `
                              : ''}
                            {req.leave_type_name || t('fallback.leaveType')}
                          </p>
                        </div>
                        <Badge variant={getLeaveStatusBadgeVariant(req.status)} className="shrink-0">
                          {getLeaveStatusLabel(tCommon, req.status)}
                        </Badge>
                      </div>

                      <div className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">
                          {formatLeaveDateRange(req.start_date, req.end_date)}
                        </span>{' '}
                        · {t('units.effectiveWorkingDayCount', { count: req.total_days })}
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
                          {formatLeaveWibDateTime(req.created_at)}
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
                          {!isPending ? (
                            <span className="text-xs text-muted-foreground">
                              {t('approvals.reviewed')}
                            </span>
                          ) : isOwnRequest ? (
                            <div className="flex flex-col items-end gap-0.5">
                              <Badge variant="outline">{t('approvals.ownRequest')}</Badge>
                              <span className="text-xs text-muted-foreground">
                                {t('approvals.selfApprovalDisabled')}
                              </span>
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <IconButton
                                label={tCommon('actions.approve')}
                                aria-label={t('approvals.approveFor', {
                                  name: req.employee_name || t('fallback.employee'),
                                })}
                                tone="success"
                                onClick={() =>
                                  setReviewState({ request: req, decision: 'APPROVED' })
                                }
                                disabled={reviewMutation.isPending}
                                icon={<Check aria-hidden="true" />}
                              />
                              <IconButton
                                label={tCommon('actions.reject')}
                                aria-label={t('approvals.rejectFor', {
                                  name: req.employee_name || t('fallback.employee'),
                                })}
                                destructive
                                onClick={() =>
                                  setReviewState({ request: req, decision: 'REJECTED' })
                                }
                                disabled={reviewMutation.isPending}
                                icon={<X aria-hidden="true" />}
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="hidden md:block">
                <Table aria-label={t('approvals.tableLabel')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('approvals.columns.employee')}</TableHead>
                      <TableHead>{t('approvals.columns.leaveType')}</TableHead>
                      <TableHead>{t('approvals.columns.dateRangeDays')}</TableHead>
                      <TableHead>{t('approvals.columns.reason')}</TableHead>
                      <TableHead>{t('approvals.columns.attachment')}</TableHead>
                      <TableHead>{t('approvals.columns.status')}</TableHead>
                      <TableHead className="text-right">{t('approvals.columns.decision')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredApprovals.map((req) => {
                      const isOwnRequest = Boolean(
                        user?.employee_id && req.employee_id === user.employee_id,
                      )
                      const isOpeningThis =
                        filePreview.isLoading && filePreview.target?.id === req.id
                      const isPending = req.status === 'PENDING'

                      return (
                        <TableRow key={req.id}>
                          <TableCell>
                            <div className="font-medium text-foreground">
                              {req.employee_name || t('fallback.employee')}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {req.employee_nik
                                ? `${t('approvals.nik', { nik: req.employee_nik })} · `
                                : ''}
                              {formatLeaveWibDateTime(req.created_at)}
                            </div>
                          </TableCell>
                          <TableCell className="font-medium">
                            {req.leave_type_name || t('fallback.leaveType')}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="text-sm text-foreground">
                              {formatLeaveDateRange(req.start_date, req.end_date)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {t('units.effectiveWorkingDayCount', { count: req.total_days })}
                            </div>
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
                            {!isPending ? (
                              <span className="text-xs text-muted-foreground">
                                {t('approvals.reviewed')}
                              </span>
                            ) : isOwnRequest ? (
                              <div className="inline-flex flex-col items-end gap-0.5">
                                <Badge variant="outline">{t('approvals.ownRequest')}</Badge>
                                <span className="text-xs text-muted-foreground">
                                  {t('approvals.selfApprovalDisabled')}
                                </span>
                              </div>
                            ) : (
                              <div className="inline-flex items-center justify-end gap-1">
                                <IconButton
                                  label={tCommon('actions.approve')}
                                  aria-label={t('approvals.approveFor', {
                                    name: req.employee_name || t('fallback.employee'),
                                  })}
                                  tone="success"
                                  onClick={() =>
                                    setReviewState({ request: req, decision: 'APPROVED' })
                                  }
                                  disabled={reviewMutation.isPending}
                                  icon={<Check aria-hidden="true" />}
                                />
                                <IconButton
                                  label={tCommon('actions.reject')}
                                  aria-label={t('approvals.rejectFor', {
                                    name: req.employee_name || t('fallback.employee'),
                                  })}
                                  destructive
                                  onClick={() =>
                                    setReviewState({ request: req, decision: 'REJECTED' })
                                  }
                                  disabled={reviewMutation.isPending}
                                  icon={<X aria-hidden="true" />}
                                />
                              </div>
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
      )}

      <Dialog
        open={approveState !== null}
        onOpenChange={(open) => {
          if (!open) {
            closeReviewDialog()
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('approvals.approve.title')}</DialogTitle>
            <DialogDescription>{t('approvals.approve.description')}</DialogDescription>
          </DialogHeader>

          {approveState ? <LeaveRequestSummary request={approveState.request} /> : null}

          {reviewError ? <InlineAlert>{reviewError}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeReviewDialog}
              disabled={reviewMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => {
                void handleConfirmReview()
              }}
              disabled={reviewMutation.isPending}
            >
              {reviewMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {tCommon('actions.saving')}
                </>
              ) : (
                t('approvals.approve.confirm')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={rejectState !== null}
        onOpenChange={(open) => {
          if (!open) {
            closeReviewDialog()
          }
        }}
        title={t('approvals.reject.title')}
        description={t('approvals.reject.description')}
        label={t('approvals.reject.label')}
        placeholder={t('approvals.reject.placeholder')}
        confirmLabel={t('approvals.reject.confirm')}
        isPending={reviewMutation.isPending}
        error={reviewError}
        fieldError={reviewFieldError}
        onReasonChange={() => {
          setReviewError(null)
          setReviewFieldError(null)
        }}
        onConfirm={handleConfirmReview}
      >
        {rejectState ? <LeaveRequestSummary request={rejectState.request} /> : null}
      </ReasonDialog>

      <Dialog open={isAllocateDialogOpen} onOpenChange={closeAllocateDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('approvals.allocate.title')}</DialogTitle>
            <DialogDescription>{t('approvals.allocate.description')}</DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="allocate-period-year">{t('approvals.allocate.periodYear')}</Label>
            <Select
              id="allocate-period-year"
              value={String(allocateYear)}
              disabled={allocateMutation.isPending}
              onChange={(e) => {
                setAllocateYear(Number(e.target.value))
                setAllocateError(null)
              }}
            >
              {allocateYearOptions.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </Select>
          </div>

          {allocateError ? <InlineAlert>{allocateError}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => closeAllocateDialog(false)}
              disabled={allocateMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => {
                void handleConfirmAllocate()
              }}
              disabled={allocateMutation.isPending}
            >
              {allocateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('approvals.allocate.synchronizing')}
                </>
              ) : (
                t('approvals.allocate.confirm', { year: allocateYear })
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
                name: filePreview.target.employee_name || t('fallback.employee'),
              })
            : t('attachment.preview')
        }
        description={
          filePreview.target
            ? `${filePreview.target.leave_type_name || t('fallback.leaveType')} · ${formatLeaveDateRange(filePreview.target.start_date, filePreview.target.end_date)}`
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
