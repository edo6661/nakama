import type {
  AssignCompanyAssetPayload,
  CompanyAsset,
  CompanyAssetFilter,
  ReturnCompanyAssetPayload,
  UpsertCompanyAssetPayload,
} from '@/features/assets/types/assets.types'
import { apiClient, unwrapApiData } from '@/lib/api'
import type { ApiEnvelope } from '@/types/api'

export async function listAssets(filter?: CompanyAssetFilter): Promise<CompanyAsset[]> {
  const params: Record<string, string> = {}
  if (filter?.search?.trim()) params.search = filter.search.trim()
  if (filter?.category && filter.category !== 'ALL') params.category = filter.category
  if (filter?.status && filter.status !== 'ALL') params.status = filter.status
  if (filter?.assigned_to_employee_id) {
    params.assigned_to_employee_id = filter.assigned_to_employee_id
  }

  const response = await apiClient.get<ApiEnvelope<CompanyAsset[]>>('/assets', { params })
  return unwrapApiData(response.data.data, 'Empty assets response from server')
}

export async function listEmployeeAssets(employeeId: string): Promise<CompanyAsset[]> {
  const response = await apiClient.get<ApiEnvelope<CompanyAsset[]>>(
    `/employees/${employeeId}/assets`,
  )
  return unwrapApiData(response.data.data, 'Empty employee assets response from server')
}

export async function listMyAssets(): Promise<CompanyAsset[]> {
  const response = await apiClient.get<ApiEnvelope<CompanyAsset[]>>('/employees/me/assets')
  return unwrapApiData(response.data.data, 'Empty my assets response from server')
}

export async function createAsset(payload: UpsertCompanyAssetPayload): Promise<CompanyAsset> {
  const response = await apiClient.post<ApiEnvelope<CompanyAsset>>('/assets', payload)
  return unwrapApiData(response.data.data, 'Empty create asset response from server')
}

export async function updateAsset(
  assetId: string,
  payload: UpsertCompanyAssetPayload,
): Promise<CompanyAsset> {
  const response = await apiClient.put<ApiEnvelope<CompanyAsset>>(`/assets/${assetId}`, payload)
  return unwrapApiData(response.data.data, 'Empty update asset response from server')
}

export async function assignAsset(
  assetId: string,
  payload: AssignCompanyAssetPayload,
): Promise<CompanyAsset> {
  const response = await apiClient.post<ApiEnvelope<CompanyAsset>>(
    `/assets/${assetId}/assign`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty assign asset response from server')
}

export async function returnAsset(
  assetId: string,
  payload?: ReturnCompanyAssetPayload,
): Promise<CompanyAsset> {
  const response = await apiClient.post<ApiEnvelope<CompanyAsset>>(
    `/assets/${assetId}/return`,
    payload ?? {},
  )
  return unwrapApiData(response.data.data, 'Empty return asset response from server')
}

export async function deleteAsset(assetId: string): Promise<void> {
  await apiClient.delete(`/assets/${assetId}`)
}
