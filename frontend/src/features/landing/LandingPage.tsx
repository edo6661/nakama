import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { cn } from '@/lib/utils'

/**
 * public landing page skeleton; full section layout and visual polish are added in scope 2.
 */
export function LandingPage() {
  const { t } = useTranslation('landing')
  const { isAuthenticated } = useAuth()

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <span className="text-base font-semibold tracking-tight">{t('nav.brand')}</span>
          <div className="flex items-center gap-2">
            {isAuthenticated ? (
              <Link to="/dashboard" className={cn(buttonVariants({ variant: 'default', size: 'sm' }))}>
                {t('nav.goToDashboard')}
              </Link>
            ) : (
              <>
                <Link to="/login" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
                  {t('nav.signIn')}
                </Link>
                <Link to="/login" className={cn(buttonVariants({ variant: 'default', size: 'sm' }))}>
                  {t('nav.tryDemo')}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <Badge variant="outline" className="mb-4">
          {t('hero.badge')}
        </Badge>
        <h1 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl">
          {t('hero.headline')}
        </h1>
        <p className="mt-4 max-w-2xl text-base text-muted-foreground sm:text-lg">
          {t('hero.subheadline')}
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          {isAuthenticated ? (
            <Link to="/dashboard" className={cn(buttonVariants({ variant: 'default' }))}>
              {t('hero.dashboardCta')}
            </Link>
          ) : (
            <Link to="/login" className={cn(buttonVariants({ variant: 'default' }))}>
              {t('hero.primaryCta')}
            </Link>
          )}
          <Link to="/careers/NAKAMA" className={cn(buttonVariants({ variant: 'outline' }))}>
            {t('hero.secondaryCta')}
          </Link>
        </div>
      </main>
    </div>
  )
}
