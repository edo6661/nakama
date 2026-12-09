import type { TFunction } from 'i18next'

export type AuditTranslator = TFunction<'audit'>

// codes mirror backend recordAudit calls within company admin scope (payroll excluded per rbac)
export const AUDIT_ENTITY_CODES = [
  'branches',
  'departments',
  'positions',
  'shifts',
  'holidays',
  'leave_types',
  'user_companies',
  'employees',
  'employee_documents',
  'employee_contracts',
  'employee_movements',
  'disciplinary_records',
  'onboarding_tasks',
  'attendances',
  'attendance_corrections',
  'employee_schedules',
  'leave_requests',
  'leave_balances',
  'offboarding_requests',
  'kpis',
  'manpower_requests',
  'applicants',
  'companies',
  'announcements',
  'company_asset',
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
  'ENROLL_FACE',
  'DELETE_FACE',
  'UPLOAD_EMPLOYEE_DOCUMENT',
  'DELETE_EMPLOYEE_DOCUMENT',
  'CREATE_EMPLOYEE_CONTRACT',
  'UPDATE_EMPLOYEE_CONTRACT',
  'DELETE_EMPLOYEE_CONTRACT',
  'UPLOAD_EMPLOYEE_CONTRACT_DOCUMENT',
  'DELETE_EMPLOYEE_CONTRACT_DOCUMENT',
  'CREATE_EMPLOYEE_MOVEMENT',
  'UPDATE_EMPLOYEE_MOVEMENT',
  'DELETE_EMPLOYEE_MOVEMENT',
  'UPLOAD_MOVEMENT_DOCUMENT',
  'DELETE_MOVEMENT_DOCUMENT',
  'CREATE_DISCIPLINARY_RECORD',
  'UPDATE_DISCIPLINARY_RECORD',
  'DELETE_DISCIPLINARY_RECORD',
  'UPLOAD_DISCIPLINARY_DOCUMENT',
  'DELETE_DISCIPLINARY_DOCUMENT',
  'CREATE_ONBOARDING_TASK',
  'TOGGLE_ONBOARDING_TASK',
  'DELETE_ONBOARDING_TASK',
  'CLOCK_IN',
  'CLOCK_OUT',
  'CREATE_ATTENDANCE_CORRECTION',
  'REVIEW_ATTENDANCE_CORRECTION',
  'UPSERT_ATTENDANCE_SCHEDULES',
  'ALLOCATE_LEAVE_BALANCES',
  'SUBMIT_LEAVE_REQUEST',
  'REVIEW_LEAVE_REQUEST',
  'CANCEL_LEAVE_REQUEST',
  'SUBMIT_OFFBOARDING_REQUEST',
  'CANCEL_OFFBOARDING_REQUEST',
  'APPROVE_OFFBOARDING_REQUEST',
  'REJECT_OFFBOARDING_REQUEST',
  'UPDATE_OFFBOARDING_CLEARANCE',
  'COMPLETE_OFFBOARDING',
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
  'UPDATE_COMPANY_PROFILE',
  'UPLOAD_COMPANY_LOGO',
  'DELETE_COMPANY_LOGO',
  'DELETE_COMPANY',
  'CREATE_ANNOUNCEMENT',
  'UPDATE_ANNOUNCEMENT',
  'DELETE_ANNOUNCEMENT',
  'COMPANY_ASSET_CREATED',
  'COMPANY_ASSET_UPDATED',
  'COMPANY_ASSET_ASSIGNED',
  'COMPANY_ASSET_RETURNED',
  'COMPANY_ASSET_DELETED',
  'AI_CHAT_TOOL',
] as const

export type AuditEntityCode = (typeof AUDIT_ENTITY_CODES)[number]
export type AuditActionCode = (typeof AUDIT_ACTION_CODES)[number]

// entity-to-action map for grouped and entity-scoped action filtering
export const AUDIT_ENTITY_ACTIONS: Record<AuditEntityCode, readonly AuditActionCode[]> = {
  branches: ['CREATE_BRANCH', 'UPDATE_BRANCH', 'DELETE_BRANCH'],
  departments: ['CREATE_DEPARTMENT', 'UPDATE_DEPARTMENT', 'DELETE_DEPARTMENT'],
  positions: ['CREATE_POSITION', 'UPDATE_POSITION', 'DELETE_POSITION'],
  shifts: ['CREATE_SHIFT', 'UPDATE_SHIFT', 'DELETE_SHIFT'],
  holidays: ['CREATE_HOLIDAY', 'UPDATE_HOLIDAY', 'DELETE_HOLIDAY'],
  leave_types: ['CREATE_LEAVE_TYPE', 'UPDATE_LEAVE_TYPE', 'DELETE_LEAVE_TYPE'],
  user_companies: ['ASSIGN_USER_ROLE', 'UPDATE_USER_ROLE', 'REMOVE_USER_ROLE'],
  employees: ['CREATE_EMPLOYEE', 'UPDATE_EMPLOYEE', 'DELETE_EMPLOYEE', 'ENROLL_FACE'],
  employee_documents: ['UPLOAD_EMPLOYEE_DOCUMENT', 'DELETE_EMPLOYEE_DOCUMENT'],
  employee_contracts: [
    'CREATE_EMPLOYEE_CONTRACT',
    'UPDATE_EMPLOYEE_CONTRACT',
    'DELETE_EMPLOYEE_CONTRACT',
    'UPLOAD_EMPLOYEE_CONTRACT_DOCUMENT',
    'DELETE_EMPLOYEE_CONTRACT_DOCUMENT',
  ],
  employee_movements: [
    'CREATE_EMPLOYEE_MOVEMENT',
    'UPDATE_EMPLOYEE_MOVEMENT',
    'DELETE_EMPLOYEE_MOVEMENT',
    'UPLOAD_MOVEMENT_DOCUMENT',
    'DELETE_MOVEMENT_DOCUMENT',
  ],
  disciplinary_records: [
    'CREATE_DISCIPLINARY_RECORD',
    'UPDATE_DISCIPLINARY_RECORD',
    'DELETE_DISCIPLINARY_RECORD',
    'UPLOAD_DISCIPLINARY_DOCUMENT',
    'DELETE_DISCIPLINARY_DOCUMENT',
  ],
  onboarding_tasks: ['CREATE_ONBOARDING_TASK', 'TOGGLE_ONBOARDING_TASK', 'DELETE_ONBOARDING_TASK'],
  attendances: ['CLOCK_IN', 'CLOCK_OUT'],
  attendance_corrections: ['CREATE_ATTENDANCE_CORRECTION', 'REVIEW_ATTENDANCE_CORRECTION'],
  employee_schedules: ['UPSERT_ATTENDANCE_SCHEDULES'],
  leave_requests: ['SUBMIT_LEAVE_REQUEST', 'REVIEW_LEAVE_REQUEST', 'CANCEL_LEAVE_REQUEST'],
  leave_balances: ['ALLOCATE_LEAVE_BALANCES'],
  offboarding_requests: [
    'SUBMIT_OFFBOARDING_REQUEST',
    'CANCEL_OFFBOARDING_REQUEST',
    'APPROVE_OFFBOARDING_REQUEST',
    'REJECT_OFFBOARDING_REQUEST',
    'UPDATE_OFFBOARDING_CLEARANCE',
    'COMPLETE_OFFBOARDING',
  ],
  kpis: ['CREATE_KPI', 'UPDATE_KPI', 'UPDATE_KPI_ACTUAL', 'REVIEW_KPI', 'DELETE_KPI'],
  manpower_requests: [
    'CREATE_MANPOWER_REQUEST',
    'REVIEW_MANPOWER_REQUEST',
    'PUBLISH_MANPOWER_REQUEST',
  ],
  applicants: [
    'UPDATE_APPLICANT_STAGE',
    'GENERATE_OFFERING_LETTER',
    'CONVERT_APPLICANT_TO_EMPLOYEE',
  ],
  companies: [
    'CREATE_COMPANY',
    'UPDATE_COMPANY',
    'UPDATE_COMPANY_PROFILE',
    'UPLOAD_COMPANY_LOGO',
    'DELETE_COMPANY_LOGO',
  ],
  ai_chat: ['AI_CHAT_TOOL'],
  announcements: ['CREATE_ANNOUNCEMENT', 'UPDATE_ANNOUNCEMENT', 'DELETE_ANNOUNCEMENT'],
  company_asset: [
    'COMPANY_ASSET_CREATED',
    'COMPANY_ASSET_UPDATED',
    'COMPANY_ASSET_ASSIGNED',
    'COMPANY_ASSET_RETURNED',
    'COMPANY_ASSET_DELETED',
  ],
}

const EXTRA_AUDIT_ENTITY_CODES = ['payroll_periods'] as const
const EXTRA_AUDIT_ACTION_CODES = [
  'CREATE_PAYROLL_PERIOD',
  'DELETE_PAYROLL_PERIOD',
  'CALCULATE_PAYROLL_PERIOD',
  'REVIEW_PAYROLL_PERIOD',
  'FINALIZE_PAYROLL_PERIOD',
] as const

export function isAuditEntityCode(code: string): code is AuditEntityCode {
  return (AUDIT_ENTITY_CODES as readonly string[]).includes(code)
}

function isAuditActionCode(code: string): code is AuditActionCode {
  return (AUDIT_ACTION_CODES as readonly string[]).includes(code)
}

// returns null when unmapped so callers can show only the raw code
export function getAuditActionLabel(t: AuditTranslator, code: string): string | null {
  if (isAuditActionCode(code) || (EXTRA_AUDIT_ACTION_CODES as readonly string[]).includes(code)) {
    return t(`action.${code}` as never)
  }
  return null
}

export function getAuditEntityLabel(t: AuditTranslator, code: string): string | null {
  if (isAuditEntityCode(code) || (EXTRA_AUDIT_ENTITY_CODES as readonly string[]).includes(code)) {
    return t(`entity.${code}` as never)
  }
  return null
}
