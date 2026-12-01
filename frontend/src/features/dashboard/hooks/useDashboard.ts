import { useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'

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
import { getApiErrorMessage } from '@/lib/api'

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
      toast.success('Attendance report downloaded', {
        description: `Exported ${vars.format.toUpperCase()} report for ${String(vars.month).padStart(2, '0')}/${vars.year}.`,
      })
    },
    onError: (err) => {
      toast.error('Attendance export failed', {
        description: getApiErrorMessage(err, 'Unable to export attendance report.'),
      })
    },
  })
}

export function useExportPayrollMutation() {
  return useMutation({
    mutationFn: (params: ExportPayrollParams) => exportPayrollReport(params),
    onSuccess: () => {
      toast.success('Payroll report downloaded', {
        description: 'Excel (.xlsx) payroll recapitulation has been generated.',
      })
    },
    onError: (err) => {
      toast.error('Payroll export failed', {
        description: getApiErrorMessage(err, 'Unable to export payroll report.'),
      })
    },
  })
}
