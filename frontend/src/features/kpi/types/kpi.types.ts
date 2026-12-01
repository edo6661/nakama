export interface KpiItem {
  id: string
  company_id: string
  employee_id: string
  employee_name?: string
  employee_nik?: string
  quarter: number
  year: number
  title: string
  weight_percentage: number
  target_metric: string
  actual_metric: string | null
  score: number
  feedback: string | null
  created_at: string
}

export interface KpiSummary {
  quarter: number
  year: number
  items: KpiItem[]
  total_weight: number
  remaining_weight: number
  weighted_score: number
  performance_category: string
}

export interface KpiPeriodParams {
  quarter: number
  year: number
}

export interface TeamKpiParams {
  employee_id: string
  quarter: number
  year: number
}

export interface CreateKpiPayload {
  employee_id: string
  quarter: number
  year: number
  title: string
  weight_percentage: number
  target_metric: string
}

export interface UpdateKpiPayload {
  title: string
  weight_percentage: number
  target_metric: string
}

export interface UpdateKpiActualPayload {
  actual_metric: string
}

export interface ReviewKpiPayload {
  score: number
  feedback: string | null
}
