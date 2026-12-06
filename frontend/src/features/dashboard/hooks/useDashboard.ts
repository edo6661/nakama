import { useMutation, useQuery } from '@tanstack/react-query'

import { useAuth } from '@/features/auth/hooks/useAuth'
import {
  exportAttendanceReport,
  exportPayrollReport,
  getDashboardSummary,
} from '@/features/dashboard/api/dashboard.api'
import type {
  ExportAttendanceParams,
  ExportPayrollParams,
} from '@/features/dashboard/types/dashboard.types'
import { formatMonthYear } from '@/lib/format'
import { notify } from '@/lib/notify'

export const DASHBOARD_QUERY_KEYS = {
  all: ['dashboard'] as const,
  summary: (companyId: string | null, role: string | null, days: number) =>
    ['dashboard', 'summary', companyId, role, days] as const,
}

export function useDashboardSummaryQuery(days = 30) {
  const { user } = useAuth()
  const companyId = user?.active_company_id ?? null
  const role = user?.active_role ?? null

  return useQuery({
    queryKey: DASHBOARD_QUERY_KEYS.summary(companyId, role, days),
    queryFn: () => getDashboardSummary(days),
    // skip tenant dashboard fetch for super admin before redirect to /superadmin/companies
    enabled: Boolean(user && !user.is_super_admin && companyId),
    staleTime: 30_000,
  })
}

export function useExportAttendanceMutation() {
  return useMutation({
    mutationFn: (params: ExportAttendanceParams) => exportAttendanceReport(params),
    onSuccess: (_data, vars) => {
      notify.success('dashboard:exports.toasts.attendanceSuccess', {
        description: 'dashboard:exports.toasts.attendanceSuccessDescription',
        descriptionValues: {
          format: vars.format.toUpperCase(),
          period: formatMonthYear(vars.month, vars.year),
        },
      })
    },
    onError: (err) => {
      notify.error('dashboard:exports.toasts.attendanceError', {
        description: 'dashboard:exports.toasts.attendanceErrorFallback',
        error: err,
      })
    },
  })
}

export function useExportPayrollMutation() {
  return useMutation({
    mutationFn: (params: ExportPayrollParams) => exportPayrollReport(params),
    onSuccess: () => {
      notify.success('dashboard:exports.toasts.payrollSuccess', {
        description: 'dashboard:exports.toasts.payrollSuccessDescription',
      })
    },
    onError: (err) => {
      notify.error('dashboard:exports.toasts.payrollError', {
        description: 'dashboard:exports.toasts.payrollErrorFallback',
        error: err,
      })
    },
  })
}
