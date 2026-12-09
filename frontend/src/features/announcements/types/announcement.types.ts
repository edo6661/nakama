export type AnnouncementCategory = 'GENERAL' | 'POLICY' | 'EVENT' | 'URGENT'

export const ANNOUNCEMENT_CATEGORIES: readonly AnnouncementCategory[] = [
  'GENERAL',
  'POLICY',
  'EVENT',
  'URGENT',
]

export interface Announcement {
  id: string
  company_id: string
  title: string
  content: string
  category: AnnouncementCategory
  is_pinned: boolean
  published_by: string | null
  published_by_name: string | null
  created_at: string
  updated_at: string
}

export interface AnnouncementPayload {
  title: string
  content: string
  category: AnnouncementCategory
  is_pinned: boolean
}
