import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import {
  getEmployeeMe,
  getMe,
  login as loginApi,
  logout as logoutApi,
  switchCompany as switchCompanyApi,
} from '@/features/auth/api/auth.api'
import type {
  AuthResponse,
  AuthUser,
  EmployeeMeSummary,
  LoginInput,
} from '@/features/auth/types/auth.types'
import {
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  setAuthTokens,
  subscribeAuthSessionCleared,
  subscribeAuthTokensUpdated,
} from '@/lib/api'

const AUTH_ME_QUERY_KEY = ['auth', 'me'] as const

export interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  isLoading: boolean
  isLoggingIn: boolean
  isLoggingOut: boolean
  isSwitchingCompany: boolean
  login: (input: LoginInput) => Promise<AuthResponse>
  logout: () => Promise<void>
  switchCompany: (companyId: string) => Promise<AuthResponse>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()

  // track only token presence locally; server user state lives strictly in TanStack Query
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getAccessToken()))
  const pathnameRef = useRef(location.pathname)

  useEffect(() => {
    pathnameRef.current = location.pathname
  }, [location.pathname])

  useEffect(() => {
    const unsubscribeCleared = subscribeAuthSessionCleared(() => {
      if (pathnameRef.current !== '/login') {
        navigate('/login', { replace: true, state: null })
      }
      setHasToken(false)
      queryClient.removeQueries({ queryKey: ['auth'] })
    })

    const unsubscribeUpdated = subscribeAuthTokensUpdated(() => {
      setHasToken(Boolean(getAccessToken()))
    })

    return () => {
      unsubscribeCleared()
      unsubscribeUpdated()
    }
  }, [navigate, queryClient])

  const meQuery = useQuery<AuthUser>({
    queryKey: AUTH_ME_QUERY_KEY,
    queryFn: getMe,
    enabled: hasToken,
    retry: false,
    staleTime: 60_000,
  })

  const shouldFetchEmployeeMe = Boolean(
    hasToken &&
      meQuery.data &&
      (meQuery.data.active_role === 'HC' || meQuery.data.active_role === 'KARYAWAN') &&
      meQuery.data.active_company_id,
  )

  const employeeMeQuery = useQuery<EmployeeMeSummary>({
    queryKey: [
      'auth',
      'employee-me',
      meQuery.data?.id ?? null,
      meQuery.data?.active_company_id ?? null,
    ],
    queryFn: getEmployeeMe,
    enabled: shouldFetchEmployeeMe,
    retry: false,
    staleTime: 60_000,
  })

  const loginMutation = useMutation<AuthResponse, Error, LoginInput>({
    mutationFn: loginApi,
    onSuccess: (data) => {
      setAuthTokens(data.access_token, data.refresh_token)
      setHasToken(true)
      queryClient.setQueryData<AuthUser>(AUTH_ME_QUERY_KEY, data.user)
      void queryClient.invalidateQueries({ queryKey: ['auth', 'employee-me'] })
    },
  })

  const switchCompanyMutation = useMutation<AuthResponse, Error, string>({
    mutationFn: switchCompanyApi,
    onSuccess: (data) => {
      setAuthTokens(data.access_token, data.refresh_token)
      setHasToken(true)
      queryClient.setQueryData<AuthUser>(AUTH_ME_QUERY_KEY, data.user)
      void queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== 'auth',
      })
      void queryClient.invalidateQueries({ queryKey: ['auth', 'employee-me'] })
    },
  })

  const logoutMutation = useMutation<void, Error, void>({
    mutationFn: async () => {
      const refreshToken = getRefreshToken()
      // cancel queries and move to /login before clearing tokens to prevent 401 bursts and stale redirect state
      await queryClient.cancelQueries()
      if (pathnameRef.current !== '/login') {
        navigate('/login', { replace: true, state: null })
      }
      setHasToken(false)
      clearAuthTokens()
      queryClient.clear()

      if (refreshToken) {
        try {
          await logoutApi(refreshToken)
        } catch {
          // ignore server logout errors once local session is already cleared
        }
      }
    },
  })

  const user = useMemo<AuthUser | null>(() => {
    if (!hasToken || !meQuery.data) {
      return null
    }

    if (meQuery.data.is_super_admin) {
      return {
        ...meQuery.data,
        is_manager: false,
      }
    }

    return {
      ...meQuery.data,
      employee_id: employeeMeQuery.data?.id ?? meQuery.data.employee_id,
      full_name: employeeMeQuery.data?.full_name ?? meQuery.data.full_name,
      is_manager: employeeMeQuery.data?.is_manager ?? meQuery.data.is_manager ?? false,
    }
  }, [employeeMeQuery.data, hasToken, meQuery.data])

  const login = useCallback(
    (input: LoginInput) => loginMutation.mutateAsync(input),
    [loginMutation],
  )

  const logout = useCallback(() => logoutMutation.mutateAsync(), [logoutMutation])

  const switchCompany = useCallback(
    (companyId: string) => switchCompanyMutation.mutateAsync(companyId),
    [switchCompanyMutation],
  )

  const isLoading = hasToken && meQuery.isPending

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isLoading,
      isLoggingIn: loginMutation.isPending,
      isLoggingOut: logoutMutation.isPending,
      isSwitchingCompany: switchCompanyMutation.isPending,
      login,
      logout,
      switchCompany,
    }),
    [
      isLoading,
      login,
      loginMutation.isPending,
      logout,
      logoutMutation.isPending,
      switchCompany,
      switchCompanyMutation.isPending,
      user,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
