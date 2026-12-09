import type {
  CompanyProfile,
  UpdateCompanyProfilePayload,
} from '@/features/company-settings/types/companySettings.types'
import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api'

export async function fetchCompanyProfile(): Promise<CompanyProfile> {
  const res = await apiGet<CompanyProfile>('/company/profile')
  if (!res.data) {
    throw new Error('Company profile response was empty')
  }
  return res.data
}

export async function updateCompanyProfile(
  payload: UpdateCompanyProfilePayload,
): Promise<CompanyProfile> {
  const res = await apiPut<CompanyProfile, UpdateCompanyProfilePayload>(
    '/company/profile',
    payload,
  )
  if (!res.data) {
    throw new Error('Updated company profile response was empty')
  }
  return res.data
}

export async function uploadCompanyLogo(file: File): Promise<CompanyProfile> {
  const formData = new FormData()
  formData.append('logo', file)
  const res = await apiPost<CompanyProfile, FormData>('/company/logo', formData)
  if (!res.data) {
    throw new Error('Uploaded company logo response was empty')
  }
  return res.data
}

export async function deleteCompanyLogo(): Promise<CompanyProfile> {
  const res = await apiDelete<CompanyProfile>('/company/logo')
  if (!res.data) {
    throw new Error('Deleted company logo response was empty')
  }
  return res.data
}
