import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { useAuth } from '@/features/auth/hooks/useAuth'
import type { UserRole } from '@/features/auth/types/auth.types'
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
import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'
import { openExternalUrl } from '@/lib/utils'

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
}

export function getReportsToRequiredMessage(role?: UserRole): string {
  if (role === 'HC') {
    return 'No direct manager is assigned to your profile. Set your own Reports To in Employees → your profile (choose someone other than yourself).'
  }
  return 'No direct manager is assigned to your profile. Ask HC to assign your direct manager (Reports To).'
}

export function getLeaveErrorMessage(err: unknown, fallback: string, role?: UserRole): string {
  if (err instanceof ApiRequestError) {
    const detail = isApiErrorDetail(err.error) ? err.error : undefined
    const code = detail?.code
    if (code === 'REPORTS_TO_REQUIRED') {
      return getReportsToRequiredMessage(role)
    }
    if (code === 'VALIDATION_ERROR' && detail?.fields) {
      const fieldMessages = Object.entries(detail.fields)
        .map(([field, message]) => `${field}: ${message}`)
        .join('; ')
      if (fieldMessages) {
        return fieldMessages
      }
    }
    if (code === 'INSUFFICIENT_LEAVE_BALANCE') {
      return 'Insufficient leave balance for the selected leave type and effective working days.'
    }
    if (code === 'LEAVE_DATE_OVERLAP') {
      return 'The selected date range overlaps with an existing pending or approved leave request.'
    }
    if (code === 'SELF_REVIEW_FORBIDDEN') {
      return 'You cannot approve or reject your own leave request.'
    }
    if (code === 'LEAVE_STATUS_CONFLICT') {
      return err.message || 'This leave request is no longer in PENDING status.'
    }
    if (code === 'EMPLOYEE_INACTIVE') {
      return 'Only active employees can submit leave requests.'
    }
    if (code === 'STORAGE_UNAVAILABLE') {
      return 'Attachment storage service is currently unavailable.'
    }
    if (code === 'INVALID_FILE_UPLOAD') {
      return err.message || 'Attachment must be a valid PDF, JPG, PNG, or WEBP file up to 5 MB.'
    }
  }
  return getApiErrorMessage(err, fallback)
}

function invalidateLeaveData(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: LEAVE_QUERY_KEYS.balancesRoot() })
  void queryClient.invalidateQueries({ queryKey: LEAVE_QUERY_KEYS.myRequestsRoot() })
  void queryClient.invalidateQueries({ queryKey: LEAVE_QUERY_KEYS.approvalsRoot() })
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

export function useSubmitLeaveMutation() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  return useMutation({
    mutationFn: (payload: SubmitLeavePayload) => submitLeaveRequest(payload),
    onSuccess: (created) => {
      invalidateLeaveData(queryClient)
      toast.success('Leave request submitted', {
        description: `${created.total_days} effective working day(s) scheduled from ${created.start_date} to ${created.end_date}.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to submit leave request', {
        description: getLeaveErrorMessage(err, 'Unable to submit leave request.', user?.active_role),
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
      toast.success('Leave request cancelled', {
        description: `Request from ${cancelled.start_date} to ${cancelled.end_date} has been cancelled.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to cancel leave request', {
        description: getLeaveErrorMessage(err, 'Unable to cancel leave request.'),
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
      toast.success(
        reviewed.status === 'APPROVED' ? 'Leave request approved' : 'Leave request rejected',
        {
          description:
            reviewed.status === 'APPROVED'
              ? `Approved ${reviewed.total_days} day(s) for ${reviewed.employee_name ?? 'employee'}. Leave balance has been updated.`
              : `Rejected leave request for ${reviewed.employee_name ?? 'employee'}.`,
        },
      )
    },
    onError: (err) => {
      toast.error('Failed to review leave request', {
        description: getLeaveErrorMessage(err, 'Unable to review leave request.'),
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
      toast.success('Annual leave quotas synchronized', {
        description: `Period ${result.period_year}: ${result.rows_inserted} quota record(s) initialized across ${result.employees_covered} active employee(s).`,
      })
    },
    onError: (err) => {
      toast.error('Quota synchronization failed', {
        description: getLeaveErrorMessage(err, 'Unable to allocate annual leave balances.'),
      })
    },
  })
}

export function useOpenLeaveAttachmentMutation() {
  return useMutation({
    mutationFn: (requestId: string) => getLeaveAttachmentUrl(requestId),
    onSuccess: (res) => {
      if (!openExternalUrl(res.url)) {
        toast.info('Pop-up blocked by browser', {
          description: 'Click Open File to view the leave attachment.',
          action: {
            label: 'Open File',
            onClick: () => openExternalUrl(res.url),
          },
        })
      }
    },
    onError: (err) => {
      toast.error('Unable to open attachment', {
        description: getLeaveErrorMessage(err, 'Failed to generate presigned attachment link.'),
      })
    },
  })
}
