import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { DASHBOARD_QUERY_KEYS } from '@/features/dashboard/hooks/useDashboard'
import { EMPLOYEE_QUERY_KEYS } from '@/features/employees/hooks/useEmployees'
import {
  cancelOffboardingRequest,
  completeOffboardingRequest,
  listMyOffboardingRequests,
  listOffboardingRequests,
  reviewOffboardingRequest,
  submitOffboardingRequest,
  updateOffboardingClearance,
} from '@/features/offboarding/api/offboarding.api'
import type {
  CreateOffboardingRequestPayload,
  OffboardingStatusFilter,
  ReviewOffboardingPayload,
  UpdateOffboardingClearancePayload,
} from '@/features/offboarding/types/offboarding.types'
import i18n from '@/i18n'
import { getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'

export const OFFBOARDING_QUERY_KEYS = {
  all: ['offboarding'] as const,
  myRequests: () => ['offboarding', 'me'] as const,
  queueRoot: () => ['offboarding', 'queue'] as const,
  queue: (status: OffboardingStatusFilter = 'ALL') => ['offboarding', 'queue', status] as const,
}

function invalidateOffboardingData(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: OFFBOARDING_QUERY_KEYS.myRequests() })
  void queryClient.invalidateQueries({ queryKey: OFFBOARDING_QUERY_KEYS.queueRoot() })
  void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
}

export function useMyOffboardingRequestsQuery(enabled = true) {
  return useQuery({
    queryKey: OFFBOARDING_QUERY_KEYS.myRequests(),
    queryFn: listMyOffboardingRequests,
    enabled,
  })
}

export function useOffboardingQueueQuery(
  status: OffboardingStatusFilter = 'ALL',
  enabled = true,
) {
  return useQuery({
    queryKey: OFFBOARDING_QUERY_KEYS.queue(status),
    queryFn: () => listOffboardingRequests(status),
    enabled,
  })
}

export function useSubmitOffboardingMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateOffboardingRequestPayload) => submitOffboardingRequest(payload),
    onSuccess: () => {
      invalidateOffboardingData(queryClient)
      notify.success(i18n.t('offboarding:toast.submitted'))
    },
    onError: (err) => {
      notify.error(getApiErrorMessage(err, i18n.t('offboarding:errors.submit')))
    },
  })
}

export function useCancelOffboardingMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (requestId: string) => cancelOffboardingRequest(requestId),
    onSuccess: () => {
      invalidateOffboardingData(queryClient)
      notify.success(i18n.t('offboarding:toast.cancelled'))
    },
    onError: (err) => {
      notify.error(getApiErrorMessage(err, i18n.t('offboarding:errors.cancel')))
    },
  })
}

export function useReviewOffboardingMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string
      payload: ReviewOffboardingPayload
    }) => reviewOffboardingRequest(requestId, payload),
    onSuccess: (_data, variables) => {
      invalidateOffboardingData(queryClient)
      notify.success(
        variables.payload.decision === 'APPROVED'
          ? i18n.t('offboarding:toast.approved')
          : i18n.t('offboarding:toast.rejected'),
      )
    },
    onError: (err) => {
      notify.error(getApiErrorMessage(err, i18n.t('offboarding:errors.review')))
    },
  })
}

export function useUpdateClearanceMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      requestId,
      payload,
    }: {
      requestId: string
      payload: UpdateOffboardingClearancePayload
    }) => updateOffboardingClearance(requestId, payload),
    onSuccess: () => {
      invalidateOffboardingData(queryClient)
      notify.success(i18n.t('offboarding:toast.clearanceUpdated'))
    },
    onError: (err) => {
      notify.error(getApiErrorMessage(err, i18n.t('offboarding:errors.clearance')))
    },
  })
}

export function useCompleteOffboardingMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (requestId: string) => completeOffboardingRequest(requestId),
    onSuccess: () => {
      invalidateOffboardingData(queryClient)
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.all })
      notify.success(i18n.t('offboarding:toast.completed'))
    },
    onError: (err) => {
      notify.error(getApiErrorMessage(err, i18n.t('offboarding:errors.complete')))
    },
  })
}
