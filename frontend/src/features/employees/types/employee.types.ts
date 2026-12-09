export type PtkpStatus = 'TK/0' | 'TK/1' | 'TK/2' | 'TK/3' | 'K/0' | 'K/1' | 'K/2' | 'K/3'

export const PTKP_STATUSES: ReadonlyArray<PtkpStatus> = [
  'TK/0',
  'TK/1',
  'TK/2',
  'TK/3',
  'K/0',
  'K/1',
  'K/2',
  'K/3',
]

export type EmploymentStatus = 'PERMANENT' | 'CONTRACT' | 'PROBATION' | 'INTERN'

export const EMPLOYMENT_STATUSES: ReadonlyArray<EmploymentStatus> = [
  'PERMANENT',
  'CONTRACT',
  'PROBATION',
  'INTERN',
]

export type EmployeeStatus = 'ACTIVE' | 'INACTIVE' | 'RESIGNED' | 'TERMINATED'

export const EMPLOYEE_STATUSES: ReadonlyArray<EmployeeStatus> = [
  'ACTIVE',
  'INACTIVE',
  'RESIGNED',
  'TERMINATED',
]

export type EmployeeGender = 'MALE' | 'FEMALE'

export interface EmployeeBranchDetail {
  id: string
  name: string
  latitude: number
  longitude: number
  radius_meters: number
}

export interface Employee {
  id: string
  company_id: string
  user_id: string
  nik: string
  full_name: string
  email: string
  phone: string | null
  gender: EmployeeGender | null
  join_date: string
  employment_status: EmploymentStatus
  reports_to_id: string | null
  reports_to_name: string | null
  branch_id: string
  branch_name: string
  department_id: string
  department_name: string
  position_id: string
  position_name: string
  shift_id: string
  shift_name: string
  status: EmployeeStatus
  has_face_enrolled: boolean
  face_photo_url: string | null
  created_at: string
  updated_at: string
}

export interface EmployeeBankTax {
  id: string
  company_id: string
  employee_id: string
  bank_name: string | null
  bank_account_number: string | null
  npwp: string | null
  ptkp_status: PtkpStatus
  bpjs_kes_number: string | null
  bpjs_tk_number: string | null
  created_at: string
  updated_at: string
}

export interface EmployeeSalary {
  id: string
  company_id: string
  employee_id: string
  basic_salary: number
  fixed_allowance: number
  created_at: string
  updated_at: string
}

export interface EmployeeDetail {
  id: string
  company_id: string
  user_id: string
  nik: string
  full_name: string
  email: string
  phone: string | null
  gender: EmployeeGender | null
  join_date: string
  employment_status: EmploymentStatus
  reports_to_id: string | null
  reports_to_name: string | null
  branch_id: string
  branch: EmployeeBranchDetail
  department_id: string
  department_name: string
  position_id: string
  position_name: string
  shift_id: string
  shift_name: string
  shift_start_time: string
  shift_end_time: string
  status: EmployeeStatus
  is_manager: boolean
  has_face_enrolled: boolean
  face_photo_url: string | null
  bank_tax: EmployeeBankTax | null
  salary?: EmployeeSalary | null
  created_at: string
  updated_at: string
}

export interface EmployeeListParams {
  search?: string
  department_id?: string
  branch_id?: string
  reports_to_id?: string
  status?: EmployeeStatus | ''
  limit?: number
  offset?: number
}

export interface EmployeeListResult {
  items: Employee[]
  total: number
  limit: number
  offset: number
}

export interface CreateEmployeePayload {
  user_id?: string | null
  email: string
  password?: string
  nik: string
  full_name: string
  phone: string | null
  gender: EmployeeGender | null
  join_date: string
  employment_status: EmploymentStatus
  reports_to_id: string | null
  branch_id: string
  department_id: string
  position_id: string
  shift_id: string
  status: EmployeeStatus
}

export interface UpdateEmployeePayload {
  nik: string
  full_name: string
  phone: string | null
  gender: EmployeeGender | null
  join_date: string
  employment_status: EmploymentStatus
  reports_to_id: string | null
  branch_id: string
  department_id: string
  position_id: string
  shift_id: string
  status: EmployeeStatus
}

export interface UpsertBankTaxPayload {
  bank_name: string | null
  bank_account_number: string | null
  npwp: string | null
  ptkp_status: PtkpStatus
  bpjs_kes_number: string | null
  bpjs_tk_number: string | null
}

export interface UpsertSalaryPayload {
  basic_salary: number
  fixed_allowance: number
}

export interface FaceEnrollmentPayload {
  photo: Blob
  descriptor: number[]
}

export interface FaceEnrollmentResult {
  employee_id: string
  has_face_enrolled: boolean
  face_photo_url: string
  embedding_dim: number
}

export interface FaceClearResult {
  employee_id: string
  has_face_enrolled: boolean
  was_enrolled: boolean
}

export const EMPLOYEE_DOC_TYPES = [
  'KTP',
  'NPWP',
  'BPJS',
  'IJAZAH',
  'CERTIFICATE',
  'CONTRACT',
  'OTHER',
] as const

export type EmployeeDocumentType = (typeof EMPLOYEE_DOC_TYPES)[number]

export interface EmployeeDocument {
  id: string
  company_id: string
  employee_id: string
  doc_type: EmployeeDocumentType
  title: string
  file_url: string | null
  mime_type: string
  file_size: number
  uploaded_by: string | null
  uploaded_by_name: string | null
  created_at: string
}

export interface UploadEmployeeDocumentPayload {
  doc_type: EmployeeDocumentType
  title: string
  file: File
}

export interface OnboardingTask {
  id: string
  company_id: string
  employee_id: string
  title: string
  description: string | null
  is_done: boolean
  completed_at: string | null
  sort_order: number
  created_at: string
}

export interface CreateOnboardingTaskPayload {
  title: string
  description?: string
  sort_order?: number
}

export const EMPLOYEE_CONTRACT_TYPES = ['PKWT', 'PKWTT', 'PROBATION', 'INTERNSHIP'] as const

export type EmployeeContractType = (typeof EMPLOYEE_CONTRACT_TYPES)[number]

export const EMPLOYEE_CONTRACT_STATUSES = [
  'ACTIVE',
  'EXPIRED',
  'RENEWED',
  'TERMINATED',
] as const

export type EmployeeContractStatus = (typeof EMPLOYEE_CONTRACT_STATUSES)[number]

export interface EmployeeContract {
  id: string
  company_id: string
  employee_id: string
  employee_code?: string | null
  employee_name?: string | null
  department_name?: string | null
  position_name?: string | null
  contract_type: EmployeeContractType
  contract_number: string
  start_date: string
  end_date: string | null
  days_remaining?: number | null
  status: EmployeeContractStatus
  document_url: string | null
  notes: string | null
  created_by: string | null
  created_by_name?: string | null
  created_at: string
  updated_at: string
}

export interface UpsertEmployeeContractPayload {
  contract_type: EmployeeContractType
  contract_number: string
  start_date: string
  end_date?: string | null
  status: EmployeeContractStatus
  notes?: string | null
  file?: File | null
}

export const EMPLOYEE_MOVEMENT_TYPES = [
  'PROMOTION',
  'MUTATION',
  'DEMOTION',
  'SALARY_ADJUSTMENT',
] as const

export type EmployeeMovementType = (typeof EMPLOYEE_MOVEMENT_TYPES)[number]

export interface EmployeeMovement {
  id: string
  company_id: string
  employee_id: string
  movement_type: EmployeeMovementType
  effective_date: string
  from_label: string
  to_label: string
  notes: string | null
  document_url: string | null
  created_by: string | null
  created_by_name?: string | null
  created_at: string
  updated_at: string
}

export interface UpsertEmployeeMovementPayload {
  movement_type: EmployeeMovementType
  effective_date: string
  from_label: string
  to_label: string
  notes?: string | null
  file?: File | null
}

export const DISCIPLINARY_LEVELS = ['VERBAL', 'SP1', 'SP2', 'SP3'] as const

export type DisciplinaryLevel = (typeof DISCIPLINARY_LEVELS)[number]

export interface DisciplinaryRecord {
  id: string
  company_id: string
  employee_id: string
  level: DisciplinaryLevel
  issued_date: string
  valid_until: string | null
  reason: string
  document_url: string | null
  issued_by: string | null
  issued_by_name?: string | null
  created_at: string
  updated_at: string
}

export interface UpsertDisciplinaryPayload {
  level: DisciplinaryLevel
  issued_date: string
  valid_until?: string | null
  reason: string
  file?: File | null
}
