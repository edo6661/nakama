export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'

export type LeaveReviewDecision = 'APPROVED' | 'REJECTED'

export type LeaveApprovalStatusFilter = 'ALL' | LeaveStatus

export interface LeaveBalance {
  id: string
  company_id: string
  employee_id: string
  leave_type_id: string
  leave_type_name?: string
  period_year: number
  balance: number
  used: number
  remaining: number
  created_at: string
}

export interface LeaveRequest {
  id: string
  company_id: string
  employee_id: string
  employee_nik?: string
  employee_name?: string
  leave_type_id: string
  leave_type_name?: string
  start_date: string
  end_date: string
  total_days: number
  reason: string
  attachment_url: string | null
  status: LeaveStatus
  approved_by: string | null
  approved_by_name?: string | null
  action_at: string | null
  // reviewer's reject reason; null on pending/approved/old rows
  review_note?: string | null
  created_at: string
}

export interface WorkingDaysPreview {
  start_date: string
  end_date: string
  work_days_per_week: number
  effective_working_days: number
}

export interface LeaveAttachmentURL {
  url: string
  expires_in: number
}

export interface AllocateBalancesResult {
  period_year: number
  rows_inserted: number
  employees_covered: number
}

export interface SubmitLeavePayload {
  leave_type_id: string
  start_date: string
  end_date: string
  reason: string
  attachment?: File | null
}

export interface ReviewLeavePayload {
  decision: LeaveReviewDecision
  // required (5-500 chars) by the backend when rejecting
  review_note?: string
}

export interface AllocateBalancesPayload {
  period_year?: number
}
