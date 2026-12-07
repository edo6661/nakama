import { Loader2 } from 'lucide-react'
import { Suspense, useEffect, useState, type ReactNode } from 'react'

import i18n, { i18nReady } from '@/i18n'

function I18nLoadingFallback() {
  // before the first namespace arrives there is nothing to translate with, so only aria-busy is announced
  const label = i18n.hasLoadedNamespace('common') ? i18n.t('common:actions.loading') : undefined
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="flex min-h-dvh items-center justify-center bg-background text-foreground"
    >
      <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-5 py-3.5 text-sm shadow-xs">
        <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
      </div>
    </div>
  )
}

export function I18nGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(() => i18n.isInitialized)

  useEffect(() => {
    if (ready) {
      return
    }
    let mounted = true
    void i18nReady.finally(() => {
      if (mounted) {
        setReady(true)
      }
    })
    return () => {
      mounted = false
    }
  }, [ready])

  if (!ready) {
    return <I18nLoadingFallback />
  }

  return <Suspense fallback={<I18nLoadingFallback />}>{children}</Suspense>
}
