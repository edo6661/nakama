import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  Loader2,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { InlineAlert } from '@/components/ui/inline-alert'
import {
  DEMO_ACCOUNT_PASSWORD,
  DEMO_ACCOUNTS,
  type DemoAccount,
} from '@/features/auth/constants/demoAccounts'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { AuthUser } from '@/features/auth/types/auth.types'
import { ApiRequestError, getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'

const PERSONA_ICONS: Record<DemoAccount['id'], typeof ShieldCheck> = {
  'super-admin': ShieldCheck,
  admin: Building2,
  hc: BriefcaseBusiness,
  manager: UserCheck,
  employee: User,
}

export interface DemoQuickSwitcherProps {
  onStart?: () => void
  onSuccess?: (user: AuthUser) => void
  onError?: () => void
}

export function DemoQuickSwitcher({ onStart, onSuccess, onError }: DemoQuickSwitcherProps) {
  const { t } = useTranslation('auth')
  const { login, isLoggingIn } = useAuth()
  const [activePersonaId, setActivePersonaId] = useState<DemoAccount['id'] | null>(null)
  const [quickError, setQuickError] = useState<string | null>(null)

  const handleQuickLogin = async (account: DemoAccount) => {
    onStart?.()
    setQuickError(null)
    setActivePersonaId(account.id)
    try {
      const response = await login({
        email: account.email,
        password: account.password,
      })
      notify.success('auth:demo.signedIn', {
        values: { persona: t(account.labelKey) },
        description: `auth:${account.scopeKey}`,
      })
      onSuccess?.(response.user)
    } catch (err) {
      onError?.()
      if (err instanceof ApiRequestError) {
        if (err.status === null) {
          setQuickError(t('demo.unreachableHint'))
          notify.error('auth:demo.unreachable', {
            description: 'auth:demo.unreachableHint',
          })
        } else if (err.status === 401 || err.status === 404) {
          setQuickError(t('demo.notSeededHint', { email: account.email }))
          notify.error('auth:demo.notSeeded', {
            description: 'auth:demo.notSeededHint',
            descriptionValues: { email: account.email },
          })
        } else {
          setQuickError(getApiErrorMessage(err, t('demo.failed')))
          notify.error('auth:demo.failed', { error: err })
        }
      } else {
        setQuickError(t('demo.failed'))
        notify.error('auth:demo.failed', { description: 'errors:generic' })
      }
    } finally {
      setActivePersonaId(null)
    }
  }

  return (
    <Card className="border-border bg-card">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <CardTitle className="text-xl">{t('demo.title')}</CardTitle>
          <span className="text-xs font-medium text-muted-foreground">{t('demo.hint')}</span>
        </div>
        <CardDescription className="text-pretty">{t('demo.description')}</CardDescription>
      </CardHeader>

      <CardContent className="p-0">
        {quickError ? (
          <div className="border-t border-border px-6 py-3">
            <InlineAlert>{quickError}</InlineAlert>
          </div>
        ) : null}
        <div className="divide-y divide-border border-t border-border">
          {DEMO_ACCOUNTS.map((account) => {
            const Icon = PERSONA_ICONS[account.id]
            const isThisLoading = isLoggingIn && activePersonaId === account.id
            const personaLabel = t(account.labelKey)

            return (
              <button
                key={account.id}
                type="button"
                disabled={isLoggingIn}
                aria-label={personaLabel}
                aria-busy={isThisLoading}
                onClick={() => {
                  void handleQuickLogin(account)
                }}
                className={cn(
                  'group flex w-full cursor-pointer items-center justify-between gap-3 bg-card px-6 py-3.5 text-left transition-colors',
                  'hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  'disabled:cursor-not-allowed disabled:opacity-60',
                )}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-foreground transition-colors group-hover:border-primary/30 group-hover:bg-primary/10 group-hover:text-primary">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{personaLabel}</span>
                      {account.chipKey ? (
                        <Badge variant="outline" className="px-2 py-0">
                          {t(account.chipKey)}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-pretty text-xs text-muted-foreground">
                      {t(account.scopeKey)}
                    </p>
                    {account.hintKey ? (
                      <p className="mt-0.5 text-xs text-muted-foreground">{t(account.hintKey)}</p>
                    ) : null}
                    <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                      {account.email}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary">
                  {isThisLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </CardContent>

      <CardFooter className="border-t border-border pt-4">
        <p className="text-xs text-muted-foreground">
          {t('demo.passwordHint')}{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">
            {DEMO_ACCOUNT_PASSWORD}
          </code>
        </p>
      </CardFooter>
    </Card>
  )
}
