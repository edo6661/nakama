import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import {
  createKpi,
  deleteKpi,
  getMyKpis,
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
import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'

export const KPI_QUERY_KEYS = {
  all: ['kpis'] as const,
  me: (quarter: number, year: number) => ['kpis', 'me', quarter, year] as const,
  meAll: () => ['kpis', 'me'] as const,
  team: (employeeId: string, quarter: number, year: number) =>
    ['kpis', 'team', employeeId, quarter, year] as const,
  teamAll: () => ['kpis', 'team'] as const,
}

export function getKpiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiRequestError) {
    const detail = isApiErrorDetail(err.error) ? err.error : undefined
    const code = detail?.code

    if (code === 'VALIDATION_ERROR' && detail?.fields) {
      const fieldMessages = Object.entries(detail.fields)
        .map(([field, message]) => `${field}: ${message}`)
        .join('; ')
      if (fieldMessages) {
        return err.message && err.message !== 'Validation failed'
          ? `${err.message} (${fieldMessages})`
          : fieldMessages
      }
    }
    if (code === 'FORBIDDEN_KPI_OWNER') {
      return err.message || 'Only the KPI owner can submit realization updates.'
    }
    if (code === 'FORBIDDEN_ROLE') {
      return err.message || 'Only HC or a Direct Manager can manage or review team KPIs.'
    }
    if (code === 'KPI_NOT_FOUND') {
      return 'The selected KPI item could not be found.'
    }
  }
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

export function useCreateKpiMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateKpiPayload) => createKpi(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: KPI_QUERY_KEYS.all })
      toast.success('KPI target created', {
        description: `${created.title} (${created.weight_percentage}%) added for Q${created.quarter} ${created.year}.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create KPI target', {
        description: getKpiErrorMessage(err, 'Unable to create KPI target.'),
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
      toast.success('KPI target updated', {
        description: `Updated "${updated.title}" (${updated.weight_percentage}%).`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update KPI target', {
        description: getKpiErrorMessage(err, 'Unable to update KPI target.'),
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
      toast.success('KPI realization saved', {
        description: `Updated actual realization for "${updated.title}".`,
      })
    },
    onError: (err) => {
      toast.error('Failed to save realization', {
        description: getKpiErrorMessage(err, 'Unable to update KPI realization.'),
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
      toast.success('KPI review submitted', {
        description: `Scored "${reviewed.title}" at ${reviewed.score.toFixed(2)} / 100.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to submit review', {
        description: getKpiErrorMessage(err, 'Unable to save KPI review.'),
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
      toast.success('KPI target deleted', {
        description: 'The KPI item has been removed from this quarterly period.',
      })
    },
    onError: (err) => {
      toast.error('Failed to delete KPI target', {
        description: getKpiErrorMessage(err, 'Unable to delete KPI target.'),
      })
    },
  })
}
