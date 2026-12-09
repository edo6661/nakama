import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  updateAnnouncement,
} from '@/features/announcements/api/announcement.api'
import type { AnnouncementPayload } from '@/features/announcements/types/announcement.types'
import { notify } from '@/lib/notify'

export const ANNOUNCEMENTS_QUERY_KEY = ['announcements'] as const

export function useAnnouncementsQuery() {
  return useQuery({
    queryKey: ANNOUNCEMENTS_QUERY_KEY,
    queryFn: listAnnouncements,
    staleTime: 60_000,
  })
}

export function useCreateAnnouncementMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: AnnouncementPayload) => createAnnouncement(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ANNOUNCEMENTS_QUERY_KEY })
      notify.success('dashboard:announcements.toast.created')
    },
  })
}

export function useUpdateAnnouncementMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: AnnouncementPayload }) =>
      updateAnnouncement(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ANNOUNCEMENTS_QUERY_KEY })
      notify.success('dashboard:announcements.toast.updated')
    },
  })
}

export function useDeleteAnnouncementMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteAnnouncement(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ANNOUNCEMENTS_QUERY_KEY })
      notify.success('dashboard:announcements.toast.deleted')
    },
  })
}
