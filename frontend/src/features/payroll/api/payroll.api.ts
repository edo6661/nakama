import type {
  CreatePeriodPayload,
  PayrollPeriod,
  PayrollPeriodDetail,
  PayslipDetail,
  PayslipDownloadURL,
} from '@/features/payroll/types/payroll.types'
import { apiDelete, apiGet, apiPost, unwrapApiData } from '@/lib/api'

export async function listPayrollPeriods(): Promise<PayrollPeriod[]> {
  const res = await apiGet<PayrollPeriod[]>('/payroll/periods')
  return unwrapApiData(res.data, 'Failed to load payroll periods')
}

export async function createPayrollPeriod(payload: CreatePeriodPayload): Promise<PayrollPeriod> {
  const res = await apiPost<PayrollPeriod, CreatePeriodPayload>('/payroll/periods', payload)
  return unwrapApiData(res.data, 'Failed to create payroll period')
}

export async function getPayrollPeriodDetail(periodId: string): Promise<PayrollPeriodDetail> {
  const res = await apiGet<PayrollPeriodDetail>(`/payroll/periods/${periodId}`)
  return unwrapApiData(res.data, 'Failed to load payroll period detail')
}

export async function deleteDraftPayrollPeriod(periodId: string): Promise<void> {
  await apiDelete<null>(`/payroll/periods/${periodId}`)
}

export async function calculatePayrollPeriod(periodId: string): Promise<PayrollPeriodDetail> {
  const res = await apiPost<PayrollPeriodDetail>(`/payroll/periods/${periodId}/calculate`)
  return unwrapApiData(res.data, 'Failed to calculate payroll period')
}

export async function reviewPayrollPeriod(periodId: string): Promise<PayrollPeriod> {
  const res = await apiPost<PayrollPeriod>(`/payroll/periods/${periodId}/review`)
  return unwrapApiData(res.data, 'Failed to mark payroll period as reviewed')
}

export async function finalizePayrollPeriod(periodId: string): Promise<PayrollPeriod> {
  const res = await apiPost<PayrollPeriod>(`/payroll/periods/${periodId}/finalize`)
  return unwrapApiData(res.data, 'Failed to finalize payroll period')
}

export async function getPayslipDownloadUrl(
  periodId: string,
  payslipId: string,
): Promise<PayslipDownloadURL> {
  const res = await apiGet<PayslipDownloadURL>(
    `/payroll/periods/${periodId}/payslips/${payslipId}/pdf-url`,
  )
  return unwrapApiData(res.data, 'Failed to generate payslip PDF link')
}

export async function listMyPayslips(): Promise<PayslipDetail[]> {
  const res = await apiGet<PayslipDetail[]>('/payroll/my-payslips')
  return unwrapApiData(res.data, 'Failed to load your payslips')
}

export async function getMyPayslipById(payslipId: string): Promise<PayslipDetail> {
  const res = await apiGet<PayslipDetail>(`/payroll/my-payslips/${payslipId}`)
  return unwrapApiData(res.data, 'Failed to load payslip details')
}

export async function getMyPayslipDownloadUrl(payslipId: string): Promise<PayslipDownloadURL> {
  const res = await apiGet<PayslipDownloadURL>(`/payroll/my-payslips/${payslipId}/pdf-url`)
  return unwrapApiData(res.data, 'Failed to generate payslip PDF link')
}
