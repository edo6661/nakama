import type {
  ChatErrorCode,
  ChatMode,
  ChatRequestBody,
  ChatSource,
  ChatStreamEvent,
} from '@/features/chatbot/types/chatbot.types'
import { API_BASE_URL, getAccessToken, refreshAccessToken } from '@/lib/api'
import { isRecord } from '@/lib/apiError'

const KNOWN_ERROR_CODES: readonly ChatErrorCode[] = [
  'AI_RATE_LIMITED',
  'AI_BUDGET_EXCEEDED',
  'AI_UNAVAILABLE',
  'AI_INPUT_TOO_LARGE',
  'AI_BAD_OUTPUT',
]

export class ChatStreamError extends Error {
  readonly code: ChatErrorCode
  readonly retryAfterSeconds: number | null

  constructor(code: ChatErrorCode, retryAfterSeconds: number | null = null) {
    super(code)
    this.name = 'ChatStreamError'
    this.code = code
    this.retryAfterSeconds = retryAfterSeconds
  }
}

export interface StreamChatOptions {
  mode: ChatMode
  body: ChatRequestBody
  signal: AbortSignal
  onEvent: (event: ChatStreamEvent) => void
}

export interface StreamChatResult {
  // false when the connection closed before a `done` or `error` event
  completed: boolean
}

function toChatErrorCode(value: unknown): ChatErrorCode | null {
  return typeof value === 'string' && (KNOWN_ERROR_CODES as readonly string[]).includes(value)
    ? (value as ChatErrorCode)
    : null
}

function parseRetryAfter(raw: string | null): number | null {
  if (!raw) {
    return null
  }
  const parsed = Number(raw.trim())
  return Number.isFinite(parsed) && parsed > 0 ? Math.ceil(parsed) : null
}

function parseSseBlock(block: string): { event: string; data: string } | null {
  let event = 'message'
  const dataLines: string[] = []
  for (const line of block.split('\n')) {
    if (!line || line.startsWith(':')) {
      continue
    }
    if (line.startsWith('event:')) {
      event = line.slice(6).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart())
    }
  }
  return dataLines.length > 0 ? { event, data: dataLines.join('\n') } : null
}

function parseSources(payload: unknown): ChatSource[] {
  if (!isRecord(payload) || !Array.isArray(payload.sources)) {
    return []
  }
  const sources: ChatSource[] = []
  for (const item of payload.sources) {
    if (isRecord(item) && typeof item.doc_id === 'string' && typeof item.source === 'string') {
      sources.push({
        doc_id: item.doc_id,
        source: item.source,
        heading: typeof item.heading === 'string' ? item.heading : null,
      })
    }
  }
  return sources
}

function toStreamEvent(event: string, data: string): ChatStreamEvent | null {
  let payload: unknown
  try {
    payload = JSON.parse(data)
  } catch {
    return null
  }
  switch (event) {
    case 'token':
      return isRecord(payload) && typeof payload.text === 'string'
        ? { type: 'token', text: payload.text }
        : null
    case 'sources':
      return { type: 'sources', sources: parseSources(payload) }
    case 'done':
      return { type: 'done' }
    case 'error':
      return {
        type: 'error',
        code: (isRecord(payload) && toChatErrorCode(payload.code)) || 'AI_UNAVAILABLE',
      }
    default:
      return null
  }
}

async function readErrorCode(response: Response): Promise<ChatErrorCode | null> {
  try {
    const payload: unknown = await response.json()
    if (isRecord(payload) && isRecord(payload.error)) {
      return toChatErrorCode(payload.error.code)
    }
  } catch {
    // non-json error bodies fall back to status-based mapping
  }
  return null
}

async function toResponseError(response: Response): Promise<ChatStreamError> {
  const code = await readErrorCode(response)
  const retryAfter = parseRetryAfter(response.headers.get('Retry-After'))
  if (code) {
    return new ChatStreamError(code, retryAfter)
  }
  switch (response.status) {
    case 401:
      return new ChatStreamError('UNAUTHORIZED')
    case 413:
      return new ChatStreamError('AI_INPUT_TOO_LARGE')
    case 429:
      return new ChatStreamError('AI_RATE_LIMITED', retryAfter)
    case 404:
    case 502:
    case 503:
    case 504:
      return new ChatStreamError('AI_UNAVAILABLE')
    default:
      return new ChatStreamError('GENERIC')
  }
}

function postChat(mode: ChatMode, body: ChatRequestBody, signal: AbortSignal, token: string | null) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  }
  // bearer stays in the header; eventsource cannot send headers and the token must never hit the url
  if (mode === 'auth' && token) {
    headers.Authorization = `Bearer ${token}`
  }
  return fetch(`${API_BASE_URL}${mode === 'auth' ? '/chat' : '/public/chat'}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  })
}

// sse over fetch: the chat endpoints are POST + bearer, which EventSource cannot do
export async function streamChat({
  mode,
  body,
  signal,
  onEvent,
}: StreamChatOptions): Promise<StreamChatResult> {
  let response: Response
  try {
    response = await postChat(mode, body, signal, getAccessToken())
    if (response.status === 401 && mode === 'auth') {
      const refreshed = await refreshAccessToken()
      if (!refreshed) {
        throw new ChatStreamError('UNAUTHORIZED')
      }
      response = await postChat(mode, body, signal, refreshed)
    }
  } catch (err) {
    if (err instanceof ChatStreamError || signal.aborted) {
      throw err
    }
    throw new ChatStreamError('NETWORK')
  }

  if (!response.ok) {
    throw await toResponseError(response)
  }
  if (!response.body) {
    throw new ChatStreamError('NETWORK')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) {
        break
      }
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      let separator = buffer.indexOf('\n\n')
      while (separator !== -1) {
        const block = parseSseBlock(buffer.slice(0, separator))
        buffer = buffer.slice(separator + 2)
        const event = block ? toStreamEvent(block.event, block.data) : null
        if (event) {
          onEvent(event)
          if (event.type === 'done' || event.type === 'error') {
            await reader.cancel().catch(() => undefined)
            return { completed: true }
          }
        }
        separator = buffer.indexOf('\n\n')
      }
    }
  } catch (err) {
    if (signal.aborted) {
      throw err
    }
    throw new ChatStreamError('NETWORK')
  }
  return { completed: false }
}
