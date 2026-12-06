export type PayrollStatus = 'DRAFT' | 'CALCULATED' | 'REVIEWED_BY_HC' | 'FINALIZED'

export interface PayrollPeriod {
  id: string
  company_id: string
  period_month: number
  period_year: number
  total_gross: number
  total_net: number
  status: PayrollStatus
  finalized_at: string | null
  created_at: string
}

export interface PayslipDetail {
  id: string
  company_id: string
  payroll_period_id: string
  employee_id: string
  company_name?: string
  period_month?: number
  period_year?: number
  period_status?: PayrollStatus | string
  finalized_at?: string | null
  employee_nik: string
  employee_name: string
  department_name?: string
  position_name?: string
  ptkp_status?: string
  bank_name?: string | null
  bank_account_number?: string | null
  npwp?: string | null
  basic_salary: number
  allowance: number
  working_days: number
  alpha_count: number
  alpha_cut: number
  bpjs_kes_cut: number
  bpjs_tk_cut: number
  pph21_ter_cut: number
  take_home_pay: number
  payslip_pdf_url: string | null
  created_at: string
  // formula snapshot; null for slips calculated before the snapshot columns existed
  taxable_gross: number | null
  ter_category: TERCategory | null
  /** fraction, 0.07 = 7% */
  ter_rate: number | null
  bpjs_kes_basis: number | null
  bpjs_jp_basis: number | null
}

export type TERCategory = 'A' | 'B' | 'C'

export interface PayrollPeriodDetail {
  period: PayrollPeriod
  payslips: PayslipDetail[]
}

export interface CreatePeriodPayload {
  period_month: number
  period_year: number
}

export interface PayslipDownloadURL {
  url: string
  expires_in: number
}
