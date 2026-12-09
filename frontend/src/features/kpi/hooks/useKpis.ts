import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { DASHBOARD_QUERY_KEYS } from '@/features/dashboard/hooks/useDashboard'
import {
  createKpi,
  deleteKpi,
  getMyKpis,
  getPendingTeamKpiReviews,
  getTeamKpis,
  reviewKpi,
  updateKpi,
  updateKpiActual,
} from '@/features/kpi/api/kpi.api'
import type {
  CreateKpiPayload,
  ReviewKpiPayload,
  UpdateKpiActualPayload,
  UpdateKpiPayload,
} from '@/features/kpi/types/kpi.types'
import { formatWeightedScore } from '@/features/kpi/components/kpiUtils'
import { getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'

export const KPI_QUERY_KEYS = {
  all: ['kpis'] as const,
  me: (quarter: number, year: number) => ['kpis', 'me', quarter, year] as const,
  meAll: () => ['kpis', 'me'] as const,
  team: (employeeId: string, quarter: number, year: number) =>
    ['kpis', 'team', employeeId, quarter, year] as const,
  teamAll: () => ['kpis', 'team'] as const,
  teamPendingReviews: () => ['kpis', 'team', 'pending-reviews'] as const,
}

export function getKpiErrorMessage(err: unknown, fallback: string): string {
  return getApiErrorMessage(err, fallback)
}

export function useMyKpisQuery(quarter: number, year: number, enabled = true) {
  return useQuery({
    queryKey: KPI_QUERY_KEYS.me(quarter, year),
    queryFn: () => getMyKpis({ quarter, year }),
    enabled,
  })
}

export function useTeamKpisQuery(
  employeeId: string | undefined,
  quarter: number,
  year: number,
  enabled = true,
) {
  return useQuery({
    queryKey: KPI_QUERY_KEYS.team(employeeId ?? '', quarter, year),
    queryFn: () => getTeamKpis({ employee_id: employeeId as string, quarter, year }),
    enabled: Boolean(employeeId) && enabled,
  })
}

export function usePendingTeamKpiReviewsQuery(enabled = true) {
  return useQuery({
    queryKey: KPI_QUERY_KEYS.teamPendingReviews(),
    queryFn: () => getPendingTeamKpiReviews(),
    enabled,
  })
}

export function useCreateKpiMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateKpiPayload) => createKpi(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: KPI_QUERY_KEYS.all })
      void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
      notify.success('kpi:toast.created.title', {
        description: 'kpi:toast.created.description',
        descriptionValues: {
          title: created.title,
          percent: created.weight_percentage,
          quarter: created.quarter,
          year: created.year,
        },
      })
    },
    onError: (err) => {
      notify.error('kpi:toast.created.failedTitle', {
        description: 'kpi:toast.created.failedFallback',
        error: err,
      })
    },
  })
}

export function useUpdateKpiMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateKpiPayload }) =>
      updateKpi(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: KPI_QUERY_KEYS.all })
      void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
      notify.success('kpi:toast.updated.title', {
        description: 'kpi:toast.updated.description',
        descriptionValues: { title: updated.title, percent: updated.weight_percentage },
      })
    },
    onError: (err) => {
      notify.error('kpi:toast.updated.failedTitle', {
        description: 'kpi:toast.updated.failedFallback',
        error: err,
      })
    },
  })
}

export function useUpdateKpiActualMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateKpiActualPayload }) =>
      updateKpiActual(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: KPI_QUERY_KEYS.all })
      void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
      notify.success('kpi:toast.actual.title', {
        description: 'kpi:toast.actual.description',
        descriptionValues: { title: updated.title },
      })
    },
    onError: (err) => {
      notify.error('kpi:toast.actual.failedTitle', {
        description: 'kpi:toast.actual.failedFallback',
        error: err,
      })
    },
  })
}

export function useReviewKpiMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ReviewKpiPayload }) =>
      reviewKpi(id, payload),
    onSuccess: (reviewed) => {
      void queryClient.invalidateQueries({ queryKey: KPI_QUERY_KEYS.all })
      void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
      notify.success('kpi:toast.review.title', {
        description: 'kpi:toast.review.description',
        descriptionValues: { title: reviewed.title, score: formatWeightedScore(reviewed.score) },
      })
    },
    onError: (err) => {
      notify.error('kpi:toast.review.failedTitle', {
        description: 'kpi:toast.review.failedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteKpiMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteKpi(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KPI_QUERY_KEYS.all })
      void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
      notify.success('kpi:toast.deleted.title', {
        description: 'kpi:toast.deleted.description',
      })
    },
    onError: (err) => {
      notify.error('kpi:toast.deleted.failedTitle', {
        description: 'kpi:toast.deleted.failedFallback',
        error: err,
      })
    },
  })
}