import type { TFunction } from 'i18next'

export type AuditTranslator = TFunction<'audit'>

// codes mirror backend recordAudit calls; unknown codes fall back to the raw value
export const AUDIT_ENTITY_CODES = [
  'branches',
  'departments',
  'positions',
  'shifts',
  'holidays',
  'leave_types',
  'user_companies',
  'employees',
  'employee_bank_tax',
  'employee_salaries',
  'attendances',
  'attendance_corrections',
  'employee_schedules',
  'leave_requests',
  'leave_balances',
  'payroll_periods',
  'kpis',
  'manpower_requests',
  'applicants',
  'companies',
  'ai_chat',
] as const

export const AUDIT_ACTION_CODES = [
  'CREATE_BRANCH',
  'UPDATE_BRANCH',
  'DELETE_BRANCH',
  'CREATE_DEPARTMENT',
  'UPDATE_DEPARTMENT',
  'DELETE_DEPARTMENT',
  'CREATE_POSITION',
  'UPDATE_POSITION',
  'DELETE_POSITION',
  'CREATE_SHIFT',
  'UPDATE_SHIFT',
  'DELETE_SHIFT',
  'CREATE_HOLIDAY',
  'UPDATE_HOLIDAY',
  'DELETE_HOLIDAY',
  'CREATE_LEAVE_TYPE',
  'UPDATE_LEAVE_TYPE',
  'DELETE_LEAVE_TYPE',
  'ASSIGN_USER_ROLE',
  'UPDATE_USER_ROLE',
  'REMOVE_USER_ROLE',
  'CREATE_EMPLOYEE',
  'UPDATE_EMPLOYEE',
  'DELETE_EMPLOYEE',
  'UPSERT_EMPLOYEE_BANK_TAX',
  'UPSERT_EMPLOYEE_SALARY',
  'ENROLL_FACE',
  'DELETE_FACE',
  'CLOCK_IN',
  'CLOCK_OUT',
  'CREATE_ATTENDANCE_CORRECTION',
  'REVIEW_ATTENDANCE_CORRECTION',
  'UPSERT_ATTENDANCE_SCHEDULES',
  'ALLOCATE_LEAVE_BALANCES',
  'SUBMIT_LEAVE_REQUEST',
  'REVIEW_LEAVE_REQUEST',
  'CANCEL_LEAVE_REQUEST',
  'CREATE_PAYROLL_PERIOD',
  'CALCULATE_PAYROLL_PERIOD',
  'REVIEW_PAYROLL_PERIOD',
  'FINALIZE_PAYROLL_PERIOD',
  'DELETE_PAYROLL_PERIOD',
  'CREATE_MANPOWER_REQUEST',
  'REVIEW_MANPOWER_REQUEST',
  'PUBLISH_MANPOWER_REQUEST',
  'UPDATE_APPLICANT_STAGE',
  'GENERATE_OFFERING_LETTER',
  'CONVERT_APPLICANT_TO_EMPLOYEE',
  'CREATE_KPI',
  'UPDATE_KPI',
  'UPDATE_KPI_ACTUAL',
  'REVIEW_KPI',
  'DELETE_KPI',
  'CREATE_COMPANY',
  'UPDATE_COMPANY',
  'DELETE_COMPANY',
  'AI_CHAT_TOOL',
] as const

// actions offered in the filter select (unchanged set; label lookup covers every code above)
export const AUDIT_FILTER_ACTION_CODES = AUDIT_ACTION_CODES.filter(
  (code) => code !== 'DELETE_FACE' && code !== 'DELETE_COMPANY',
)

export type AuditEntityCode = (typeof AUDIT_ENTITY_CODES)[number]
export type AuditActionCode = (typeof AUDIT_ACTION_CODES)[number]

function isAuditEntityCode(code: string): code is AuditEntityCode {
  return (AUDIT_ENTITY_CODES as readonly string[]).includes(code)
}

function isAuditActionCode(code: string): code is AuditActionCode {
  return (AUDIT_ACTION_CODES as readonly string[]).includes(code)
}

// returns null when unmapped so callers can show only the raw code
export function getAuditActionLabel(t: AuditTranslator, code: string): string | null {
  return isAuditActionCode(code) ? t(`action.${code}`) : null
}

export function getAuditEntityLabel(t: AuditTranslator, code: string): string | null {
  return isAuditEntityCode(code) ? t(`entity.${code}`) : null
}
