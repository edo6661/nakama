import type {
  EmployeeDetail,
  EmploymentStatus,
  PtkpStatus,
} from '@/features/employees/types/employee.types'

export type ManpowerRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export type ManpowerApprovalPolicy = 'DIRECT_MANAGER' | 'HC_DEPARTMENT'

export type ApplicantStage =
  | 'APPLIED'
  | 'SCREENING'
  | 'INTERVIEW'
  | 'OFFERING'
  | 'HIRED'
  | 'REJECTED'

export const APPLICANT_STAGES: ReadonlyArray<ApplicantStage> = [
  'APPLIED',
  'SCREENING',
  'INTERVIEW',
  'OFFERING',
  'HIRED',
  'REJECTED',
]

export const MAX_RESUME_BYTES = 5 * 1024 * 1024

export const ONBOARDED_GRACE_DAYS = 7

export type ApplicantConvertedFilter = 'recent' | 'all'

export interface ManpowerRequest {
  id: string
  company_id: string
  requested_by: string
  requested_by_name?: string
  // requester's reports_to manager; null when none
  requester_manager_name: string | null
  // set on list/create/review responses
  approval_policy?: ManpowerApprovalPolicy
  // server-computed for the caller; false outside the list
  can_review: boolean
  position_id: string
  position_name?: string
  department_id?: string
  department_name?: string
  headcount: number
  reason: string
  job_title: string | null
  job_description: string | null
  is_published: boolean
  status: ManpowerRequestStatus
  approved_by: string | null
  approved_by_name?: string | null
  action_at: string | null
  applicant_count: number
  hired_count: number
  // reviewer's reject reason; null on pending/approved/old rows
  review_note?: string | null
  created_at: string
}

export interface ManpowerRequestListParams {
  status?: ManpowerRequestStatus | ''
}

export interface CreateManpowerRequestPayload {
  position_id: string
  headcount: number
  reason: string
  job_title?: string | null
  job_description?: string | null
}

export interface ReviewManpowerRequestPayload {
  decision: 'APPROVED' | 'REJECTED'
  // required (5-500 chars) by the backend when rejecting
  review_note?: string
}

export interface PublishManpowerRequestPayload {
  is_published: boolean
  job_title?: string | null
  job_description?: string | null
}

export interface PublicCompanyProfile {
  name: string
  code: string
  logo_url: string | null
  brand_color: string | null
}

export interface PublicVacancy {
  id: string
  position_id: string
  position_name: string
  department_name: string
  job_title: string
  job_description: string | null
  headcount: number
  applicant_count: number
  hired_count: number
  remaining_quota: number
  created_at: string
}

export interface PublicCareersResponse {
  company: PublicCompanyProfile
  vacancies: PublicVacancy[]
}

export type ApplicantProfileSource = 'MANUAL' | 'CV_AI'

export interface CVEducationItem {
  institution: string | null
  degree: string | null
  field: string | null
  start_year: string | null
  end_year: string | null
}

export interface CVExperienceItem {
  company: string | null
  title: string | null
  start: string | null
  end: string | null
  description: string | null
}

export interface CVConfidence {
  overall: number
}

export interface CVProfile {
  full_name: string | null
  email: string | null
  phone: string | null
  location: string | null
  headline: string | null
  summary: string | null
  years_experience: number | null
  linkedin_url: string | null
  github_url: string | null
  portfolio_url: string | null
  skills: string[]
  education: CVEducationItem[]
  experience: CVExperienceItem[]
  languages: string[]
  confidence: CVConfidence
  text_extracted: boolean
  text_truncated: boolean
}

export interface ApplicantProfile {
  headline: string | null
  location: string | null
  linkedin_url: string | null
  github_url: string | null
  portfolio_url: string | null
  years_experience: number | null
  skills: string[]
  education: CVEducationItem[]
  experience: CVExperienceItem[]
  summary: string | null
  source: ApplicantProfileSource | null
}

export interface ApplyPublicJobPayload {
  manpower_request_id: string
  full_name: string
  email: string
  phone: string
  notes?: string | null
  headline?: string | null
  location?: string | null
  linkedin_url?: string | null
  github_url?: string | null
  portfolio_url?: string | null
  years_experience?: number | null
  skills?: string[]
  summary?: string | null
  education?: CVEducationItem[]
  experience?: CVExperienceItem[]
  profile_source?: ApplicantProfileSource
  resume: File
}

export interface ApplicantOffer {
  position_title: string
  basic_salary: number
  fixed_allowance: number
  start_date: string
  confirmation_deadline: string
  notes: string | null
  generated_at: string
}

export interface Applicant {
  id: string
  company_id: string
  manpower_request_id: string | null
  job_title?: string | null
  position_name?: string | null
  full_name: string
  email: string
  phone: string
  resume_url: string
  stage: ApplicantStage
  notes: string | null
  offering_letter_url: string | null
  offer: ApplicantOffer | null
  profile: ApplicantProfile | null
  converted_employee_id: string | null
  converted_at: string | null
  created_at: string
  updated_at: string
}

export interface ApplicantListParams {
  manpower_request_id?: string
  stage?: ApplicantStage | ''
  search?: string
  converted?: ApplicantConvertedFilter
}

export interface ApplicantListResult {
  items: Applicant[]
  hidden_onboarded_count: number
}

export interface ApplicantFileURL {
  url: string
  expires_in: number
}

export interface UpdateApplicantStagePayload {
  stage: ApplicantStage
  notes?: string | null
}

export interface GenerateOfferingPayload {
  position_title: string
  start_date: string
  basic_salary: number
  fixed_allowance: number
  confirmation_deadline?: string
  notes?: string | null
}

export interface GenerateOfferingResult {
  applicant: Applicant
  offering_letter_url: string
  expires_in: number
}

export interface ConvertToEmployeePayload {
  nik: string
  email?: string
  branch_id: string
  department_id: string
  position_id: string
  shift_id: string
  reports_to_id?: string | null
  join_date: string
  employment_status: EmploymentStatus
  basic_salary: number
  fixed_allowance: number
  ptkp_status: PtkpStatus
  initial_password: string
}

export interface ConvertToEmployeeResult {
  applicant: Applicant
  employee: EmployeeDetail
  account_created: boolean
}
