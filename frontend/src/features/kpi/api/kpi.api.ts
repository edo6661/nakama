import type {
  CreateKpiPayload,
  KpiItem,
  KpiPeriodParams,
  KpiSummary,
  ReviewKpiPayload,
  TeamKpiParams,
  UpdateKpiActualPayload,
  UpdateKpiPayload,
} from '@/features/kpi/types/kpi.types'
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, unwrapApiData } from '@/lib/api'

export async function getMyKpis(params: KpiPeriodParams): Promise<KpiSummary> {
  const response = await apiGet<KpiSummary>('/kpis/me', {
    params: {
      quarter: params.quarter,
      year: params.year,
    },
  })
  return unwrapApiData(response.data, 'Empty KPI summary response from server')
}

export async function getTeamKpis(params: TeamKpiParams): Promise<KpiSummary> {
  const response = await apiGet<KpiSummary>('/kpis/team', {
    params: {
      employee_id: params.employee_id,
      quarter: params.quarter,
      year: params.year,
    },
  })
  return unwrapApiData(response.data, 'Empty team KPI summary response from server')
}

export async function getPendingTeamKpiReviews(): Promise<KpiItem[]> {
  const response = await apiGet<KpiItem[]>('/kpis/team/pending-reviews')
  return unwrapApiData(response.data, 'Empty pending team KPI reviews response from server')
}

export async function createKpi(payload: CreateKpiPayload): Promise<KpiItem> {
  const response = await apiPost<KpiItem, CreateKpiPayload>('/kpis', payload)
  return unwrapApiData(response.data, 'Empty create KPI response from server')
}

export async function updateKpi(id: string, payload: UpdateKpiPayload): Promise<KpiItem> {
  const response = await apiPut<KpiItem, UpdateKpiPayload>(`/kpis/${id}`, payload)
  return unwrapApiData(response.data, 'Empty update KPI response from server')
}

export async function updateKpiActual(
  id: string,
  payload: UpdateKpiActualPayload,
): Promise<KpiItem> {
  const response = await apiPatch<KpiItem, UpdateKpiActualPayload>(`/kpis/${id}/actual`, payload)
  return unwrapApiData(response.data, 'Empty update KPI realization response from server')
}

export async function reviewKpi(id: string, payload: ReviewKpiPayload): Promise<KpiItem> {
  const response = await apiPatch<KpiItem, ReviewKpiPayload>(`/kpis/${id}/review`, payload)
  return unwrapApiData(response.data, 'Empty review KPI response from server')
}

export async function deleteKpi(id: string): Promise<void> {
  await apiDelete<Record<string, never>>(`/kpis/${id}`)
}
