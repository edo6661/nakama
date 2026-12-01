import type {
  Company,
  CompanyListResult,
  CreateCompanyPayload,
  ListCompaniesParams,
  UpdateCompanyPayload,
} from '@/features/superadmin/types/superadmin.types'
import { apiClient, unwrapApiData } from '@/lib/api'
import type { ApiEnvelope } from '@/types/api'

export async function listCompanies(
  params?: ListCompaniesParams,
): Promise<CompanyListResult> {
  const trimmedSearch = params?.search?.trim()
  const response = await apiClient.get<ApiEnvelope<CompanyListResult>>('/superadmin/companies', {
    params: {
      search: trimmedSearch ? trimmedSearch : undefined,
      limit: params?.limit ?? 100,
      offset: params?.offset ?? 0,
    },
  })
  return unwrapApiData(response.data.data, 'Empty companies response from server')
}

export async function getCompanyById(id: string): Promise<Company> {
  const response = await apiClient.get<ApiEnvelope<Company>>(`/superadmin/companies/${id}`)
  return unwrapApiData(response.data.data, 'Empty company detail response from server')
}

export async function createCompany(payload: CreateCompanyPayload): Promise<Company> {
  const response = await apiClient.post<ApiEnvelope<Company>>('/superadmin/companies', payload)
  return unwrapApiData(response.data.data, 'Empty create company response from server')
}

export async function updateCompany(
  id: string,
  payload: UpdateCompanyPayload,
): Promise<Company> {
  const response = await apiClient.put<ApiEnvelope<Company>>(`/superadmin/companies/${id}`, payload)
  return unwrapApiData(response.data.data, 'Empty update company response from server')
}

export async function deleteCompany(id: string): Promise<void> {
  await apiClient.delete<ApiEnvelope<null>>(`/superadmin/companies/${id}`)
}
