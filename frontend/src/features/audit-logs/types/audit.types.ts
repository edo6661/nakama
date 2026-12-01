export interface AuditLog {
  id: string
  company_id: string | null
  user_id: string | null
  action: string
  entity: string
  entity_id: string
  payload: Record<string, unknown> | null
  created_at: string
}

export interface AuditLogListResult {
  items: AuditLog[]
  total: number
  limit: number
  offset: number
}

export interface AuditLogFilterParams {
  entity?: string
  action?: string
  from?: string
  to?: string
  limit?: number
  offset?: number
}
