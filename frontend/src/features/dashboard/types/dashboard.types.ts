import type { UserRole } from '@/features/auth/types/auth.types'

export interface PersonalDashboardStats {
  employee_id: string
  employee_name: string
  today_status: string | null
  today_clock_in: string | null
  today_clock_out: string | null
  present_this_month: number
  late_this_month: number
  alpha_this_month: number
  remaining_leave_days: number
  used_leave_days: number
  latest_kpi_score: number | null
  latest_kpi_quarter: number | null
  latest_kpi_year: number | null
  latest_kpi_category: string | null
  is_manager: boolean
  direct_reports_count: number
  pending_team_leaves: number
  pending_team_corrections: number
}

export interface OrgDashboardStats {
  total_employees: number
  active_employees: number
  total_branches: number
  total_departments: number
  present_today: number
  late_today: number
  alpha_today: number
  pending_leave_approvals: number
  pending_corrections: number
  pending_manpower_requests: number
}

export interface DailyAttendanceStat {
  date: string
  present: number
  late: number
  alpha: number
}

export interface DepartmentStat {
  department_id: string
  department_name: string
  employee_count: number
}

export interface StageStat {
  stage: string
  count: number
}

export interface PayrollTrendStat {
  period_id: string
  period_month: number
  period_year: number
  label: string
  total_gross: number
  total_net: number
}

export interface DashboardAuditItem {
  id: string
  actor_email: string | null
  action: string
  entity: string
  entity_id: string
  created_at: string
}

export interface DashboardSummary {
  role: Exclude<UserRole, 'SUPER_ADMIN'> | string
  period_days: number
  personal_stats?: PersonalDashboardStats | null
  org_stats?: OrgDashboardStats | null
  attendance_trend?: DailyAttendanceStat[]
  department_breakdown?: DepartmentStat[]
  recruitment_funnel?: StageStat[]
  payroll_trend?: PayrollTrendStat[]
  recent_audit_logs?: DashboardAuditItem[]
}

export interface SidebarCounts {
  pending_corrections: number
  pending_leave_approvals: number
  pending_manpower_requests: number
  pending_team_kpi_reviews: number
  pending_my_kpi_actuals: number
  applied_applicants: number
  pending_offboarding_requests: number
}

export type AttendanceExportFormat = 'xlsx' | 'pdf'

export interface ExportAttendanceParams {
  month: number
  year: number
  format: AttendanceExportFormat
}

export interface ExportPayrollParams {
  periodId: string
}
