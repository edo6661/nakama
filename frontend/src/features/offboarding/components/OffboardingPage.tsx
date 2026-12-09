import {
  AlertCircle,
  Ban,
  Check,
  CheckSquare,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  UserCheck,
  X,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { IconButton } from '@/components/ui/icon-button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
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
import { ClearanceChecklistDialog } from '@/features/offboarding/components/ClearanceChecklistDialog'
import { CompleteOffboardingDialog } from '@/features/offboarding/components/CompleteOffboardingDialog'
import {
  formatOffboardingDate,
  formatOffboardingDateTime,
  getClearanceProgress,
  getOffboardingStatusBadgeVariant,
} from '@/features/offboarding/components/offboardingUtils'
import { ResignRequestDialog } from '@/features/offboarding/components/ResignRequestDialog'
import {
  useCancelOffboardingMutation,
  useMyOffboardingRequestsQuery,
  useOffboardingQueueQuery,
  useReviewOffboardingMutation,
} from '@/features/offboarding/hooks/useOffboarding'
import type {
  OffboardingRequest,
  OffboardingStatusFilter,
} from '@/features/offboarding/types/offboarding.types'
import { getApiErrorMessage, getApiFieldError } from '@/lib/api'
import { cn } from '@/lib/utils'

type OffboardingTab = 'queue' | 'myRequests'

const STATUS_FILTER_OPTIONS: ReadonlyArray<OffboardingStatusFilter> = [
  'ALL',
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'COMPLETED',
]

function RequestSummaryBox({ request }: { request: OffboardingRequest }) {
  const { t } = useTranslation('offboarding')
  return (
    <div className="space-y-1.5 rounded-md border border-border bg-muted/50 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold text-foreground">
          {request.employee_name || request.employee_nik || '—'}
        </span>
        <span className="text-muted-foreground">
          {formatOffboardingDate(request.resignation_date)} →{' '}
          {formatOffboardingDate(request.last_working_day)}
        </span>
      </div>
      <p className="text-foreground">{request.reason}</p>
      {request.department_name || request.position_name ? (
        <p className="text-muted-foreground">
          {[request.department_name, request.position_name].filter(Boolean).join(' · ')}
        </p>
      ) : null}
      <p className="text-muted-foreground">
        {t('table.clearance')}:{' '}
        {t('table.clearanceCount', getClearanceProgress(request.clearance_items))}
      </p>
    </div>
  )
}

function TableSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, index) => (
        <Skeleton key={index} className="h-12 w-full rounded-md" />
      ))}
    </div>
  )
}

export function OffboardingPage() {
  const { t } = useTranslation('offboarding')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()

  const isHC = user?.active_role === 'HC'
  const canReview = isHC || user?.is_manager === true

  const [activeTab, setActiveTab] = useState<OffboardingTab>(canReview ? 'queue' : 'myRequests')
  const [statusFilter, setStatusFilter] = useState<OffboardingStatusFilter>('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  const [resignDialogOpen, setResignDialogOpen] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<OffboardingRequest | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)

  const [approveTarget, setApproveTarget] = useState<OffboardingRequest | null>(null)
  const [approveError, setApproveError] = useState<string | null>(null)

  const [rejectTarget, setRejectTarget] = useState<OffboardingRequest | null>(null)
  const [rejectError, setRejectError] = useState<string | null>(null)
  const [rejectFieldError, setRejectFieldError] = useState<string | null>(null)

  const [clearanceTarget, setClearanceTarget] = useState<OffboardingRequest | null>(null)
  const [completeTarget, setCompleteTarget] = useState<OffboardingRequest | null>(null)

  const myQuery = useMyOffboardingRequestsQuery(true)
  const queueQuery = useOffboardingQueueQuery(statusFilter, canReview)

  const cancelMutation = useCancelOffboardingMutation()
  const reviewMutation = useReviewOffboardingMutation()

  const myRequests = myQuery.data ?? []
  const hasActiveRequest = myRequests.some(
    (item) => item.status === 'PENDING' || item.status === 'APPROVED',
  )

  const filteredQueue = useMemo(() => {
    const items = queueQuery.data ?? []
    const needle = searchQuery.trim().toLowerCase()
    if (!needle) return items
    return items.filter((item) => {
      const hay = [
        item.employee_name,
        item.employee_nik,
        item.department_name,
        item.position_name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return hay.includes(needle)
    })
  }, [queueQuery.data, searchQuery])

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return
    setCancelError(null)
    try {
      await cancelMutation.mutateAsync(cancelTarget.id)
      setCancelTarget(null)
    } catch (err) {
      setCancelError(getApiErrorMessage(err, t('errors.cancel')))
    }
  }

  const handleConfirmApprove = async () => {
    if (!approveTarget) return
    setApproveError(null)
    try {
      await reviewMutation.mutateAsync({
        requestId: approveTarget.id,
        payload: { decision: 'APPROVED' },
      })
      setApproveTarget(null)
    } catch (err) {
      setApproveError(getApiErrorMessage(err, t('errors.review')))
    }
  }

  const handleConfirmReject = async (reason: string) => {
    if (!rejectTarget) return
    setRejectError(null)
    setRejectFieldError(null)
    try {
      await reviewMutation.mutateAsync({
        requestId: rejectTarget.id,
        payload: { decision: 'REJECTED', review_note: reason },
      })
      setRejectTarget(null)
    } catch (err) {
      const fieldErr = getApiFieldError(err, 'review_note')
      if (fieldErr) {
        setRejectFieldError(fieldErr)
      } else {
        setRejectError(getApiErrorMessage(err, t('errors.review')))
      }
    }
  }

  const effectiveTab: OffboardingTab = canReview ? activeTab : 'myRequests'

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('page.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {canReview ? t('page.subtitle') : t('page.employeeSubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void myQuery.refetch()
              if (canReview) void queueQuery.refetch()
            }}
          >
            <RefreshCw className="h-4 w-4" />
            {t('actions.refresh')}
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={hasActiveRequest}
            title={hasActiveRequest ? t('hints.activeExists') : undefined}
            onClick={() => setResignDialogOpen(true)}
          >
            <Plus className="h-4 w-4" />
            {t('actions.submitResignation')}
          </Button>
        </div>
      </div>

      {hasActiveRequest && effectiveTab === 'myRequests' ? (
        <div className="rounded-md border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
          {t('hints.activeExists')}
        </div>
      ) : null}

      {canReview ? (
        <div
          role="tablist"
          aria-label={t('page.title')}
          className="inline-flex rounded-lg border border-border bg-muted/50 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'queue'}
            onClick={() => setActiveTab('queue')}
            className={cn(
              'cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              effectiveTab === 'queue'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t('tabs.queue')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={effectiveTab === 'myRequests'}
            onClick={() => setActiveTab('myRequests')}
            className={cn(
              'cursor-pointer rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              effectiveTab === 'myRequests'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t('tabs.myRequests')}
          </button>
        </div>
      ) : null}

      {effectiveTab === 'myRequests' ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('tabs.myRequests')}</CardTitle>
            <CardDescription>{t('page.employeeSubtitle')}</CardDescription>
          </CardHeader>
          <CardContent>
            {myQuery.isLoading ? (
              <TableSkeleton />
            ) : myQuery.isError ? (
              <InlineAlert variant="destructive">
                {getApiErrorMessage(myQuery.error, t('errors.loadMy'))}
              </InlineAlert>
            ) : myRequests.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-12 text-center">
                <Inbox className="h-10 w-10 text-muted-foreground" />
                <p className="mt-3 text-sm font-semibold text-foreground">{t('empty.myTitle')}</p>
                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                  {t('empty.myDescription')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('table.resignationDate')}</TableHead>
                      <TableHead>{t('table.lastWorkingDay')}</TableHead>
                      <TableHead>{t('table.reason')}</TableHead>
                      <TableHead>{t('table.status')}</TableHead>
                      <TableHead>{t('table.clearance')}</TableHead>
                      <TableHead className="text-right">{t('table.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {myRequests.map((item) => {
                      const progress = getClearanceProgress(item.clearance_items)
                      return (
                        <TableRow key={item.id}>
                          <TableCell className="whitespace-nowrap">
                            {formatOffboardingDate(item.resignation_date)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {formatOffboardingDate(item.last_working_day)}
                          </TableCell>
                          <TableCell className="max-w-xs">
                            <p className="line-clamp-2 wrap-break-word whitespace-normal text-sm text-foreground">
                              {item.reason}
                            </p>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Badge variant={getOffboardingStatusBadgeVariant(item.status)}>
                                {t(`status.${item.status}`)}
                              </Badge>
                              {item.status === 'REJECTED' ? (
                                <ReasonText text={item.review_note} />
                              ) : null}
                              {item.status === 'COMPLETED' && item.completed_at ? (
                                <p className="text-xs text-muted-foreground">
                                  {t('table.completedAt', {
                                    date: formatOffboardingDateTime(item.completed_at),
                                  })}
                                </p>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge variant="outline">
                              {t('table.clearanceCount', {
                                done: progress.done,
                                total: progress.total,
                              })}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {item.status === 'PENDING' ? (
                              <IconButton
                                label={t('actions.cancelRequest')}
                                icon={<Ban className="h-4 w-4" />}
                                destructive
                                onClick={() => {
                                  setCancelError(null)
                                  setCancelTarget(item)
                                }}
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
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>{t('tabs.queue')}</CardTitle>
              <CardDescription>{t('page.subtitle')}</CardDescription>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('filters.searchPlaceholder')}
                  className="pl-9 sm:w-64"
                />
              </div>
              <Select
                aria-label={t('filters.statusLabel')}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as OffboardingStatusFilter)}
                className="sm:w-44"
              >
                {STATUS_FILTER_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {t(`status.${status}`)}
                  </option>
                ))}
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            {queueQuery.isLoading ? (
              <TableSkeleton />
            ) : queueQuery.isError ? (
              <InlineAlert variant="destructive">
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{getApiErrorMessage(queueQuery.error, t('errors.loadQueue'))}</span>
                </div>
              </InlineAlert>
            ) : filteredQueue.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-12 text-center">
                <Inbox className="h-10 w-10 text-muted-foreground" />
                <p className="mt-3 text-sm font-semibold text-foreground">
                  {t('empty.queueTitle')}
                </p>
                <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                  {t('empty.queueDescription')}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('table.employee')}</TableHead>
                      <TableHead>{t('table.dates')}</TableHead>
                      <TableHead>{t('table.reason')}</TableHead>
                      <TableHead>{t('table.status')}</TableHead>
                      <TableHead>{t('table.clearance')}</TableHead>
                      <TableHead className="text-right">{t('table.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredQueue.map((item) => {
                      const progress = getClearanceProgress(item.clearance_items)
                      const isOwnRequest = Boolean(
                        user?.employee_id && item.employee_id === user.employee_id,
                      )
                      const canClearance =
                        isHC &&
                        (item.status === 'PENDING' ||
                          item.status === 'APPROVED' ||
                          item.status === 'COMPLETED')
                      const canComplete = isHC && item.status === 'APPROVED'

                      return (
                        <TableRow key={item.id}>
                          <TableCell>
                            <div className="min-w-0">
                              <p className="font-medium text-foreground">
                                {item.employee_name || '—'}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {[item.employee_nik, item.department_name, item.position_name]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-xs">
                            <p className="font-medium text-foreground">
                              {formatOffboardingDate(item.last_working_day)}
                            </p>
                            <p className="text-muted-foreground">
                              {t('table.resignationDate')}:{' '}
                              {formatOffboardingDate(item.resignation_date)}
                            </p>
                          </TableCell>
                          <TableCell className="max-w-xs">
                            <p className="line-clamp-2 wrap-break-word whitespace-normal text-sm text-foreground">
                              {item.reason}
                            </p>
                          </TableCell>
                          <TableCell>
                            <div className="space-y-1">
                              <Badge variant={getOffboardingStatusBadgeVariant(item.status)}>
                                {t(`status.${item.status}`)}
                              </Badge>
                              {item.status === 'REJECTED' ? (
                                <ReasonText text={item.review_note} />
                              ) : null}
                              {item.reviewer_name ? (
                                <p className="text-xs text-muted-foreground">
                                  {t('table.reviewedBy', { name: item.reviewer_name })}
                                </p>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge variant="outline">
                              {t('table.clearanceCount', {
                                done: progress.done,
                                total: progress.total,
                              })}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              {item.status === 'PENDING' && !isOwnRequest ? (
                                <>
                                  <IconButton
                                    label={t('actions.approve')}
                                    icon={<Check className="h-4 w-4" />}
                                    tone="success"
                                    onClick={() => {
                                      setApproveError(null)
                                      setApproveTarget(item)
                                    }}
                                  />
                                  <IconButton
                                    label={t('actions.reject')}
                                    icon={<X className="h-4 w-4" />}
                                    destructive
                                    onClick={() => {
                                      setRejectError(null)
                                      setRejectFieldError(null)
                                      setRejectTarget(item)
                                    }}
                                  />
                                </>
                              ) : null}
                              {canClearance ? (
                                <IconButton
                                  label={t('actions.clearance')}
                                  icon={<CheckSquare className="h-4 w-4" />}
                                  onClick={() => setClearanceTarget(item)}
                                />
                              ) : null}
                              {canComplete ? (
                                <IconButton
                                  label={t('actions.completeOffboarding')}
                                  icon={<UserCheck className="h-4 w-4" />}
                                  destructive
                                  onClick={() => setCompleteTarget(item)}
                                />
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <ResignRequestDialog open={resignDialogOpen} onOpenChange={setResignDialogOpen} />

      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open && !cancelMutation.isPending) {
            setCancelTarget(null)
            setCancelError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('cancelDialog.title')}</DialogTitle>
            <DialogDescription>{t('cancelDialog.description')}</DialogDescription>
          </DialogHeader>
          {cancelError ? <InlineAlert variant="destructive">{cancelError}</InlineAlert> : null}
          {cancelTarget ? <RequestSummaryBox request={cancelTarget} /> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={cancelMutation.isPending}
              onClick={() => setCancelTarget(null)}
            >
              {tCommon('actions.close')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelMutation.isPending}
              onClick={handleConfirmCancel}
            >
              {cancelMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t('actions.cancelling')}
                </>
              ) : (
                t('cancelDialog.confirm')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(approveTarget)}
        onOpenChange={(open) => {
          if (!open && !reviewMutation.isPending) {
            setApproveTarget(null)
            setApproveError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('approveDialog.title')}</DialogTitle>
            <DialogDescription>{t('approveDialog.description')}</DialogDescription>
          </DialogHeader>
          {approveError ? <InlineAlert variant="destructive">{approveError}</InlineAlert> : null}
          {approveTarget ? <RequestSummaryBox request={approveTarget} /> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={reviewMutation.isPending}
              onClick={() => setApproveTarget(null)}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              type="button"
              disabled={reviewMutation.isPending}
              onClick={handleConfirmApprove}
            >
              {reviewMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t('actions.approving')}
                </>
              ) : (
                t('approveDialog.confirm')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open && !reviewMutation.isPending) {
            setRejectTarget(null)
            setRejectError(null)
            setRejectFieldError(null)
          }
        }}
        title={t('rejectDialog.title')}
        description={t('rejectDialog.description')}
        label={t('rejectDialog.label')}
        placeholder={t('rejectDialog.placeholder')}
        confirmLabel={t('rejectDialog.confirm')}
        pendingLabel={t('actions.rejecting')}
        isPending={reviewMutation.isPending}
        error={rejectError}
        fieldError={rejectFieldError}
        onReasonChange={() => {
          setRejectError(null)
          setRejectFieldError(null)
        }}
        onConfirm={handleConfirmReject}
      >
        {rejectTarget ? <RequestSummaryBox request={rejectTarget} /> : null}
      </ReasonDialog>

      <ClearanceChecklistDialog
        request={clearanceTarget}
        open={Boolean(clearanceTarget)}
        onOpenChange={(open) => {
          if (!open) setClearanceTarget(null)
        }}
      />

      <CompleteOffboardingDialog
        request={completeTarget}
        open={Boolean(completeTarget)}
        onOpenChange={(open) => {
          if (!open) setCompleteTarget(null)
        }}
      />
    </div>
  )
}
