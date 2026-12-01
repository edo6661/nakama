import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { listAuditLogs } from '@/features/audit-logs/api/audit.api'
import type { AuditLogFilterParams } from '@/features/audit-logs/types/audit.types'

export const AUDIT_LOGS_QUERY_KEY = ['admin', 'audit-logs'] as const

export function useAuditLogsQuery(filters: AuditLogFilterParams) {
  return useQuery({
    queryKey: [
      ...AUDIT_LOGS_QUERY_KEY,
      {
        entity: filters.entity ?? '',
        action: filters.action ?? '',
        from: filters.from ?? '',
        to: filters.to ?? '',
        limit: filters.limit ?? 20,
        offset: filters.offset ?? 0,
      },
    ] as const,
    queryFn: () => listAuditLogs(filters),
    placeholderData: keepPreviousData,
  })
}
