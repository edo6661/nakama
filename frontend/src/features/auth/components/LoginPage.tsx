import { useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'

import { BrandMark } from '@/components/layout/BrandMark'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { DemoQuickSwitcher } from '@/features/auth/components/DemoQuickSwitcher'
import { LoginForm } from '@/features/auth/components/LoginForm'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { AuthUser } from '@/features/auth/types/auth.types'
import { getPostLoginRedirect } from '@/features/auth/utils/getPostLoginRedirect'

interface RedirectLocationState {
  from?: {
    pathname?: string
    search?: string
  }
}

function buildFromPath(from?: RedirectLocationState['from']): string | undefined {
  if (!from?.pathname || from.pathname === '/login') {
    return undefined
  }
  return `${from.pathname}${from.search ?? ''}`
}

export function LoginPage() {
  const { t } = useTranslation('auth')
  const { user, isAuthenticated, isLoading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // demo quick-login ignores stored `from` so persona switches never inherit another role's deep link
  const [forceRootRedirect, setForceRootRedirect] = useState(false)

  const fromPath = buildFromPath((location.state as RedirectLocationState | null)?.from)

  if (isAuthenticated && !isLoading && user) {
    const redirectTo = getPostLoginRedirect(
      user,
      forceRootRedirect ? undefined : fromPath,
    )
    return <Navigate to={redirectTo} replace />
  }

  const handleLoginSuccess = (loggedInUser: AuthUser) => {
    navigate(getPostLoginRedirect(loggedInUser, fromPath), { replace: true })
  }

  const handleDemoLoginStart = () => {
    setForceRootRedirect(true)
  }

  const handleDemoLoginError = () => {
    // allow a later form login to still honor a role-safe `from` restore
    setForceRootRedirect(false)
  }

  const handleDemoLoginSuccess = (loggedInUser: AuthUser) => {
    navigate(getPostLoginRedirect(loggedInUser, undefined), { replace: true })
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 flex-col">
            <BrandMark />
            <span className="hidden truncate text-xs text-muted-foreground sm:block">
              {t('login.tagline')}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle compactMobile />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-col justify-center px-4 py-8 sm:px-6 lg:py-12">
        <div className="grid items-start gap-6 lg:grid-cols-12">
          <div className="flex flex-col gap-5 lg:col-span-5">
            <Card>
              <CardHeader>
                <CardTitle as="h1" className="text-xl font-bold tracking-tight">
                  {t('login.title')}
                </CardTitle>
                <CardDescription className="text-pretty">{t('login.description')}</CardDescription>
              </CardHeader>
              <CardContent>
                <LoginForm onSuccess={handleLoginSuccess} />

                <Separator className="my-5" />

                {/* portfolio demo: public careers needs no auth; NAKAMA is the seeded company code */}
                <p className="text-center text-xs text-muted-foreground">
                  <Trans
                    t={t}
                    i18nKey="login.careersPrompt"
                    components={{
                      careersLink: (
                        <Link
                          to="/careers/NAKAMA"
                          className="inline-flex items-center py-1 font-medium text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11"
                        />
                      ),
                    }}
                  />
                  <span className="mt-1 block">{t('login.careersEmployees')}</span>
                  <span className="mt-1 block text-[11px] text-muted-foreground/80">
                    {t('login.careersTenantHint')}
                  </span>
                </p>
              </CardContent>
            </Card>
          </div>

          {/* below lg the personas lead; on desktop DOM order keeps form left, personas right */}
          <div className="order-first lg:order-none lg:col-span-7">
            <DemoQuickSwitcher
              onStart={handleDemoLoginStart}
              onSuccess={handleDemoLoginSuccess}
              onError={handleDemoLoginError}
            />
          </div>
        </div>
      </main>
    </div>
  )
}
