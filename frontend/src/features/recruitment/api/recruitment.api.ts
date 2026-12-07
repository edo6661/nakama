import type {
  Applicant,
  ApplicantFileURL,
  ApplicantListParams,
  ApplicantListResult,
  ApplyPublicJobPayload,
  CVProfile,
  ConvertToEmployeePayload,
  ConvertToEmployeeResult,
  CreateManpowerRequestPayload,
  GenerateOfferingPayload,
  GenerateOfferingResult,
  ManpowerRequest,
  ManpowerRequestListParams,
  PublicCareersResponse,
  PublishManpowerRequestPayload,
  ReviewManpowerRequestPayload,
  UpdateApplicantStagePayload,
} from '@/features/recruitment/types/recruitment.types'
import { apiGet, apiPatch, apiPost, unwrapApiData } from '@/lib/api'

export async function getPublicCareers(companyCode: string): Promise<PublicCareersResponse> {
  const res = await apiGet<PublicCareersResponse>(
    `/public/careers/${encodeURIComponent(companyCode.trim())}`,
  )
  return unwrapApiData(res.data, 'Unable to load public career vacancies')
}

export async function parsePublicCV(
  companyCode: string,
  payload: { file: File; lang: 'en' | 'id' },
  signal?: AbortSignal,
): Promise<CVProfile> {
  const formData = new FormData()
  formData.append('cv', payload.file)
  formData.append('lang', payload.lang)

  const res = await apiPost<CVProfile, FormData>(
    `/public/careers/${encodeURIComponent(companyCode.trim())}/cv-parse`,
    formData,
    {
      signal,
      timeout: 35_000,
    },
  )
  return unwrapApiData(res.data, 'Empty response while extracting CV')
}

export async function applyPublicJob(
  companyCode: string,
  payload: ApplyPublicJobPayload,
): Promise<Applicant> {
  const formData = new FormData()
  formData.append('manpower_request_id', payload.manpower_request_id)
  formData.append('full_name', payload.full_name.trim())
  formData.append('email', payload.email.trim())
  formData.append('phone', payload.phone.trim())
  if (payload.notes && payload.notes.trim()) {
    formData.append('notes', payload.notes.trim())
  }
  if (payload.headline && payload.headline.trim()) {
    formData.append('headline', payload.headline.trim())
  }
  if (payload.location && payload.location.trim()) {
    formData.append('location', payload.location.trim())
  }
  if (payload.linkedin_url && payload.linkedin_url.trim()) {
    formData.append('linkedin_url', payload.linkedin_url.trim())
  }
  if (payload.github_url && payload.github_url.trim()) {
    formData.append('github_url', payload.github_url.trim())
  }
  if (payload.portfolio_url && payload.portfolio_url.trim()) {
    formData.append('portfolio_url', payload.portfolio_url.trim())
  }
  if (payload.years_experience !== null && payload.years_experience !== undefined) {
    formData.append('years_experience', String(payload.years_experience))
  }
  if (payload.summary && payload.summary.trim()) {
    formData.append('summary', payload.summary.trim())
  }
  if (payload.skills && payload.skills.length > 0) {
    formData.append('skills', JSON.stringify(payload.skills))
  }
  if (payload.education && payload.education.length > 0) {
    formData.append('education', JSON.stringify(payload.education))
  }
  if (payload.experience && payload.experience.length > 0) {
    formData.append('experience', JSON.stringify(payload.experience))
  }
  if (payload.profile_source) {
    formData.append('profile_source', payload.profile_source)
  }
  formData.append('resume', payload.resume)

  const res = await apiPost<Applicant, FormData>(
    `/public/careers/${encodeURIComponent(companyCode.trim())}/apply`,
    formData,
  )
  return unwrapApiData(res.data, 'Empty response while submitting application')
}

export async function listManpowerRequests(
  params: ManpowerRequestListParams = {},
): Promise<ManpowerRequest[]> {
  const searchParams = new URLSearchParams()
  if (params.status) {
    searchParams.set('status', params.status)
  }
  const qs = searchParams.toString()
  const res = await apiGet<ManpowerRequest[]>(
    qs ? `/recruitment/manpower-requests?${qs}` : '/recruitment/manpower-requests',
  )
  return res.data ?? []
}

export async function createManpowerRequest(
  payload: CreateManpowerRequestPayload,
): Promise<ManpowerRequest> {
  const res = await apiPost<ManpowerRequest, CreateManpowerRequestPayload>(
    '/recruitment/manpower-requests',
    payload,
  )
  return unwrapApiData(res.data, 'Empty response while creating manpower request')
}

export async function reviewManpowerRequest(
  id: string,
  payload: ReviewManpowerRequestPayload,
): Promise<ManpowerRequest> {
  const res = await apiPatch<ManpowerRequest, ReviewManpowerRequestPayload>(
    `/recruitment/manpower-requests/${id}/review`,
    payload,
  )
  return unwrapApiData(res.data, 'Empty response while reviewing manpower request')
}

export async function publishManpowerRequest(
  id: string,
  payload: PublishManpowerRequestPayload,
): Promise<ManpowerRequest> {
  const res = await apiPatch<ManpowerRequest, PublishManpowerRequestPayload>(
    `/recruitment/manpower-requests/${id}/publish`,
    payload,
  )
  return unwrapApiData(res.data, 'Empty response while updating vacancy publication')
}

export async function listApplicants(
  params: ApplicantListParams = {},
): Promise<ApplicantListResult> {
  const searchParams = new URLSearchParams()
  if (params.manpower_request_id) {
    searchParams.set('manpower_request_id', params.manpower_request_id)
  }
  if (params.stage) {
    searchParams.set('stage', params.stage)
  }
  if (params.search && params.search.trim()) {
    searchParams.set('search', params.search.trim())
  }
  if (params.converted) {
    searchParams.set('converted', params.converted)
  }
  const qs = searchParams.toString()
  const res = await apiGet<ApplicantListResult>(
    qs ? `/recruitment/applicants?${qs}` : '/recruitment/applicants',
  )
  return res.data ?? { items: [], hidden_onboarded_count: 0 }
}

export async function getApplicantResumeUrl(applicantId: string): Promise<ApplicantFileURL> {
  const res = await apiGet<ApplicantFileURL>(
    `/recruitment/applicants/${applicantId}/resume-url`,
  )
  return unwrapApiData(res.data, 'Resume presigned URL unavailable')
}

export async function getApplicantOfferingLetterUrl(
  applicantId: string,
): Promise<ApplicantFileURL> {
  const res = await apiGet<ApplicantFileURL>(
    `/recruitment/applicants/${applicantId}/offering-letter-url`,
  )
  return unwrapApiData(res.data, 'Offering letter presigned URL unavailable')
}

export async function updateApplicantStage(
  applicantId: string,
  payload: UpdateApplicantStagePayload,
): Promise<Applicant> {
  const res = await apiPatch<Applicant, UpdateApplicantStagePayload>(
    `/recruitment/applicants/${applicantId}/stage`,
    payload,
  )
  return unwrapApiData(res.data, 'Empty response while updating applicant stage')
}

export async function generateOfferingLetter(
  applicantId: string,
  payload: GenerateOfferingPayload,
): Promise<GenerateOfferingResult> {
  const res = await apiPost<GenerateOfferingResult, GenerateOfferingPayload>(
    `/recruitment/applicants/${applicantId}/offering-letter`,
    payload,
  )
  return unwrapApiData(res.data, 'Empty response while generating offering letter')
}

export async function convertApplicantToEmployee(
  applicantId: string,
  payload: ConvertToEmployeePayload,
): Promise<ConvertToEmployeeResult> {
  const res = await apiPost<ConvertToEmployeeResult, ConvertToEmployeePayload>(
    `/recruitment/applicants/${applicantId}/convert`,
    payload,
  )
  return unwrapApiData(res.data, 'Empty response while converting applicant to employee')
}
