import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import {
  calculatePayrollPeriod,
  createPayrollPeriod,
  deleteDraftPayrollPeriod,
  finalizePayrollPeriod,
  getMyPayslipById,
  getMyPayslipDownloadUrl,
  getPayrollPeriodDetail,
  getPayslipDownloadUrl,
  listMyPayslips,
  listPayrollPeriods,
  reviewPayrollPeriod,
} from '@/features/payroll/api/payroll.api'
import { formatPeriodLabel } from '@/features/payroll/components/payrollUtils'
import type { CreatePeriodPayload } from '@/features/payroll/types/payroll.types'
import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'
import { openExternalUrl } from '@/lib/utils'

export const PAYROLL_QUERY_KEYS = {
  all: ['payroll'] as const,
  periods: () => ['payroll', 'periods'] as const,
  periodDetail: (periodId: string) => ['payroll', 'periods', periodId] as const,
  myPayslips: () => ['payroll', 'my-payslips'] as const,
  myPayslipDetail: (id: string) => ['payroll', 'my-payslips', id] as const,
}

export function getPayrollErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiRequestError) {
    const detail = isApiErrorDetail(err.error) ? err.error : undefined
    const code = detail?.code

    if (code === 'VALIDATION_ERROR' && detail?.fields) {
      const fieldMessages = Object.entries(detail.fields)
        .map(([field, message]) => `${field}: ${message}`)
        .join('; ')
      if (fieldMessages) {
        return fieldMessages
      }
    }
    if (code === 'PAYROLL_PERIOD_EXISTS') {
      return 'A payroll period for the selected month and year already exists.'
    }
    if (code === 'PAYROLL_PERIOD_LOCKED') {
      if (err.message === 'Only draft periods can be deleted') {
        return err.message
      }
      return 'This payroll period is finalized and locked permanently.'
    }
    if (code === 'PAYROLL_INVALID_TRANSITION') {
      return 'This action is not allowed for the current payroll period status.'
    }
    if (code === 'INVALID_PAYROLL_INPUT') {
      return err.message || 'One or more employees have invalid salary or PTKP configuration.'
    }
    if (code === 'STORAGE_UNAVAILABLE') {
      return 'Cloudflare R2 storage service is currently unavailable.'
    }
    if (code === 'FORBIDDEN_ROLE') {
      return 'Your role is not authorized to access payroll resources.'
    }
  }
  return getApiErrorMessage(err, fallback)
}

export function usePayrollPeriodsQuery(enabled = true) {
  return useQuery({
    queryKey: PAYROLL_QUERY_KEYS.periods(),
    queryFn: listPayrollPeriods,
    enabled,
  })
}

export function usePayrollPeriodDetailQuery(periodId: string | null, enabled = true) {
  return useQuery({
    queryKey: PAYROLL_QUERY_KEYS.periodDetail(periodId ?? ''),
    queryFn: () => getPayrollPeriodDetail(periodId ?? ''),
    enabled: enabled && Boolean(periodId),
  })
}

export function useCreatePeriodMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreatePeriodPayload) => createPayrollPeriod(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: PAYROLL_QUERY_KEYS.periods() })
      toast.success('Payroll period created', {
        description: `${formatPeriodLabel(created.period_month, created.period_year)} initialized as Draft.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create payroll period', {
        description: getPayrollErrorMessage(err, 'Unable to create payroll period.'),
      })
    },
  })
}

export function useDeletePeriodMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (periodId: string) => deleteDraftPayrollPeriod(periodId),
    onSuccess: (_res, periodId) => {
      void queryClient.invalidateQueries({ queryKey: PAYROLL_QUERY_KEYS.periods() })
      queryClient.removeQueries({ queryKey: PAYROLL_QUERY_KEYS.periodDetail(periodId) })
      toast.success('Payroll period deleted', {
        description: 'The draft payroll period and any unfinalized calculations were removed.',
      })
    },
    onError: (err) => {
      toast.error('Failed to delete payroll period', {
        description: getPayrollErrorMessage(err, 'Unable to delete payroll period.'),
      })
    },
  })
}

export function useCalculatePayrollMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (periodId: string) => calculatePayrollPeriod(periodId),
    onSuccess: (detail) => {
      void queryClient.invalidateQueries({ queryKey: PAYROLL_QUERY_KEYS.periods() })
      queryClient.setQueryData(PAYROLL_QUERY_KEYS.periodDetail(detail.period.id), detail)
      toast.success('Payroll calculated', {
        description: `Computed ${detail.payslips.length} employee payslip(s) for ${formatPeriodLabel(detail.period.period_month, detail.period.period_year)}.`,
      })
    },
    onError: (err) => {
      toast.error('Payroll calculation failed', {
        description: getPayrollErrorMessage(err, 'Unable to calculate payroll for this period.'),
      })
    },
  })
}

export function useReviewPayrollMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (periodId: string) => reviewPayrollPeriod(periodId),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: PAYROLL_QUERY_KEYS.periods() })
      void queryClient.invalidateQueries({
        queryKey: PAYROLL_QUERY_KEYS.periodDetail(updated.id),
      })
      toast.success('Payroll marked as reviewed', {
        description: `${formatPeriodLabel(updated.period_month, updated.period_year)} is ready for finalization.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to mark payroll as reviewed', {
        description: getPayrollErrorMessage(err, 'Unable to update payroll review status.'),
      })
    },
  })
}

export function useFinalizePayrollMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (periodId: string) => finalizePayrollPeriod(periodId),
    onSuccess: (finalized) => {
      void queryClient.invalidateQueries({ queryKey: PAYROLL_QUERY_KEYS.periods() })
      void queryClient.invalidateQueries({
        queryKey: PAYROLL_QUERY_KEYS.periodDetail(finalized.id),
      })
      void queryClient.invalidateQueries({ queryKey: PAYROLL_QUERY_KEYS.myPayslips() })
      toast.success('Payroll finalized & PDFs published', {
        description: `${formatPeriodLabel(finalized.period_month, finalized.period_year)} is now locked and employee payslips are published.`,
      })
    },
    onError: (err) => {
      toast.error('Payroll finalization failed', {
        description: getPayrollErrorMessage(err, 'Unable to finalize payroll period.'),
      })
    },
  })
}

export function useMyPayslipsQuery(enabled = true) {
  return useQuery({
    queryKey: PAYROLL_QUERY_KEYS.myPayslips(),
    queryFn: listMyPayslips,
    enabled,
  })
}

export function useMyPayslipDetailQuery(id: string | null, enabled = true) {
  return useQuery({
    queryKey: PAYROLL_QUERY_KEYS.myPayslipDetail(id ?? ''),
    queryFn: () => getMyPayslipById(id ?? ''),
    enabled: enabled && Boolean(id),
  })
}

export type DownloadPayslipPdfTarget =
  | { scope: 'period'; periodId: string; payslipId: string }
  | { scope: 'my'; payslipId: string }

export function useDownloadPayslipPdf() {
  return useMutation({
    mutationFn: (target: DownloadPayslipPdfTarget) =>
      target.scope === 'period'
        ? getPayslipDownloadUrl(target.periodId, target.payslipId)
        : getMyPayslipDownloadUrl(target.payslipId),
    onSuccess: (res) => {
      if (!openExternalUrl(res.url)) {
        toast.info('Pop-up blocked by browser', {
          description: 'Click Open PDF to download your payslip.',
          action: {
            label: 'Open PDF',
            onClick: () => openExternalUrl(res.url),
          },
        })
      }
    },
    onError: (err) => {
      toast.error('Unable to download payslip PDF', {
        description: getPayrollErrorMessage(
          err,
          'Failed to generate presigned download link for this payslip.',
        ),
      })
    },
  })
}
