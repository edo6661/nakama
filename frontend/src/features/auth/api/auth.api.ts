import type {
  AuthResponse,
  AuthUser,
  EmployeeMeSummary,
  LoginInput,
} from '@/features/auth/types/auth.types'
import { ApiRequestError, apiGet, apiPost } from '@/lib/api'

function unwrapData<T>(data: T | null, fallbackError: string): T {
  if (data === null) {
    throw new ApiRequestError(fallbackError)
  }
  return data
}

export async function login(input: LoginInput): Promise<AuthResponse> {
  const response = await apiPost<AuthResponse, LoginInput>('/auth/login', input)
  return unwrapData(response.data, 'Empty login response from server')
}

export async function refresh(refreshToken: string): Promise<AuthResponse> {
  const response = await apiPost<AuthResponse, { refresh_token: string }>('/auth/refresh', {
    refresh_token: refreshToken,
  })
  return unwrapData(response.data, 'Empty refresh response from server')
}

export async function logout(refreshToken: string | null): Promise<void> {
  await apiPost<null, { refresh_token: string }>('/auth/logout', {
    refresh_token: refreshToken ?? '',
  })
}

export async function switchCompany(companyId: string): Promise<AuthResponse> {
  const response = await apiPost<AuthResponse, { company_id: string }>('/auth/switch-company', {
    company_id: companyId,
  })
  return unwrapData(response.data, 'Empty switch-company response from server')
}

export async function getMe(): Promise<AuthUser> {
  const response = await apiGet<AuthUser>('/auth/me')
  return unwrapData(response.data, 'Empty user profile response from server')
}

export async function getEmployeeMe(): Promise<EmployeeMeSummary> {
  try {
    const response = await apiGet<EmployeeMeSummary>('/employees/me')
    return response.data ?? { is_manager: false }
  } catch (err) {
    // scope 10 adds /employees/me; degrade gracefully before that module exists
    if (
      err instanceof ApiRequestError &&
      (err.status === 404 || err.status === 403 || err.status === 501)
    ) {
      return { is_manager: false }
    }
    return { is_manager: false }
  }
}
