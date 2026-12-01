export type TenantRole = 'ADMIN' | 'HC' | 'KARYAWAN'

export interface Branch {
  id: string
  company_id: string
  name: string
  address: string | null
  latitude: number
  longitude: number
  radius_meters: number
  created_at: string
}

export interface BranchPayload {
  name: string
  address: string | null
  latitude: number
  longitude: number
  radius_meters: number
}

export interface Department {
  id: string
  company_id: string
  name: string
  created_at: string
}

export interface DepartmentPayload {
  name: string
}

export interface Position {
  id: string
  company_id: string
  department_id: string
  department_name: string
  name: string
  created_at: string
}

export interface PositionPayload {
  department_id: string
  name: string
}

export interface Shift {
  id: string
  company_id: string
  name: string
  start_time: string
  end_time: string
  late_tolerance_minutes: number
  created_at: string
}

export interface ShiftPayload {
  name: string
  start_time: string
  end_time: string
  late_tolerance_minutes: number
}

export interface Holiday {
  id: string
  company_id: string
  holiday_date: string
  name: string
  is_national: boolean
  created_at: string
}

export interface HolidayPayload {
  holiday_date: string
  name: string
  is_national: boolean
}

export interface LeaveType {
  id: string
  company_id: string
  name: string
  default_quota: number
  created_at: string
}

export interface LeaveTypePayload {
  name: string
  default_quota: number
}

export interface CompanyUser {
  user_id: string
  email: string
  role: TenantRole
  created_at: string
}

export interface AssignCompanyUserPayload {
  email: string
  password?: string
  role: TenantRole
}

export interface UpdateCompanyUserRolePayload {
  role: TenantRole
}
