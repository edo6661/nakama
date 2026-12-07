import type { AppLanguage } from '@/i18n'

export type ChatMode = 'public' | 'auth'

export type ChatRole = 'user' | 'assistant'

export type ChatMessageStatus = 'streaming' | 'done' | 'stopped' | 'error'

export type ChatErrorCode =
  | 'AI_RATE_LIMITED'
  | 'AI_BUDGET_EXCEEDED'
  | 'AI_UNAVAILABLE'
  | 'AI_INPUT_TOO_LARGE'
  | 'AI_BAD_OUTPUT'
  | 'UNAUTHORIZED'
  | 'NETWORK'
  | 'GENERIC'

export interface ChatSource {
  doc_id: string
  source: string
  heading?: string | null
}

export interface ChatErrorState {
  code: ChatErrorCode
  retryAfterSeconds: number | null
}

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  status: ChatMessageStatus
  sources: ChatSource[]
  error: ChatErrorState | null
}

export interface ChatRequestMessage {
  role: ChatRole
  content: string
}

export interface ChatRequestBody {
  messages: ChatRequestMessage[]
  lang: AppLanguage
}

export type ChatStreamEvent =
  | { type: 'token'; text: string }
  | { type: 'sources'; sources: ChatSource[] }
  | { type: 'done' }
  | { type: 'error'; code: ChatErrorCode }
