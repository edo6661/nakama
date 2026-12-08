import type { TFunction } from 'i18next'
import { FileText, RotateCcw, SendHorizontal, Sparkles, Square, Trash2, X } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { InlineAlert } from '@/components/ui/inline-alert'
import type { UserRole } from '@/features/auth/types/auth.types'
import { ChatMarkdown } from '@/features/chatbot/components/ChatMarkdown'
import {
  CHAT_MAX_INPUT_CHARS,
  type ChatConversation,
} from '@/features/chatbot/hooks/useChatConversation'
import type {
  ChatErrorState,
  ChatMessage,
  ChatMode,
  ChatSource,
} from '@/features/chatbot/types/chatbot.types'
import { cn } from '@/lib/utils'

const SUGGESTION_KEYS = {
  public: [
    'suggestions.public.whatIs',
    'suggestions.public.author',
    'suggestions.public.features',
    'suggestions.public.demo',
  ],
  auth: [
    'suggestions.auth.leaveBalance',
    'suggestions.auth.clockIn',
    'suggestions.auth.alpha',
    'suggestions.auth.approver',
  ],
} as const satisfies Record<ChatMode, readonly string[]>

const ROLE_LABEL_KEYS = {
  SUPER_ADMIN: 'roles.superAdmin',
  ADMIN: 'roles.admin',
  HC: 'roles.hc',
  KARYAWAN: 'roles.employee',
} as const satisfies Record<UserRole, string>

// stick to the bottom only when the reader has not scrolled up to re-read
const STICKY_SCROLL_THRESHOLD_PX = 48

// unavailable and budget errors share one generic text so visitors never see provider or billing details
function describeError(t: TFunction<'chatbot'>, error: ChatErrorState): string {
  switch (error.code) {
    case 'AI_RATE_LIMITED':
      return error.retryAfterSeconds
        ? t('errors.rateLimited', { seconds: error.retryAfterSeconds })
        : t('errors.rateLimitedGeneric')
    case 'AI_BUDGET_EXCEEDED':
    case 'AI_UNAVAILABLE':
      return t('errors.unavailable')
    case 'AI_INPUT_TOO_LARGE':
      return t('errors.inputTooLarge')
    case 'AI_BAD_OUTPUT':
      return t('errors.badOutput')
    case 'NETWORK':
      return t('errors.network')
    case 'UNAUTHORIZED':
      return t('errors.unauthorized')
    case 'GENERIC':
      return t('errors.generic')
  }
}

function uniqueSources(sources: ChatSource[]): ChatSource[] {
  const seen = new Set<string>()
  return sources.filter((source) => {
    const key = `${source.doc_id}:${source.heading ?? ''}`
    if (seen.has(key)) {
      return false
    }
    seen.add(key)
    return true
  })
}

function countChars(value: string): number {
  return Array.from(value).length
}

function TypingDots({ label }: { label: string }) {
  return (
    <span className="flex items-center gap-1 py-1" role="status">
      <span className="sr-only">{label}</span>
      <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground/70 motion-reduce:animate-none [animation-delay:-0.3s]" />
      <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground/70 motion-reduce:animate-none [animation-delay:-0.15s]" />
      <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground/70 motion-reduce:animate-none" />
    </span>
  )
}

interface MessageItemProps {
  message: ChatMessage
  isLast: boolean
  canRetry: boolean
  onRetry: () => void
}

function MessageItem({ message, isLast, canRetry, onRetry }: MessageItemProps) {
  const { t } = useTranslation('chatbot')

  if (message.role === 'user') {
    return (
      <li className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-sm text-primary-foreground">
          <span className="sr-only">{t('message.you')}: </span>
          <p className="wrap-break-word whitespace-pre-wrap">{message.content}</p>
        </div>
      </li>
    )
  }

  const sources = uniqueSources(message.sources)
  const showRetry = isLast && (message.status === 'error' || message.status === 'stopped')
  const isStreaming = message.status === 'streaming'
  // a failure or stop before the first token shows only the notice, never an empty bubble
  const showBubble = message.content !== '' || isStreaming

  return (
    <li className="flex flex-col items-start gap-1.5">
      {showBubble ? (
        <div className="max-w-[90%] rounded-2xl rounded-bl-sm bg-muted px-3 py-2 text-sm text-foreground">
          <span className="sr-only">{t('message.assistant')}: </span>
          {message.content ? (
            <div className="wrap-break-word">
              <ChatMarkdown content={message.content} />
            </div>
          ) : null}
          {isStreaming ? <TypingDots label={t('message.thinking')} /> : null}
        </div>
      ) : null}

      {sources.length > 0 ? (
        <div className="flex max-w-[90%] flex-wrap items-center gap-1">
          <span className="text-[11px] text-muted-foreground">{t('message.sources')}:</span>
          {sources.map((source) => (
            <span
              key={`${source.doc_id}:${source.heading ?? ''}`}
              title={source.source}
              className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground"
            >
              <FileText className="size-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{source.heading || source.source}</span>
            </span>
          ))}
        </div>
      ) : null}

      {message.status === 'error' && message.error ? (
        <InlineAlert className="max-w-[90%]">{describeError(t, message.error)}</InlineAlert>
      ) : null}
      {message.status === 'stopped' ? (
        <p className="text-[11px] text-muted-foreground">{t('message.stopped')}</p>
      ) : null}
      {showRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry} disabled={!canRetry}>
          <RotateCcw aria-hidden="true" />
          {t('message.retry')}
        </Button>
      ) : null}
    </li>
  )
}

export interface ChatPanelProps {
  id: string
  mode: ChatMode
  role: UserRole | null
  conversation: ChatConversation
  onClose: () => void
}

export default function ChatPanel({ id, mode, role, conversation, onClose }: ChatPanelProps) {
  const { t } = useTranslation('chatbot')
  const { t: tCommon } = useTranslation('common')
  const titleId = useId()
  const inputId = useId()
  const hintId = useId()
  const counterId = useId()
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const stickToBottomRef = useRef(true)

  const { messages, isStreaming, cooldownSeconds, send, retry, stop, clear } = conversation
  const charCount = countChars(draft)
  const canSend = draft.trim() !== '' && !isStreaming && cooldownSeconds === null
  const modeLabel =
    mode === 'auth' && role
      ? t('mode.auth', { role: tCommon(ROLE_LABEL_KEYS[role]) })
      : t('mode.public')

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages])

  const submit = () => {
    if (!canSend) {
      return
    }
    stickToBottomRef.current = true
    send(draft)
    setDraft('')
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    submit()
  }

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  const handleSuggestion = (text: string) => {
    stickToBottomRef.current = true
    send(text)
    inputRef.current?.focus()
  }

  const handleClear = () => {
    clear()
    setDraft('')
    inputRef.current?.focus()
  }

  return (
    // non-modal on purpose: showModal() would put the panel in the top layer and hide toasts
    <div
      id={id}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
      className="fixed inset-0 z-50 flex flex-col bg-card text-card-foreground animate-in fade-in-0 slide-in-from-bottom-2 motion-reduce:animate-none md:inset-auto md:right-6 md:bottom-21 md:h-[min(560px,calc(100dvh-7.5rem))] md:w-95 md:overflow-hidden md:rounded-xl md:border md:border-border md:shadow-lg"
    >
      <header className="flex items-center gap-2.5 border-b border-border px-4 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Sparkles className="size-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="truncate text-sm font-semibold leading-tight">
            {t('panel.title')}
          </h2>
          <Badge variant="secondary" className="mt-0.5 max-w-full truncate px-1.5 py-0 text-[10px]">
            {modeLabel}
          </Badge>
        </div>
        <IconButton
          label={t('panel.clear')}
          icon={<Trash2 aria-hidden="true" />}
          onClick={handleClear}
          disabled={messages.length === 0}
        />
        <IconButton label={t('panel.close')} icon={<X aria-hidden="true" />} onClick={onClose} />
      </header>

      <div
        ref={scrollRef}
        onScroll={(event) => {
          const el = event.currentTarget
          stickToBottomRef.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < STICKY_SCROLL_THRESHOLD_PX
        }}
        className="flex-1 overflow-y-auto overscroll-contain px-4 py-4"
      >
        {messages.length === 0 ? (
          <div className="space-y-4">
            <div className="space-y-1">
              <p className="text-sm font-semibold">{t('welcome.title')}</p>
              <p className="text-sm text-muted-foreground">
                {mode === 'auth' ? t('welcome.auth') : t('welcome.public')}
              </p>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {t('welcome.suggestionsLabel')}
              </p>
              <ul className="flex flex-col gap-2">
                {SUGGESTION_KEYS[mode].map((key) => (
                  <li key={key}>
                    <button
                      type="button"
                      onClick={() => handleSuggestion(t(key))}
                      disabled={isStreaming || cooldownSeconds !== null}
                      className="w-full cursor-pointer rounded-lg border border-border bg-background px-3 py-2 text-left text-sm transition-colors hover:border-primary/40 hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
                    >
                      {t(key)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : null}

        {/* aria-busy defers announcements until the streamed answer is complete */}
        <ol
          role="log"
          aria-live="polite"
          aria-busy={isStreaming}
          aria-labelledby={titleId}
          className="space-y-4"
        >
          {messages.map((message, index) => (
            <MessageItem
              key={message.id}
              message={message}
              isLast={index === messages.length - 1}
              canRetry={!isStreaming && cooldownSeconds === null}
              onRetry={retry}
            />
          ))}
        </ol>
      </div>

      <form onSubmit={handleSubmit} className="border-t border-border px-3 pt-3 pb-2.5">
        <label htmlFor={inputId} className="sr-only">
          {t('input.label')}
        </label>
        <div className="flex items-end gap-2">
          <textarea
            id={inputId}
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleInputKeyDown}
            maxLength={CHAT_MAX_INPUT_CHARS}
            rows={1}
            placeholder={t('input.placeholder')}
            aria-describedby={`${hintId} ${counterId}`}
            className="field-sizing-content max-h-32 min-h-9 flex-1 resize-none rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm shadow-xs placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          />
          {isStreaming ? (
            <Button variant="outline" size="icon" onClick={stop} aria-label={t('input.stop')}>
              <Square className="fill-current" aria-hidden="true" />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={!canSend} aria-label={t('input.send')}>
              <SendHorizontal aria-hidden="true" />
            </Button>
          )}
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span id={hintId} className="max-md:sr-only">
            {t('input.hint')}
          </span>
          <span
            aria-hidden="true"
            className={cn('ml-auto tabular-nums', charCount >= CHAT_MAX_INPUT_CHARS && 'text-destructive-text')}
          >
            {t('input.counter', { used: charCount, max: CHAT_MAX_INPUT_CHARS })}
          </span>
          <span id={counterId} className="sr-only">
            {t('input.counterLabel', { used: charCount, max: CHAT_MAX_INPUT_CHARS })}
          </span>
        </div>
        <p className="mt-2 text-[11px] leading-snug text-muted-foreground">
          {t('disclaimer.general')}
          {mode === 'public' ? ` ${t('disclaimer.public')}` : null}
        </p>
      </form>
    </div>
  )
}
