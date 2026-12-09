export interface CompanyPolicySettings {
  id: string
  company_id: string
  work_days_per_week: number
  face_similarity_threshold: number
  payroll_cutoff_day: number
  manpower_approval_policy: string
  created_at: string
  updated_at: string
}

export interface CompanyProfile {
  id: string
  name: string
  code: string
  logo_url: string | null
  address: string | null
  tax_id: string | null
  signatory_name: string | null
  signatory_title: string | null
  brand_color: string | null
  user_count: number
  created_at: string
  updated_at: string
  settings: CompanyPolicySettings
}

export interface UpdateCompanyProfilePayload {
  name: string
  address: string | null
  tax_id: string | null
  signatory_name: string | null
  signatory_title: string | null
  brand_color: string | null
}
