import type {
  Announcement,
  AnnouncementPayload,
} from '@/features/announcements/types/announcement.types'
import { apiDelete, apiGet, apiPost, apiPut, unwrapApiData } from '@/lib/api'

export async function listAnnouncements(): Promise<Announcement[]> {
  const res = await apiGet<Announcement[]>('/announcements')
  return unwrapApiData(res.data, 'Failed to load announcements')
}

export async function createAnnouncement(payload: AnnouncementPayload): Promise<Announcement> {
  const res = await apiPost<Announcement>('/announcements', payload)
  return unwrapApiData(res.data, 'Failed to create announcement')
}

export async function updateAnnouncement(
  id: string,
  payload: AnnouncementPayload,
): Promise<Announcement> {
  const res = await apiPut<Announcement>(`/announcements/${id}`, payload)
  return unwrapApiData(res.data, 'Failed to update announcement')
}

export async function deleteAnnouncement(id: string): Promise<void> {
  await apiDelete(`/announcements/${id}`)
}
