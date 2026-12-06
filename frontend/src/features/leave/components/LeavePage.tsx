import {
  AlertCircle,
  Ban,
  CalendarClock,
  CheckSquare,
  ExternalLink,
  Inbox,
  Loader2,
  Plus,
  RefreshCw,
  UserX,
} from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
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
import {
  formatLeaveDateRange,
  formatLeaveWibDateTime,
  getCurrentWibYear,
  getLeaveStatusBadgeVariant,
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

export function LeavePage() {
  const { user } = useAuth()
  const currentYear = useMemo(() => getCurrentWibYear(), [])
  const [selectedYear, setSelectedYear] = useState<number>(currentYear)
  const [isRequestDialogOpen, setIsRequestDialogOpen] = useState(false)
  const [cancelTarget, setCancelTarget] = useState<LeaveRequest | null>(null)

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
    (err: unknown) => getLeaveErrorMessage(err, 'Failed to generate presigned attachment link.'),
    [],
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
    return `${filePreview.target.leave_type_name || 'Leave'} Attachment${ext}`
  }, [filePreview.target, filePreview.url])

  const balances = balancesQuery.data ?? []
  const requests = useMemo(() => requestsQuery.data ?? [], [requestsQuery.data])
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
    try {
      await cancelMutation.mutateAsync(cancelTarget.id)
      setCancelTarget(null)
    } catch {
      // toast handled by mutation
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
              Leave &amp; Time Off
            </Badge>
            <Badge variant="outline">Year {selectedYear}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            My Leave &amp; Balances
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track your annual leave ledger, calculate effective working days, and manage leave
            requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-28">
            <Select
              aria-label="Filter period year"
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

          {canAccessApprovals ? (
            <Link to="/leaves/approvals" className={cn(buttonVariants({ variant: 'outline' }))}>
              <CheckSquare className="h-4 w-4" aria-hidden="true" />
              Approval Queue
            </Link>
          ) : null}

          <Button onClick={() => setIsRequestDialogOpen(true)} disabled={isMissingManager}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Request Leave
          </Button>
        </div>
      </div>

      {isMissingManager && profileQuery.data ? (
        <div
          role="status"
          className="flex flex-col items-start justify-between gap-3 rounded-md border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <UserX className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                Leave requests need a direct manager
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
            {isHC ? 'Open my employee profile' : 'View my profile'}
          </Link>
        </div>
      ) : null}

      <section aria-labelledby="leave-balances-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="leave-balances-heading" className="text-base font-semibold text-foreground">
            Leave Quota Ledger ({selectedYear})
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
            Refresh
          </Button>
        </div>

        <LeaveBalanceCards
          balances={balances}
          isLoading={balancesQuery.isLoading}
          isError={balancesQuery.isError}
          errorMessage={
            balancesQuery.error
              ? getLeaveErrorMessage(balancesQuery.error, 'Failed to load leave balances.')
              : undefined
          }
          onRetry={() => {
            void balancesQuery.refetch()
          }}
          pendingDaysByType={pendingDaysByType}
        />
      </section>

      <Card>
        <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="text-base">Leave Request History</CardTitle>
            <CardDescription>
              Submitted leave requests for {selectedYear}. Pending requests can be cancelled before
              approval.
            </CardDescription>
          </div>
          {!requestsQuery.isLoading ? (
            <Badge variant="secondary" className="w-fit">
              {requests.length} {requests.length === 1 ? 'request' : 'requests'}
            </Badge>
          ) : null}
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
                  className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    Unable to load leave history
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {getLeaveErrorMessage(requestsQuery.error, 'Failed to fetch leave requests.')}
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
                Retry
              </Button>
            </div>
          ) : requests.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-border py-12 text-center">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Inbox className="h-5 w-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-foreground">
                No leave requests in {selectedYear}
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                You have not submitted any leave requests for this year yet.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-4"
                onClick={() => setIsRequestDialogOpen(true)}
                disabled={isMissingManager}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Request Leave
              </Button>
            </div>
          ) : (
            <Table aria-label="My leave request history">
              <TableHeader>
                <TableRow>
                  <TableHead>Leave Type</TableHead>
                  <TableHead>Date Range</TableHead>
                  <TableHead>Duration</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Attachment</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((req) => {
                  const isOpeningThis = filePreview.isLoading && filePreview.target?.id === req.id
                  return (
                    <TableRow key={req.id}>
                      <TableCell className="font-medium">
                        <div>{req.leave_type_name || 'Leave'}</div>
                        <div className="text-xs font-normal text-muted-foreground">
                          Submitted {formatLeaveWibDateTime(req.created_at)}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">
                        {formatLeaveDateRange(req.start_date, req.end_date)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <span className="font-semibold text-foreground">{req.total_days}</span>{' '}
                        <span className="text-xs text-muted-foreground">
                          {req.total_days === 1 ? 'working day' : 'working days'}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-xs">
                        <p className="line-clamp-2 text-sm text-muted-foreground" title={req.reason}>
                          {req.reason}
                        </p>
                      </TableCell>
                      <TableCell>
                        {req.attachment_url ? (
                          <IconButton
                            label="View attachment"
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
                            {req.status}
                          </Badge>
                          {req.approved_by_name ? (
                            <span className="text-[11px] text-muted-foreground">
                              by {req.approved_by_name}
                            </span>
                          ) : null}
                          {req.status === 'REJECTED' ? (
                            <ReasonText text={req.review_note} />
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {req.status === 'PENDING' ? (
                          <IconButton
                            label="Cancel request"
                            destructive
                            onClick={() => setCancelTarget(req)}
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
          )}
        </CardContent>
      </Card>

      <LeaveRequestDialog
        open={isRequestDialogOpen}
        onOpenChange={setIsRequestDialogOpen}
        balances={balances}
        pendingDaysByType={pendingDaysByType}
      />

      <Dialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCancelTarget(null)
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel Leave Request</DialogTitle>
            <DialogDescription>
              Are you sure you want to cancel this pending leave request? Once cancelled, it cannot
              be reopened.
            </DialogDescription>
          </DialogHeader>

          {cancelTarget ? (
            <div className="rounded-md border border-border bg-muted/50 p-3 text-sm">
              <p className="font-medium text-foreground">
                {cancelTarget.leave_type_name || 'Leave'} · {cancelTarget.total_days} working{' '}
                {cancelTarget.total_days === 1 ? 'day' : 'days'}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {formatLeaveDateRange(cancelTarget.start_date, cancelTarget.end_date)}
              </p>
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelTarget(null)}
              disabled={cancelMutation.isPending}
            >
              Keep Request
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
                  Cancelling...
                </>
              ) : (
                'Confirm Cancel'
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
            ? `Attachment — ${filePreview.target.leave_type_name || 'Leave Request'}`
            : 'Attachment Preview'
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
