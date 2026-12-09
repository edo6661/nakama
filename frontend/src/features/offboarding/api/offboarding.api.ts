import type {
  CreateOffboardingRequestPayload,
  OffboardingRequest,
  OffboardingStatusFilter,
  ReviewOffboardingPayload,
  UpdateOffboardingClearancePayload,
} from '@/features/offboarding/types/offboarding.types'
import { apiClient, unwrapApiData } from '@/lib/api'
import type { ApiEnvelope } from '@/types/api'

export async function submitOffboardingRequest(
  payload: CreateOffboardingRequestPayload,
): Promise<OffboardingRequest> {
  const response = await apiClient.post<ApiEnvelope<OffboardingRequest>>(
    '/offboarding/requests',
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty submit offboarding response from server')
}

export async function listMyOffboardingRequests(): Promise<OffboardingRequest[]> {
  const response = await apiClient.get<ApiEnvelope<OffboardingRequest[]>>(
    '/offboarding/requests/me',
  )
  return unwrapApiData(response.data.data, 'Empty my offboarding requests response from server')
}

export async function cancelOffboardingRequest(requestId: string): Promise<OffboardingRequest> {
  const response = await apiClient.post<ApiEnvelope<OffboardingRequest>>(
    `/offboarding/requests/${requestId}/cancel`,
  )
  return unwrapApiData(response.data.data, 'Empty cancel offboarding response from server')
}

export async function listOffboardingRequests(
  status?: OffboardingStatusFilter,
): Promise<OffboardingRequest[]> {
  const params = status && status !== 'ALL' ? { status } : undefined
  const response = await apiClient.get<ApiEnvelope<OffboardingRequest[]>>(
    '/offboarding/requests',
    { params },
  )
  return unwrapApiData(response.data.data, 'Empty offboarding queue response from server')
}

export async function reviewOffboardingRequest(
  requestId: string,
  payload: ReviewOffboardingPayload,
): Promise<OffboardingRequest> {
  const response = await apiClient.patch<ApiEnvelope<OffboardingRequest>>(
    `/offboarding/requests/${requestId}/review`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty review offboarding response from server')
}

export async function updateOffboardingClearance(
  requestId: string,
  payload: UpdateOffboardingClearancePayload,
): Promise<OffboardingRequest> {
  const response = await apiClient.patch<ApiEnvelope<OffboardingRequest>>(
    `/offboarding/requests/${requestId}/clearance`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty update clearance response from server')
}

export async function completeOffboardingRequest(requestId: string): Promise<OffboardingRequest> {
  const response = await apiClient.post<ApiEnvelope<OffboardingRequest>>(
    `/offboarding/requests/${requestId}/complete`,
  )
  return unwrapApiData(response.data.data, 'Empty complete offboarding response from server')
}
