import type {
  MarkAllReadResult,
  NotificationItem,
  NotificationListResult,
} from '@/features/notifications/types/notification.types'
import { API_BASE_URL, apiClient, unwrapApiData } from '@/lib/api'
import type { ApiEnvelope } from '@/types/api'

export async function listMyNotifications(
  limit = 20,
  offset = 0,
): Promise<NotificationListResult> {
  const response = await apiClient.get<ApiEnvelope<NotificationListResult>>('/notifications', {
    params: { limit, offset },
  })
  return unwrapApiData(response.data.data, 'Empty notifications response from server')
}

export async function markNotificationRead(id: string): Promise<NotificationItem> {
  const response = await apiClient.patch<ApiEnvelope<NotificationItem>>(
    `/notifications/${id}/read`,
  )
  return unwrapApiData(response.data.data, 'Empty mark notification read response from server')
}

export async function markAllNotificationsRead(): Promise<MarkAllReadResult> {
  const response = await apiClient.patch<ApiEnvelope<MarkAllReadResult>>(
    '/notifications/read-all',
  )
  return unwrapApiData(response.data.data, 'Empty mark all read response from server')
}

export function getNotificationStreamUrl(): string {
  return `${API_BASE_URL}/notifications/stream`
}
