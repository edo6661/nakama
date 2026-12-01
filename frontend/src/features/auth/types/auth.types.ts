export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'HC' | 'KARYAWAN'

export interface CompanyMembership {
  company_id: string
  company_name: string
  company_code: string
  role: UserRole
}

export interface AuthUser {
  id: string
  email: string
  is_super_admin: boolean
  active_company_id: string | null
  active_role: UserRole
  companies: CompanyMembership[]
  employee_id?: string
  full_name?: string
  is_manager?: boolean
}

export interface LoginInput {
  email: string
  password: string
  company_id?: string
}

export interface AuthResponse {
  access_token: string
  refresh_token: string
  expires_in: number
  user: AuthUser
}

export interface EmployeeMeSummary {
  id?: string
  full_name?: string
  is_manager?: boolean
}
