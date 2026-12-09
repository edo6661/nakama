import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  clockIn,
  clockOut,
  createAttendanceCorrection,
  getTodayAttendance,
  listAttendanceCorrections,
  listAttendances,
  listMyAttendanceHistory,
  reviewAttendanceCorrection,
} from '@/features/attendance/api/attendance.api'
import { getAttendanceStatusLabel } from '@/features/attendance/components/attendanceUtils'
import { DASHBOARD_QUERY_KEYS } from '@/features/dashboard/hooks/useDashboard'
import type {
  AttendanceListParams,
  ClockAttendancePayload,
  CorrectionListParams,
  CreateCorrectionPayload,
  ReviewCorrectionPayload,
} from '@/features/attendance/types/attendance.types'
import i18n from '@/i18n'
import { getApiErrorMessage } from '@/lib/api'
import { formatTime } from '@/lib/format'
import { notify } from '@/lib/notify'

export const ATTENDANCE_QUERY_KEYS = {
  all: ['attendance'] as const,
  today: () => ['attendance', 'today'] as const,
  myHistory: (params: AttendanceListParams) => ['attendance', 'my-history', params] as const,
  myHistories: () => ['attendance', 'my-history'] as const,
  list: (params: AttendanceListParams) => ['attendance', 'list', params] as const,
  lists: () => ['attendance', 'list'] as const,
  corrections: (params: CorrectionListParams) => ['attendance', 'corrections', params] as const,
  correctionsRoot: () => ['attendance', 'corrections'] as const,
}

export function getAttendanceErrorMessage(err: unknown, fallback: string): string {
  return getApiErrorMessage(err, fallback)
}

function invalidateAttendanceCore(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.today() })
  void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.myHistories() })
  void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.lists() })
  void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.correctionsRoot() })
  void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
}

export function useTodayAttendanceQuery(enabled = true) {
  return useQuery({
    queryKey: ATTENDANCE_QUERY_KEYS.today(),
    queryFn: getTodayAttendance,
    enabled,
    refetchInterval: 60_000,
  })
}

export function useMyAttendanceHistoryQuery(params: AttendanceListParams = {}, enabled = true) {
  return useQuery({
    queryKey: ATTENDANCE_QUERY_KEYS.myHistory(params),
    queryFn: () => listMyAttendanceHistory(params),
    enabled,
  })
}

export function useAttendancesQuery(params: AttendanceListParams = {}, enabled = true) {
  return useQuery({
    queryKey: ATTENDANCE_QUERY_KEYS.list(params),
    queryFn: () => listAttendances(params),
    enabled,
  })
}

export function useAttendanceCorrectionsQuery(params: CorrectionListParams = {}, enabled = true) {
  return useQuery({
    queryKey: ATTENDANCE_QUERY_KEYS.corrections(params),
    queryFn: () => listAttendanceCorrections(params),
    enabled,
  })
}

export function useClockInMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: ClockAttendancePayload) => clockIn(payload),
    onSuccess: (record) => {
      invalidateAttendanceCore(queryClient)
      const status = getAttendanceStatusLabel(i18n.getFixedT(null, 'attendance'), record.status)
      const hasScore = typeof record.similarity_score === 'number'
      notify.success('attendance:toast.clockIn.title', {
        description: hasScore
          ? 'attendance:toast.clockIn.descriptionWithScore'
          : 'attendance:toast.clockIn.description',
        descriptionValues: {
          status,
          score: record.similarity_score?.toFixed(4) ?? '',
        },
      })
    },
    onError: (err) => {
      notify.error('attendance:toast.clockIn.failedTitle', {
        description: 'attendance:toast.clockIn.failedFallback',
        error: err,
      })
    },
  })
}

export function useClockOutMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: ClockAttendancePayload) => clockOut(payload),
    onSuccess: (record) => {
      invalidateAttendanceCore(queryClient)
      notify.success('attendance:toast.clockOut.title', {
        description: record.clock_out
          ? 'attendance:toast.clockOut.description'
          : 'attendance:toast.clockOut.descriptionNoTime',
        descriptionValues: { time: formatTime(record.clock_out, { withSeconds: true }) },
      })
    },
    onError: (err) => {
      notify.error('attendance:toast.clockOut.failedTitle', {
        description: 'attendance:toast.clockOut.failedFallback',
        error: err,
      })
    },
  })
}

export function useCreateCorrectionMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateCorrectionPayload) => createAttendanceCorrection(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.correctionsRoot() })
      void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
      notify.success('attendance:toast.correction.submittedTitle', {
        description: 'attendance:toast.correction.submittedDescription',
      })
    },
    onError: (err) => {
      notify.error('attendance:toast.correction.submitFailedTitle', {
        description: 'attendance:toast.correction.submitFailedFallback',
        error: err,
      })
    },
  })
}

export function useReviewCorrectionMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string
      payload: ReviewCorrectionPayload
    }) => reviewAttendanceCorrection(id, payload),
    onSuccess: (reviewed) => {
      invalidateAttendanceCore(queryClient)
      const approved = reviewed.status === 'APPROVED'
      notify.success(
        approved
          ? 'attendance:toast.correction.approvedTitle'
          : 'attendance:toast.correction.rejectedTitle',
        {
          description: approved
            ? 'attendance:toast.correction.approvedDescription'
            : 'attendance:toast.correction.rejectedDescription',
        },
      )
    },
    onError: (err) => {
      notify.error('attendance:toast.correction.reviewFailedTitle', {
        description: 'attendance:toast.correction.reviewFailedFallback',
        error: err,
      })
    },
  })
}
