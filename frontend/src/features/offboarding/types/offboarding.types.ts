export type OffboardingStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'COMPLETED'

export type OffboardingDecision = 'APPROVED' | 'REJECTED'

export type OffboardingStatusFilter = OffboardingStatus | 'ALL'

export interface ClearanceItem {
  key: string
  label: string
  done: boolean
  note?: string
}

export interface OffboardingRequest {
  id: string
  company_id: string
  employee_id: string
  employee_name?: string
  employee_nik?: string
  department_name?: string
  position_name?: string
  resignation_date: string
  last_working_day: string
  reason: string
  status: OffboardingStatus
  review_note: string | null
  reviewed_by: string | null
  reviewer_name?: string | null
  reviewed_at: string | null
  clearance_items: ClearanceItem[]
  completed_at: string | null
  created_at: string
  updated_at: string
}

export interface CreateOffboardingRequestPayload {
  resignation_date: string
  last_working_day: string
  reason: string
}

export interface ReviewOffboardingPayload {
  decision: OffboardingDecision
  review_note?: string | null
}

export interface UpdateOffboardingClearancePayload {
  clearance_items: ClearanceItem[]
}
