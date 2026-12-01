export type AttendanceStatus = 'PRESENT' | 'LATE' | 'ALPHA' | 'LEAVE' | 'SICK'

export type CorrectionStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

export type CronJobStatus = 'SUCCESS' | 'FAILED'

export interface AttendanceRecord {
  id: string
  company_id: string
  employee_id: string
  employee_nik?: string
  employee_name?: string
  attendance_date: string
  clock_in: string | null
  clock_out: string | null
  clock_in_latitude: number | null
  clock_in_longitude: number | null
  clock_in_photo_url: string | null
  clock_out_latitude: number | null
  clock_out_longitude: number | null
  clock_out_photo_url: string | null
  similarity_score: number | null
  status: AttendanceStatus | string
  notes: string | null
  created_at: string
}

export interface TodayBranchInfo {
  id: string
  name: string
  latitude: number
  longitude: number
  radius_meters: number
}

export interface TodayShiftInfo {
  id: string
  name: string
  start_time: string
  end_time: string
  late_tolerance_minutes: number
}

export interface TodayAttendanceResponse {
  attendance: AttendanceRecord | null
  branch: TodayBranchInfo
  shift: TodayShiftInfo
  similarity_threshold: number
  has_face_enrolled: boolean
  is_day_off: boolean
}

export interface AttendanceListResult {
  items: AttendanceRecord[]
  total: number
  limit: number
  offset: number
}

export interface AttendanceListParams {
  employee_id?: string
  start_date?: string
  end_date?: string
  status?: string
  limit?: number
  offset?: number
}

export interface ClockAttendancePayload {
  latitude: number
  longitude: number
  descriptor: number[]
  photo: Blob
  notes?: string
}

export interface AttendanceCorrection {
  id: string
  company_id: string
  attendance_id: string
  attendance_date?: string
  attendance_status?: string
  employee_id: string
  employee_nik?: string
  employee_name?: string
  proposed_clock_in: string
  proposed_clock_out: string
  reason: string
  status: CorrectionStatus | string
  approved_by: string | null
  approved_by_name?: string | null
  action_at: string | null
  created_at: string
}

export interface CorrectionListResult {
  items: AttendanceCorrection[]
  total: number
  limit: number
  offset: number
}

export interface CorrectionListParams {
  employee_id?: string
  status?: string
  limit?: number
  offset?: number
}

export interface CreateCorrectionPayload {
  attendance_id: string
  proposed_clock_in: string
  proposed_clock_out: string
  reason: string
}

export interface ReviewCorrectionPayload {
  status: 'APPROVED' | 'REJECTED'
}

export interface EmployeeSchedule {
  id: string
  company_id: string
  employee_id: string
  employee_nik?: string
  employee_name?: string
  shift_id: string
  shift_name?: string
  start_time?: string
  end_time?: string
  schedule_date: string
  is_day_off: boolean
  created_at: string
}

export interface ScheduleListParams {
  employee_id?: string
  start_date?: string
  end_date?: string
}

export interface UpsertScheduleItemPayload {
  employee_id: string
  shift_id: string
  schedule_date: string
  is_day_off: boolean
}

export interface UpsertSchedulesPayload {
  items: UpsertScheduleItemPayload[]
}

export interface CronLog {
  id: string
  company_id: string
  job_name: string
  status: CronJobStatus | string
  records_processed: number
  error_message: string | null
  executed_at: string
}

export interface RunAlphaPayload {
  date?: string
}
