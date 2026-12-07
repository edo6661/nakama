import { useCallback, useEffect, useRef, useState } from 'react'

import { ChatStreamError, streamChat } from '@/features/chatbot/api/chatbot.api'
import type {
  ChatErrorState,
  ChatMessage,
  ChatMode,
  ChatRequestMessage,
  ChatStreamEvent,
} from '@/features/chatbot/types/chatbot.types'
import { getActiveLanguage } from '@/i18n'

function readPositiveIntEnv(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

// must mirror the gateway caps (AI_MAX_INPUT_CHARS / AI_MAX_HISTORY_MESSAGES) or requests get 413
export const CHAT_MAX_INPUT_CHARS = readPositiveIntEnv(import.meta.env.VITE_AI_MAX_INPUT_CHARS, 500)
export const CHAT_MAX_HISTORY_MESSAGES = readPositiveIntEnv(
  import.meta.env.VITE_AI_MAX_HISTORY_MESSAGES,
  6,
)

const STORAGE_KEY = 'nakama.chatbot.history'
const MAX_STORED_MESSAGES = 30

interface StoredHistory {
  scope: string
  messages: ChatMessage[]
}

let messageCounter = 0
function nextMessageId(): string {
  messageCounter += 1
  return `${Date.now().toString(36)}-${messageCounter}`
}

function isStoredHistory(value: unknown): value is StoredHistory {
  return (
    typeof value === 'object' &&
    value !== null &&
    'scope' in value &&
    typeof value.scope === 'string' &&
    'messages' in value &&
    Array.isArray(value.messages)
  )
}

function readStoredHistory(scope: string): ChatMessage[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return []
    }
    const parsed: unknown = JSON.parse(raw)
    return isStoredHistory(parsed) && parsed.scope === scope ? parsed.messages : []
  } catch {
    return []
  }
}

function writeStoredHistory(scope: string, messages: ChatMessage[]): void {
  try {
    if (messages.length === 0) {
      window.sessionStorage.removeItem(STORAGE_KEY)
      return
    }
    const payload: StoredHistory = { scope, messages: messages.slice(-MAX_STORED_MESSAGES) }
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // storage may be blocked or full; history then lives in memory only
  }
}

function clearStoredHistory(): void {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore blocked storage
  }
}

function truncateChars(value: string, max: number): string {
  const chars = Array.from(value)
  return chars.length > max ? chars.slice(0, max).join('') : value
}

// the gateway rejects any history entry above the input cap, so long answers are trimmed, not dropped
function toRequestMessages(messages: ChatMessage[]): ChatRequestMessage[] {
  const usable = messages
    .filter((message) => message.content.trim() !== '')
    .map((message) => ({
      role: message.role,
      content: truncateChars(message.content.trim(), CHAT_MAX_INPUT_CHARS),
    }))
  return usable.slice(-(CHAT_MAX_HISTORY_MESSAGES + 1))
}

function updateMessage(
  messages: ChatMessage[],
  id: string,
  update: (message: ChatMessage) => ChatMessage,
): ChatMessage[] {
  return messages.map((message) => (message.id === id ? update(message) : message))
}

export interface ChatConversation {
  messages: ChatMessage[]
  isStreaming: boolean
  cooldownSeconds: number | null
  send: (text: string) => void
  retry: () => void
  stop: () => void
  clear: () => void
}

/**
 * streaming chat state is local hook state, not tanstack query: it is a client-only, append-as-you-go
 * conversation (never refetched or cached server-side), so query caching semantics do not apply.
 * `scope` identifies the session (public, or user+company+role); null while auth is still resolving.
 */
export function useChatConversation(mode: ChatMode, scope: string | null): ChatConversation {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [isStreaming, setIsStreaming] = useState(false)
  const [cooldownSeconds, setCooldownSeconds] = useState<number | null>(null)
  const messagesRef = useRef<ChatMessage[]>([])
  const abortRef = useRef<AbortController | null>(null)
  const activeScopeRef = useRef<string | null>(null)
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    messagesRef.current = messages
  }, [messages])

  // clear on logout, role switch or company switch; restore only the same session after a reload
  useEffect(() => {
    if (scope === null || activeScopeRef.current === scope) {
      return
    }
    const previous = activeScopeRef.current
    activeScopeRef.current = scope
    abortRef.current?.abort()
    abortRef.current = null
    setIsStreaming(false)
    if (previous === null) {
      setMessages(readStoredHistory(scope))
      return
    }
    clearStoredHistory()
    setMessages([])
  }, [scope])

  useEffect(() => {
    if (scope !== null && activeScopeRef.current === scope && !isStreaming) {
      writeStoredHistory(scope, messages)
    }
  }, [isStreaming, messages, scope])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      if (cooldownTimerRef.current) {
        clearTimeout(cooldownTimerRef.current)
      }
    },
    [],
  )

  const startCooldown = useCallback((seconds: number) => {
    if (cooldownTimerRef.current) {
      clearTimeout(cooldownTimerRef.current)
    }
    setCooldownSeconds(seconds)
    cooldownTimerRef.current = setTimeout(() => {
      setCooldownSeconds(null)
      cooldownTimerRef.current = null
    }, seconds * 1000)
  }, [])

  const runStream = useCallback(
    async (history: ChatMessage[]) => {
      const assistantId = nextMessageId()
      const assistant: ChatMessage = {
        id: assistantId,
        role: 'assistant',
        content: '',
        status: 'streaming',
        sources: [],
        error: null,
      }
      setMessages([...history, assistant])
      setIsStreaming(true)

      const controller = new AbortController()
      abortRef.current = controller

      const fail = (error: ChatErrorState) => {
        setMessages((current) =>
          updateMessage(current, assistantId, (message) => ({ ...message, status: 'error', error })),
        )
      }

      const onEvent = (event: ChatStreamEvent) => {
        if (controller.signal.aborted) {
          return
        }
        switch (event.type) {
          case 'token':
            setMessages((current) =>
              updateMessage(current, assistantId, (message) => ({
                ...message,
                content: message.content + event.text,
              })),
            )
            break
          case 'sources':
            setMessages((current) =>
              updateMessage(current, assistantId, (message) => ({
                ...message,
                sources: event.sources,
              })),
            )
            break
          case 'done':
            setMessages((current) =>
              updateMessage(current, assistantId, (message) => ({ ...message, status: 'done' })),
            )
            break
          case 'error':
            fail({ code: event.code, retryAfterSeconds: null })
            break
        }
      }

      try {
        const result = await streamChat({
          mode,
          body: { messages: toRequestMessages(history), lang: getActiveLanguage() },
          signal: controller.signal,
          onEvent,
        })
        if (!result.completed && !controller.signal.aborted) {
          fail({ code: 'NETWORK', retryAfterSeconds: null })
        }
      } catch (err) {
        if (controller.signal.aborted) {
          setMessages((current) =>
            updateMessage(current, assistantId, (message) =>
              message.status === 'streaming' ? { ...message, status: 'stopped' } : message,
            ),
          )
        } else if (err instanceof ChatStreamError) {
          fail({ code: err.code, retryAfterSeconds: err.retryAfterSeconds })
          if (err.code === 'AI_RATE_LIMITED' && err.retryAfterSeconds) {
            startCooldown(err.retryAfterSeconds)
          }
        } else {
          fail({ code: 'GENERIC', retryAfterSeconds: null })
        }
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null
          setIsStreaming(false)
        }
      }
    },
    [mode, startCooldown],
  )

  const send = useCallback(
    (text: string) => {
      const content = truncateChars(text.trim(), CHAT_MAX_INPUT_CHARS)
      if (!content || abortRef.current || cooldownSeconds !== null) {
        return
      }
      const userMessage: ChatMessage = {
        id: nextMessageId(),
        role: 'user',
        content,
        status: 'done',
        sources: [],
        error: null,
      }
      void runStream([...messagesRef.current, userMessage])
    },
    [cooldownSeconds, runStream],
  )

  // re-asks the latest question, replacing a failed or stopped answer
  const retry = useCallback(() => {
    if (abortRef.current || cooldownSeconds !== null) {
      return
    }
    const current = messagesRef.current
    const last = current.at(-1)
    const history = last?.role === 'assistant' ? current.slice(0, -1) : current
    if (history.at(-1)?.role !== 'user') {
      return
    }
    void runStream(history)
  }, [cooldownSeconds, runStream])

  const stop = useCallback(() => {
    abortRef.current?.abort()
  }, [])

  const clear = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setIsStreaming(false)
    setMessages([])
    clearStoredHistory()
  }, [])

  return { messages, isStreaming, cooldownSeconds, send, retry, stop, clear }
}
