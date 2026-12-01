export type NotificationType =
  | 'LEAVE_SUBMITTED'
  | 'LEAVE_REVIEWED'
  | 'CORRECTION_SUBMITTED'
  | 'CORRECTION_REVIEWED'
  | 'PAYSLIP_PUBLISHED'
  | 'MANPOWER_SUBMITTED'
  | (string & {})

export interface NotificationItem {
  id: string
  company_id: string
  user_id: string
  title: string
  message: string
  type: NotificationType
  link_path: string | null
  is_read: boolean
  created_at: string
}

export interface NotificationListResult {
  items: NotificationItem[]
  unread_count: number
  total: number
}

export interface MarkAllReadResult {
  updated_count: number
}
