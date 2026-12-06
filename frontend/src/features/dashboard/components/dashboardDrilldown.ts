// query keys must match the url params parsed by each target page

function withQuery(path: string, params: Record<string, string | number | null | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') {
      search.set(key, String(value))
    }
  }
  const query = search.toString()
  return query ? `${path}?${query}` : path
}

export function employeesHref(params: { status?: 'ACTIVE'; department?: string }): string {
  return withQuery('/employees', params)
}

export function masterDataHref(tab: 'org' | 'branches'): string {
  return withQuery('/master-data', { tab })
}

export function attendanceRecapHref(params: {
  from: string
  to: string
  status?: 'PRESENT' | 'LATE' | 'ALPHA'
}): string {
  return withQuery('/attendance/manage', { tab: 'recap', ...params })
}

export function attendanceCorrectionsHref(): string {
  return withQuery('/attendance/manage', { tab: 'corrections' })
}

export function manpowerHref(status: 'PENDING'): string {
  return withQuery('/recruitment/manpower', { status })
}

export function payrollHref(periodId: string): string {
  return withQuery('/payroll', { period: periodId })
}

export function pipelineHref(stage: string): string {
  return withQuery('/recruitment/pipeline', { stage })
}

export function kpiHref(quarter: number | null, year: number | null): string {
  return quarter && year ? withQuery('/kpi', { quarter, year }) : '/kpi'
}
