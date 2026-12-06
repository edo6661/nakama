import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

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
import type {
  AttendanceListParams,
  ClockAttendancePayload,
  CorrectionListParams,
  CreateCorrectionPayload,
  ReviewCorrectionPayload,
} from '@/features/attendance/types/attendance.types'
import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'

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
  if (err instanceof ApiRequestError) {
    const code = isApiErrorDetail(err.error) ? err.error.code : undefined
    if (code === 'OUT_OF_GEOFENCE') {
      return err.message || 'You are outside the allowed office geofence radius.'
    }
    if (code === 'FACE_MISMATCH') {
      return err.message || 'Face biometric did not match the enrolled template.'
    }
    if (code === 'FACE_NOT_ENROLLED') {
      return 'Master face biometric has not been enrolled yet. Please enroll your face first.'
    }
    if (code === 'ALREADY_CLOCKED_IN') {
      return 'You have already clocked in today.'
    }
    if (code === 'ALREADY_CLOCKED_OUT') {
      return 'You have already clocked out today.'
    }
    if (code === 'NOT_CLOCKED_IN_TODAY') {
      return 'You must clock in before clocking out.'
    }
    if (code === 'DAY_OFF_SCHEDULED') {
      return 'Today is scheduled as a day off.'
    }
    if (code === 'CORRECTION_ALREADY_REVIEWED') {
      return 'This correction request has already been reviewed.'
    }
    if (code === 'SELF_REVIEW_FORBIDDEN') {
      return 'You cannot review your own attendance correction.'
    }
  }
  return getApiErrorMessage(err, fallback)
}

function invalidateAttendanceCore(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.today() })
  void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.myHistories() })
  void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.lists() })
  void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.correctionsRoot() })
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
      const score =
        typeof record.similarity_score === 'number'
          ? ` Similarity score: ${record.similarity_score.toFixed(4)}.`
          : ''
      toast.success('Clock-in recorded', {
        description: `Status ${record.status}.${score}`,
      })
    },
    onError: (err) => {
      toast.error('Clock-in failed', {
        description: getAttendanceErrorMessage(err, 'Unable to complete clock-in.'),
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
      toast.success('Clock-out recorded', {
        description: record.clock_out
          ? `Clock-out time saved at ${new Date(record.clock_out).toLocaleTimeString('en-GB', {
              timeZone: 'Asia/Jakarta',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })} WIB.`
          : 'Clock-out completed successfully.',
      })
    },
    onError: (err) => {
      toast.error('Clock-out failed', {
        description: getAttendanceErrorMessage(err, 'Unable to complete clock-out.'),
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
      toast.success('Correction submitted', {
        description: 'Your attendance correction request is pending review.',
      })
    },
    onError: (err) => {
      toast.error('Failed to submit correction', {
        description: getAttendanceErrorMessage(err, 'Unable to submit attendance correction.'),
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
      toast.success(
        reviewed.status === 'APPROVED' ? 'Correction approved' : 'Correction rejected',
        {
          description:
            reviewed.status === 'APPROVED'
              ? 'Attendance times were updated from the approved proposal.'
              : 'The correction request was rejected.',
        },
      )
    },
    onError: (err) => {
      toast.error('Failed to review correction', {
        description: getAttendanceErrorMessage(err, 'Unable to review attendance correction.'),
      })
    },
  })
}
