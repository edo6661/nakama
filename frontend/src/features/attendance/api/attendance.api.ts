import type {
  AttendanceCorrection,
  AttendanceListParams,
  AttendanceListResult,
  AttendanceRecord,
  ClockAttendancePayload,
  CorrectionListParams,
  CorrectionListResult,
  CreateCorrectionPayload,
  CronLog,
  EmployeeSchedule,
  ReviewCorrectionPayload,
  RunAlphaPayload,
  ScheduleListParams,
  TodayAttendanceResponse,
  UpsertSchedulesPayload,
} from '@/features/attendance/types/attendance.types'
import { apiClient, unwrapApiData } from '@/lib/api'
import type { ApiEnvelope } from '@/types/api'

function buildClockFormData(payload: ClockAttendancePayload): FormData {
  const formData = new FormData()
  formData.append('lat', String(payload.latitude))
  formData.append('lng', String(payload.longitude))
  formData.append('face_embedding', JSON.stringify(payload.descriptor))
  formData.append('photo', payload.photo, 'attendance-selfie.jpg')
  if (payload.notes?.trim()) {
    formData.append('notes', payload.notes.trim())
  }
  return formData
}

function cleanListParams(
  params: AttendanceListParams | CorrectionListParams | ScheduleListParams = {},
): Record<string, string | number> {
  const query: Record<string, string | number> = {}
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'number') {
      query[key] = value
      continue
    }
    if (typeof value === 'string' && value.trim()) {
      query[key] = value.trim()
    }
  }
  return query
}

export async function getTodayAttendance(): Promise<TodayAttendanceResponse> {
  const response = await apiClient.get<ApiEnvelope<TodayAttendanceResponse>>('/attendance/today')
  return unwrapApiData(response.data.data, 'Empty today attendance response from server')
}

export async function clockIn(payload: ClockAttendancePayload): Promise<AttendanceRecord> {
  const response = await apiClient.post<ApiEnvelope<AttendanceRecord>>(
    '/attendance/clock-in',
    buildClockFormData(payload),
  )
  return unwrapApiData(response.data.data, 'Empty clock-in response from server')
}

export async function clockOut(payload: ClockAttendancePayload): Promise<AttendanceRecord> {
  const response = await apiClient.post<ApiEnvelope<AttendanceRecord>>(
    '/attendance/clock-out',
    buildClockFormData(payload),
  )
  return unwrapApiData(response.data.data, 'Empty clock-out response from server')
}

export async function listMyAttendanceHistory(
  params: AttendanceListParams = {},
): Promise<AttendanceListResult> {
  const response = await apiClient.get<ApiEnvelope<AttendanceListResult>>(
    '/attendance/my-history',
    { params: cleanListParams(params) },
  )
  return unwrapApiData(response.data.data, 'Empty attendance history response from server')
}

export async function listAttendances(
  params: AttendanceListParams = {},
): Promise<AttendanceListResult> {
  const response = await apiClient.get<ApiEnvelope<AttendanceListResult>>('/attendance', {
    params: cleanListParams(params),
  })
  return unwrapApiData(response.data.data, 'Empty attendance list response from server')
}

export async function createAttendanceCorrection(
  payload: CreateCorrectionPayload,
): Promise<AttendanceCorrection> {
  const response = await apiClient.post<ApiEnvelope<AttendanceCorrection>>(
    '/attendance/corrections',
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty create correction response from server')
}

export async function listAttendanceCorrections(
  params: CorrectionListParams = {},
): Promise<CorrectionListResult> {
  const response = await apiClient.get<ApiEnvelope<CorrectionListResult>>(
    '/attendance/corrections',
    { params: cleanListParams(params) },
  )
  return unwrapApiData(response.data.data, 'Empty corrections response from server')
}

export async function reviewAttendanceCorrection(
  id: string,
  payload: ReviewCorrectionPayload,
): Promise<AttendanceCorrection> {
  const response = await apiClient.patch<ApiEnvelope<AttendanceCorrection>>(
    `/attendance/corrections/${id}/review`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty review correction response from server')
}

export async function listEmployeeSchedules(
  params: ScheduleListParams = {},
): Promise<EmployeeSchedule[]> {
  const response = await apiClient.get<ApiEnvelope<EmployeeSchedule[]>>('/attendance/schedules', {
    params: cleanListParams(params),
  })
  return unwrapApiData(response.data.data, 'Empty schedules response from server')
}

export async function upsertEmployeeSchedules(
  payload: UpsertSchedulesPayload,
): Promise<EmployeeSchedule[]> {
  const response = await apiClient.put<ApiEnvelope<EmployeeSchedule[]>>(
    '/attendance/schedules',
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty upsert schedules response from server')
}

export async function runAutoAlphaCron(payload: RunAlphaPayload = {}): Promise<CronLog> {
  const response = await apiClient.post<ApiEnvelope<CronLog>>(
    '/attendance/cron/run-alpha',
    payload.date ? { date: payload.date } : {},
  )
  return unwrapApiData(response.data.data, 'Empty cron run response from server')
}

export async function listCronLogs(limit = 50): Promise<CronLog[]> {
  const response = await apiClient.get<ApiEnvelope<CronLog[]>>('/attendance/cron/logs', {
    params: { limit },
  })
  return unwrapApiData(response.data.data, 'Empty cron logs response from server')
}
