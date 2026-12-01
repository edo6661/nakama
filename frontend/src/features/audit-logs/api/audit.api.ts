import type {
  AuditLogFilterParams,
  AuditLogListResult,
} from '@/features/audit-logs/types/audit.types'
import { apiClient, unwrapApiData } from '@/lib/api'
import type { ApiEnvelope } from '@/types/api'

export async function listAuditLogs(
  params?: AuditLogFilterParams,
): Promise<AuditLogListResult> {
  const response = await apiClient.get<ApiEnvelope<AuditLogListResult>>('/admin/audit-logs', {
    params: {
      entity: params?.entity?.trim() || undefined,
      action: params?.action?.trim() || undefined,
      from: params?.from?.trim() || undefined,
      to: params?.to?.trim() || undefined,
      limit: params?.limit ?? 20,
      offset: params?.offset ?? 0,
    },
  })
  return unwrapApiData(response.data.data, 'Empty audit logs response from server')
}
