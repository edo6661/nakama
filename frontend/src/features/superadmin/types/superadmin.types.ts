export type ManpowerApprovalPolicy = 'DIRECT_MANAGER' | 'HC_DEPARTMENT'

export type WorkDaysPerWeek = 5 | 6

export interface CompanySettings {
  id: string
  company_id: string
  work_days_per_week: number
  face_similarity_threshold: number
  payroll_cutoff_day: number
  manpower_approval_policy: ManpowerApprovalPolicy
  created_at: string
  updated_at: string
}

export interface Company {
  id: string
  name: string
  code: string
  logo_url: string | null
  user_count: number
  created_at: string
  updated_at: string
  settings: CompanySettings
}

export interface CompanyListResult {
  items: Company[]
  total: number
  limit: number
  offset: number
}

export interface ListCompaniesParams {
  search?: string
  limit?: number
  offset?: number
}

export interface CreateCompanyPayload {
  name: string
  code: string
  logo_url?: string | null
  admin_email: string
  admin_password: string
  work_days_per_week?: number
  face_similarity_threshold?: number
  payroll_cutoff_day?: number
  manpower_approval_policy?: ManpowerApprovalPolicy
}

export interface UpdateCompanyPayload {
  name: string
  code: string
  logo_url?: string | null
  work_days_per_week?: number
  face_similarity_threshold?: number
  payroll_cutoff_day?: number
  manpower_approval_policy?: ManpowerApprovalPolicy
}
