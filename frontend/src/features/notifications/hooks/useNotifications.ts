import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { useAuth } from '@/features/auth/hooks/useAuth'
import {
  getNotificationStreamUrl,
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/features/notifications/api/notification.api'
import type {
  MarkAllReadResult,
  NotificationItem,
  NotificationListResult,
} from '@/features/notifications/types/notification.types'
import {
  getAccessToken,
  getApiErrorMessage,
  subscribeAuthTokensUpdated,
} from '@/lib/api'

export const NOTIFICATION_QUERY_KEYS = {
  all: ['notifications'] as const,
  list: (userId: string | null, companyId: string | null) =>
    ['notifications', userId ?? 'anonymous', companyId ?? 'global'] as const,
}

function parseSseEventBlock(block: string): { event: string; data: string } | null {
  const lines = block.split('\n')
  let eventName = 'message'
  const dataLines: string[] = []

  for (const line of lines) {
    if (!line || line.startsWith(':')) {
      continue
    }
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart())
    }
  }

  if (dataLines.length === 0) {
    return null
  }
  return { event: eventName, data: dataLines.join('\n') }
}

export function useNotifications() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [tokenRevision, setTokenRevision] = useState(0)
  const seenToastIdsRef = useRef<Set<string>>(new Set())

  const userId = user?.id ?? null
  const companyId = user?.active_company_id ?? null
  const enabled = Boolean(userId && companyId)

  useEffect(() => {
    return subscribeAuthTokensUpdated(() => {
      setTokenRevision((prev) => prev + 1)
    })
  }, [])

  const query = useQuery<NotificationListResult>({
    queryKey: NOTIFICATION_QUERY_KEYS.list(userId, companyId),
    queryFn: () => listMyNotifications(20, 0),
    enabled,
    refetchInterval: enabled ? 30_000 : false,
    staleTime: 10_000,
  })

  useEffect(() => {
    if (!enabled) {
      return
    }

    const token = getAccessToken()
    if (!token) {
      return
    }

    const controller = new AbortController()
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    let attempt = 0

    const scheduleReconnect = (delayMs: number) => {
      if (controller.signal.aborted) {
        return
      }
      retryTimer = setTimeout(() => {
        void connectStream()
      }, delayMs)
    }

    const handleNotificationEvent = (rawPayload: string) => {
      try {
        const parsed = JSON.parse(rawPayload) as NotificationItem
        if (!parsed?.id) {
          return
        }
        void queryClient.invalidateQueries({ queryKey: ['notifications'] })

        if (!seenToastIdsRef.current.has(parsed.id)) {
          seenToastIdsRef.current.add(parsed.id)
          if (seenToastIdsRef.current.size > 100) {
            const oldest = seenToastIdsRef.current.values().next().value
            if (oldest) {
              seenToastIdsRef.current.delete(oldest)
            }
          }
          toast.info(parsed.title, {
            description: parsed.message,
          })
        }
      } catch {
        // ignore malformed sse payload without breaking the stream
      }
    }

    const connectStream = async () => {
      if (controller.signal.aborted) {
        return
      }

      const currentToken = getAccessToken()
      if (!currentToken) {
        return
      }

      try {
        // use fetch + ReadableStream so Authorization Bearer stays in headers instead of URL query
        const response = await fetch(getNotificationStreamUrl(), {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${currentToken}`,
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
        })

        if (response.status === 401) {
          // trigger axios query refresh which emits subscribeAuthTokensUpdated on success
          void queryClient.invalidateQueries({ queryKey: ['notifications'] })
          return
        }

        if (!response.ok || !response.body) {
          throw new Error(`SSE stream failed with status ${response.status}`)
        }

        attempt = 0
        const reader = response.body.getReader()
        const decoder = new TextDecoder('utf-8')
        let buffer = ''

        while (!controller.signal.aborted) {
          const { value, done } = await reader.read()
          if (done) {
            break
          }

          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
          let separatorIdx = buffer.indexOf('\n\n')
          while (separatorIdx !== -1) {
            const rawBlock = buffer.slice(0, separatorIdx)
            buffer = buffer.slice(separatorIdx + 2)

            const parsedEvent = parseSseEventBlock(rawBlock)
            if (parsedEvent?.event === 'notification') {
              handleNotificationEvent(parsedEvent.data)
            }
            separatorIdx = buffer.indexOf('\n\n')
          }
        }

        if (!controller.signal.aborted) {
          scheduleReconnect(3_000)
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return
        }
        attempt += 1
        const backoff = Math.min(30_000, 3_000 * 2 ** (attempt - 1))
        scheduleReconnect(backoff)
      }
    }

    void connectStream()

    return () => {
      controller.abort()
      if (retryTimer) {
        clearTimeout(retryTimer)
      }
    }
  }, [companyId, enabled, queryClient, tokenRevision, userId])

  return query
}

export function useMarkNotificationReadMutation() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const listKey = NOTIFICATION_QUERY_KEYS.list(user?.id ?? null, user?.active_company_id ?? null)

  return useMutation<NotificationItem, Error, string>({
    mutationFn: markNotificationRead,
    onMutate: async (notificationId) => {
      await queryClient.cancelQueries({ queryKey: listKey })
      const previous = queryClient.getQueryData<NotificationListResult>(listKey)
      if (previous) {
        let decremented = false
        const nextItems = previous.items.map((item) => {
          if (item.id === notificationId && !item.is_read) {
            decremented = true
            return { ...item, is_read: true }
          }
          return item
        })
        queryClient.setQueryData<NotificationListResult>(listKey, {
          ...previous,
          items: nextItems,
          unread_count: decremented ? Math.max(0, previous.unread_count - 1) : previous.unread_count,
        })
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
    onError: (err) => {
      toast.error('Failed to mark notification as read', {
        description: getApiErrorMessage(err),
      })
    },
  })
}

export function useMarkAllNotificationsReadMutation() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const listKey = NOTIFICATION_QUERY_KEYS.list(user?.id ?? null, user?.active_company_id ?? null)

  return useMutation<MarkAllReadResult, Error, void>({
    mutationFn: markAllNotificationsRead,
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: listKey })
      const previous = queryClient.getQueryData<NotificationListResult>(listKey)
      if (previous) {
        queryClient.setQueryData<NotificationListResult>(listKey, {
          ...previous,
          items: previous.items.map((item) => ({ ...item, is_read: true })),
          unread_count: 0,
        })
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
    onError: (err) => {
      toast.error('Failed to mark all notifications as read', {
        description: getApiErrorMessage(err),
      })
    },
  })
}
