import type {
  AllocateBalancesPayload,
  AllocateBalancesResult,
  LeaveApprovalStatusFilter,
  LeaveAttachmentURL,
  LeaveBalance,
  LeaveRequest,
  ReviewLeavePayload,
  SubmitLeavePayload,
  WorkingDaysPreview,
} from '@/features/leave/types/leave.types'
import { apiClient, unwrapApiData } from '@/lib/api'
import type { ApiEnvelope } from '@/types/api'

function buildSubmitLeaveFormData(payload: SubmitLeavePayload): FormData {
  const formData = new FormData()
  formData.append('leave_type_id', payload.leave_type_id)
  formData.append('start_date', payload.start_date)
  formData.append('end_date', payload.end_date)
  formData.append('reason', payload.reason)
  if (payload.attachment) {
    formData.append('attachment', payload.attachment, payload.attachment.name)
  }
  return formData
}

export async function getMyLeaveBalances(periodYear?: number): Promise<LeaveBalance[]> {
  const response = await apiClient.get<ApiEnvelope<LeaveBalance[]>>('/leaves/balances/me', {
    params: periodYear ? { period_year: periodYear } : undefined,
  })
  return unwrapApiData(response.data.data, 'Empty leave balances response from server')
}

export async function allocateLeaveBalances(
  payload: AllocateBalancesPayload = {},
): Promise<AllocateBalancesResult> {
  const response = await apiClient.post<ApiEnvelope<AllocateBalancesResult>>(
    '/leaves/balances/allocate',
    payload.period_year ? { period_year: payload.period_year } : {},
  )
  return unwrapApiData(response.data.data, 'Empty leave allocation response from server')
}

export async function previewWorkingDays(
  startDate: string,
  endDate: string,
): Promise<WorkingDaysPreview> {
  const response = await apiClient.get<ApiEnvelope<WorkingDaysPreview>>('/leaves/calculate-days', {
    params: {
      start_date: startDate,
      end_date: endDate,
    },
  })
  return unwrapApiData(response.data.data, 'Empty working days preview response from server')
}

export async function submitLeaveRequest(payload: SubmitLeavePayload): Promise<LeaveRequest> {
  const body = payload.attachment
    ? buildSubmitLeaveFormData(payload)
    : {
        leave_type_id: payload.leave_type_id,
        start_date: payload.start_date,
        end_date: payload.end_date,
        reason: payload.reason,
      }

  const response = await apiClient.post<ApiEnvelope<LeaveRequest>>('/leaves/requests', body)
  return unwrapApiData(response.data.data, 'Empty submit leave response from server')
}

export async function listMyLeaveRequests(year?: number): Promise<LeaveRequest[]> {
  const response = await apiClient.get<ApiEnvelope<LeaveRequest[]>>('/leaves/requests/me', {
    params: year ? { year } : undefined,
  })
  return unwrapApiData(response.data.data, 'Empty leave requests response from server')
}

export async function getLeaveAttachmentUrl(requestId: string): Promise<LeaveAttachmentURL> {
  const response = await apiClient.get<ApiEnvelope<LeaveAttachmentURL>>(
    `/leaves/requests/${requestId}/attachment-url`,
  )
  return unwrapApiData(response.data.data, 'Empty attachment URL response from server')
}

export async function cancelLeaveRequest(requestId: string): Promise<LeaveRequest> {
  const response = await apiClient.delete<ApiEnvelope<LeaveRequest>>(
    `/leaves/requests/${requestId}`,
  )
  return unwrapApiData(response.data.data, 'Empty cancel leave response from server')
}

export async function listLeaveApprovals(
  status?: LeaveApprovalStatusFilter,
  month?: string,
): Promise<LeaveRequest[]> {
  const params: Record<string, string> = {}
  if (status) {
    params.status = status
  }
  if (month) {
    params.month = month
  }
  const response = await apiClient.get<ApiEnvelope<LeaveRequest[]>>('/leaves/approvals', {
    params: Object.keys(params).length > 0 ? params : undefined,
  })
  const items = unwrapApiData(response.data.data, 'Empty leave approvals response from server')
  if (status && status !== 'ALL') {
    return items.filter((item) => item.status === status)
  }
  return items
}

export async function reviewLeaveRequest(
  requestId: string,
  payload: ReviewLeavePayload,
): Promise<LeaveRequest> {
  const response = await apiClient.patch<ApiEnvelope<LeaveRequest>>(
    `/leaves/requests/${requestId}/review`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty review leave response from server')
}
