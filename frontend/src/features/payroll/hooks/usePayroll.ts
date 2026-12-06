import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
import i18n from '@/i18n'
import { getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'
import { openExternalUrl } from '@/lib/utils'

export const PAYROLL_QUERY_KEYS = {
  all: ['payroll'] as const,
  periods: () => ['payroll', 'periods'] as const,
  periodDetail: (periodId: string) => ['payroll', 'periods', periodId] as const,
  myPayslips: () => ['payroll', 'my-payslips'] as const,
  myPayslipDetail: (id: string) => ['payroll', 'my-payslips', id] as const,
}

export function getPayrollErrorMessage(err: unknown, fallback: string): string {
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
      notify.success('payroll:toast.created.title', {
        description: i18n.t('payroll:toast.created.description', {
          period: formatPeriodLabel(created.period_month, created.period_year),
        }),
      })
    },
    onError: (err) => {
      notify.error('payroll:toast.created.failedTitle', {
        description: getPayrollErrorMessage(err, i18n.t('payroll:createPeriod.submitFailed')),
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
      notify.success('payroll:toast.deleted.title', {
        description: i18n.t('payroll:toast.deleted.description'),
      })
    },
    onError: (err) => {
      notify.error('payroll:toast.deleted.failedTitle', {
        description: getPayrollErrorMessage(err, i18n.t('payroll:toast.deleted.failedFallback')),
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
      notify.success('payroll:toast.calculated.title', {
        // plural keys are resolved here because notify only resolves exact keys
        description: i18n.t('payroll:toast.calculated.description', {
          count: detail.payslips.length,
          period: formatPeriodLabel(detail.period.period_month, detail.period.period_year),
        }),
      })
    },
    onError: (err) => {
      notify.error('payroll:toast.calculated.failedTitle', {
        description: getPayrollErrorMessage(
          err,
          i18n.t('payroll:toast.calculated.failedFallback'),
        ),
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
      notify.success('payroll:toast.reviewed.title', {
        description: i18n.t('payroll:toast.reviewed.description', {
          period: formatPeriodLabel(updated.period_month, updated.period_year),
        }),
      })
    },
    onError: (err) => {
      notify.error('payroll:toast.reviewed.failedTitle', {
        description: getPayrollErrorMessage(err, i18n.t('payroll:toast.reviewed.failedFallback')),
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
      notify.success('payroll:toast.finalized.title', {
        description: i18n.t('payroll:toast.finalized.description', {
          period: formatPeriodLabel(finalized.period_month, finalized.period_year),
        }),
      })
    },
    onError: (err) => {
      notify.error('payroll:toast.finalized.failedTitle', {
        description: getPayrollErrorMessage(err, i18n.t('payroll:toast.finalized.failedFallback')),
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
        // action label is not resolved by notify, so translate it here
        notify.info('payroll:toast.pdf.popupBlockedTitle', {
          description: 'payroll:toast.pdf.popupBlockedDescription',
          action: {
            label: i18n.t('payroll:toast.pdf.openPdf'),
            onClick: () => openExternalUrl(res.url),
          },
        })
      }
    },
    onError: (err) => {
      notify.error('payroll:toast.pdf.failedTitle', {
        description: getPayrollErrorMessage(err, i18n.t('payroll:toast.pdf.failedFallback')),
      })
    },
  })
}
