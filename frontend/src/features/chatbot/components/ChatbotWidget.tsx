import { Loader2, MessageCircle, X } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAIStatusQuery } from '@/features/ai/hooks/useAIStatus'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { setChatbotLayout } from '@/features/chatbot/hooks/useChatbotLayout'
import { useChatConversation } from '@/features/chatbot/hooks/useChatConversation'
import type { ChatMode } from '@/features/chatbot/types/chatbot.types'

// panel + markdown renderer load on first intent so the launcher adds almost nothing to the main bundle
const loadChatPanel = () => import('@/features/chatbot/components/ChatPanel')
const ChatPanel = lazy(loadChatPanel)

function PanelFallback() {
  const { t } = useTranslation('chatbot')
  return (
    <div
      role="status"
      className="fixed inset-0 z-50 flex items-center justify-center bg-card md:inset-auto md:right-6 md:bottom-21 md:h-40 md:w-95 md:rounded-xl md:border md:border-border md:shadow-lg"
    >
      <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
      <span className="sr-only">{t('panel.loading')}</span>
    </div>
  )
}

// mounted once at the root for shell pages and public routes including /login
export function ChatbotWidget() {
  const { t } = useTranslation('chatbot')
  const { pathname } = useLocation()
  const { user, isLoading } = useAuth()
  const mode: ChatMode = user ? 'auth' : 'public'
  // a new scope (logout, user, company or role switch) wipes the conversation
  const scope = isLoading
    ? null
    : user
      ? `auth:${user.id}:${user.active_company_id ?? 'none'}:${user.active_role}`
      : 'public'

  const statusQuery = useAIStatusQuery(!isLoading)
  const status = statusQuery.data
  const enabled =
    scope !== null &&
    Boolean(
      status?.enabled &&
        (mode === 'auth' ? status.features.chatbot_auth : status.features.chatbot_public),
    )

  const conversation = useChatConversation(mode, scope)
  const [open, setOpen] = useState(false)
  // landing first viewport stays demo/contact-led; show public chat after scroll
  const [landingScrolled, setLandingScrolled] = useState(pathname !== '/')
  const panelOpen = open && enabled
  const launcherRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const launcherAllowed = pathname !== '/' || landingScrolled

  useEffect(() => {
    setLandingScrolled(pathname !== '/')
    // avoid reopening a panel that was open on another route once landing hides the launcher
    if (pathname === '/') setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (pathname !== '/') return
    const onScroll = () => {
      if (window.scrollY > window.innerHeight * 0.55) {
        setLandingScrolled(true)
      }
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [pathname])

  useEffect(() => {
    setChatbotLayout({ launcherVisible: enabled && launcherAllowed, panelOpen: panelOpen && launcherAllowed })
  }, [enabled, launcherAllowed, panelOpen])

  useEffect(() => () => setChatbotLayout({ launcherVisible: false, panelOpen: false }), [])

  const closePanel = useCallback(() => {
    setOpen(false)
    launcherRef.current?.focus()
  }, [])

  const prefetchPanel = useCallback(() => {
    void loadChatPanel()
  }, [])

  if (!enabled || !launcherAllowed) {
    return null
  }

  const launcherLabel = panelOpen ? t('launcher.close') : t('launcher.open')

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            ref={launcherRef}
            size="icon"
            aria-label={launcherLabel}
            aria-haspopup="dialog"
            aria-expanded={panelOpen}
            aria-controls={panelOpen ? panelId : undefined}
            onClick={() => (panelOpen ? closePanel() : setOpen(true))}
            onPointerEnter={prefetchPanel}
            onFocus={prefetchPanel}
            className="fixed right-4 bottom-4 z-40 size-12 rounded-full shadow-lg transition-transform hover:scale-105 active:scale-95 motion-reduce:transition-none motion-reduce:hover:scale-100 min-[600px]:right-6 min-[600px]:bottom-6 [&_svg]:size-5"
          >
            {panelOpen ? <X aria-hidden="true" /> : <MessageCircle aria-hidden="true" />}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="left">{launcherLabel}</TooltipContent>
      </Tooltip>

      {panelOpen ? (
        <Suspense fallback={<PanelFallback />}>
          <ChatPanel
            id={panelId}
            mode={mode}
            role={user?.active_role ?? null}
            conversation={conversation}
            onClose={closePanel}
          />
        </Suspense>
      ) : null}
    </>
  )
}
