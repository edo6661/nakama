import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { useAuth } from '@/features/auth/hooks/useAuth'
import type { UserRole } from '@/features/auth/types/auth.types'
import { DASHBOARD_QUERY_KEYS } from '@/features/dashboard/hooks/useDashboard'
import { formatLeaveDate } from '@/features/leave/components/leaveUtils'
import {
  allocateLeaveBalances,
  cancelLeaveRequest,
  getLeaveAttachmentUrl,
  getMyLeaveBalances,
  listLeaveApprovals,
  listMyLeaveRequests,
  previewWorkingDays,
  reviewLeaveRequest,
  submitLeaveRequest,
} from '@/features/leave/api/leave.api'
import type {
  AllocateBalancesPayload,
  LeaveApprovalStatusFilter,
  ReviewLeavePayload,
  SubmitLeavePayload,
} from '@/features/leave/types/leave.types'
import i18n from '@/i18n'
import { ApiRequestError, getApiErrorCode, getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'

export const LEAVE_QUERY_KEYS = {
  all: ['leave'] as const,
  balancesRoot: () => ['leave', 'balances'] as const,
  myBalances: (year?: number) => ['leave', 'balances', 'me', year ?? 'current'] as const,
  workingDaysPreview: (startDate: string, endDate: string) =>
    ['leave', 'working-days', startDate, endDate] as const,
  myRequestsRoot: () => ['leave', 'requests', 'me'] as const,
  myRequests: (year?: number) => ['leave', 'requests', 'me', year ?? 'all'] as const,
  approvalsRoot: () => ['leave', 'approvals'] as const,
  approvals: (status?: LeaveApprovalStatusFilter) =>
    ['leave', 'approvals', status ?? 'ALL'] as const,
  teamCalendar: (month: string) => ['leave', 'approvals', 'APPROVED', month] as const,
}

export function getReportsToRequiredMessage(role?: UserRole): string {
  if (role === 'HC') {
    return i18n.t('errors:code.REPORTS_TO_REQUIRED_HC')
  }
  return i18n.t('errors:code.REPORTS_TO_REQUIRED')
}

export function getLeaveErrorMessage(err: unknown, fallback: string, role?: UserRole): string {
  if (err instanceof ApiRequestError && getApiErrorCode(err) === 'REPORTS_TO_REQUIRED') {
    return getReportsToRequiredMessage(role)
  }
  return getApiErrorMessage(err, fallback)
}

function invalidateLeaveData(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: LEAVE_QUERY_KEYS.balancesRoot() })
  void queryClient.invalidateQueries({ queryKey: LEAVE_QUERY_KEYS.myRequestsRoot() })
  void queryClient.invalidateQueries({ queryKey: LEAVE_QUERY_KEYS.approvalsRoot() })
  void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
}

export function useMyLeaveBalancesQuery(year?: number, enabled = true) {
  return useQuery({
    queryKey: LEAVE_QUERY_KEYS.myBalances(year),
    queryFn: () => getMyLeaveBalances(year),
    enabled,
  })
}

export function useWorkingDaysPreviewQuery(startDate: string, endDate: string) {
  return useQuery({
    queryKey: LEAVE_QUERY_KEYS.workingDaysPreview(startDate, endDate),
    queryFn: () => previewWorkingDays(startDate, endDate),
    enabled: Boolean(startDate && endDate && endDate >= startDate),
    retry: false,
  })
}

export function useMyLeaveRequestsQuery(year?: number, enabled = true) {
  return useQuery({
    queryKey: LEAVE_QUERY_KEYS.myRequests(year),
    queryFn: () => listMyLeaveRequests(year),
    enabled,
  })
}

export function useLeaveApprovalsQuery(
  status: LeaveApprovalStatusFilter = 'PENDING',
  enabled = true,
) {
  return useQuery({
    queryKey: LEAVE_QUERY_KEYS.approvals(status),
    queryFn: () => listLeaveApprovals(status),
    enabled,
  })
}

export function useTeamLeaveCalendarQuery(month: string, enabled = true) {
  return useQuery({
    queryKey: LEAVE_QUERY_KEYS.teamCalendar(month),
    queryFn: () => listLeaveApprovals('APPROVED', month),
    enabled: Boolean(month) && enabled,
  })
}

export function useSubmitLeaveMutation() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (payload: SubmitLeavePayload) => submitLeaveRequest(payload),
    onSuccess: (created) => {
      invalidateLeaveData(queryClient)
      notify.success('leave:toast.submitted.title', {
        // plural keys are resolved here because notify only resolves exact keys
        description: i18n.t('leave:toast.submitted.description', {
          count: created.total_days,
          start: formatLeaveDate(created.start_date),
          end: formatLeaveDate(created.end_date),
        }),
      })
    },
    onError: (err) => {
      notify.error('leave:toast.submitFailed.title', {
        description: getLeaveErrorMessage(
          err,
          i18n.t('leave:request.submitFailed'),
          user?.active_role,
        ),
      })
    },
  })
}

export function useCancelLeaveMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (requestId: string) => cancelLeaveRequest(requestId),
    onSuccess: (cancelled) => {
      invalidateLeaveData(queryClient)
      notify.success('leave:toast.cancelled.title', {
        description: 'leave:toast.cancelled.description',
        descriptionValues: {
          start: formatLeaveDate(cancelled.start_date),
          end: formatLeaveDate(cancelled.end_date),
        },
      })
    },
    onError: (err) => {
      notify.error('leave:toast.cancelled.failedTitle', {
        description: 'leave:toast.cancelled.failedFallback',
        error: err,
      })
    },
  })
}

export function useReviewLeaveMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string
      payload: ReviewLeavePayload
    }) => reviewLeaveRequest(requestId, payload),
    onSuccess: (reviewed) => {
      invalidateLeaveData(queryClient)
      const name = reviewed.employee_name ?? i18n.t('leave:fallback.employee')
      if (reviewed.status === 'APPROVED') {
        notify.success('leave:toast.review.approvedTitle', {
          description: i18n.t('leave:toast.review.approvedDescription', {
            count: reviewed.total_days,
            name,
          }),
        })
        return
      }
      notify.success('leave:toast.review.rejectedTitle', {
        description: 'leave:toast.review.rejectedDescription',
        descriptionValues: { name },
      })
    },
    onError: (err) => {
      notify.error('leave:toast.review.failedTitle', {
        description: 'leave:approvals.reviewFailed',
        error: err,
      })
    },
  })
}

export function useAllocateBalancesMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: AllocateBalancesPayload = {}) => allocateLeaveBalances(payload),
    onSuccess: (result) => {
      invalidateLeaveData(queryClient)
      notify.success('leave:toast.allocate.title', {
        description: i18n.t('leave:toast.allocate.description', {
          year: result.period_year,
          records: i18n.t('leave:units.quotaRecordCount', { count: result.rows_inserted }),
          employees: i18n.t('leave:units.activeEmployeeCount', {
            count: result.employees_covered,
          }),
        }),
      })
    },
    onError: (err) => {
      notify.error('leave:toast.allocate.failedTitle', {
        description: 'leave:approvals.allocate.failed',
        error: err,
      })
    },
  })
}

export function useOpenLeaveAttachmentMutation() {
  return useMutation({
    mutationFn: (requestId: string) => getLeaveAttachmentUrl(requestId),
  })
}
