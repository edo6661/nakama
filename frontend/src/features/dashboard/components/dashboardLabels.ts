// backend enum → i18n key; unknown enums fall back to the raw value instead of crashing

const ATTENDANCE_STATUS_KEYS = {
  PRESENT: 'attendanceStatus.present',
  LATE: 'attendanceStatus.late',
  ALPHA: 'attendanceStatus.alpha',
  LEAVE: 'attendanceStatus.leave',
  SICK: 'attendanceStatus.sick',
} as const

const RECRUITMENT_STAGE_KEYS = {
  APPLIED: 'stages.applied',
  SCREENING: 'stages.screening',
  INTERVIEW: 'stages.interview',
  OFFERING: 'stages.offering',
  HIRED: 'stages.hired',
  REJECTED: 'common:status.rejected',
} as const

const PAYROLL_STATUS_KEYS = {
  DRAFT: 'common:status.draft',
  CALCULATED: 'payrollStatus.calculated',
  REVIEWED_BY_HC: 'payrollStatus.reviewedByHc',
  FINALIZED: 'payrollStatus.finalized',
} as const

type ValueOf<T> = T[keyof T]
type Translate<K extends string> = (key: K) => string

function translateEnum<K extends string>(
  map: Readonly<Record<string, K>>,
  t: Translate<K>,
  value: string,
): string {
  return Object.hasOwn(map, value) ? t(map[value]) : value
}

export function getAttendanceStatusLabel(
  t: Translate<ValueOf<typeof ATTENDANCE_STATUS_KEYS>>,
  status: string,
): string {
  return translateEnum(ATTENDANCE_STATUS_KEYS, t, status)
}

// t must include the common namespace because REJECTED reuses common.status.rejected
export function getRecruitmentStageLabel(
  t: Translate<ValueOf<typeof RECRUITMENT_STAGE_KEYS>>,
  stage: string,
): string {
  return translateEnum(RECRUITMENT_STAGE_KEYS, t, stage)
}

// t must include the common namespace because DRAFT reuses common.status.draft
export function getPayrollStatusLabel(
  t: Translate<ValueOf<typeof PAYROLL_STATUS_KEYS>>,
  status: string,
): string {
  return translateEnum(PAYROLL_STATUS_KEYS, t, status)
}
