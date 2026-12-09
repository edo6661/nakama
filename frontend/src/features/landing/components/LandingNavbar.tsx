import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { cn } from '@/lib/utils'

const NAV_LINK_CLASS =
  'rounded-sm px-1 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function LandingNavbar() {
  const { t } = useTranslation('landing')
  const { isAuthenticated } = useAuth()

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to="/"
          className="rounded-sm text-base font-semibold tracking-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('nav.brand')}
        </Link>

        <nav aria-label={t('nav.brand')} className="hidden items-center gap-6 md:flex">
          <a href="#features" className={NAV_LINK_CLASS}>
            {t('nav.features')}
          </a>
          <a href="#roles" className={NAV_LINK_CLASS}>
            {t('nav.roles')}
          </a>
          <a href="#architecture" className={NAV_LINK_CLASS}>
            {t('nav.architecture')}
          </a>
          <Link to="/careers/NAKAMA" className={NAV_LINK_CLASS}>
            {t('nav.careers')}
          </Link>
        </nav>

        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          {isAuthenticated ? (
            <Link to="/dashboard" className={cn(buttonVariants({ variant: 'default', size: 'sm' }))}>
              {t('nav.goToDashboard')}
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'hidden sm:inline-flex')}
              >
                {t('nav.signIn')}
              </Link>
              <Link to="/login" className={cn(buttonVariants({ variant: 'default', size: 'sm' }))}>
                {t('nav.tryDemo')}
              </Link>
            </>
          )}
        </div>
      </div>
      <nav
        aria-label={t('nav.brand')}
        className="flex items-center gap-6 overflow-x-auto border-t border-border px-4 py-2 md:hidden"
      >
        <a href="#features" className={NAV_LINK_CLASS}>
          {t('nav.features')}
        </a>
        <a href="#roles" className={NAV_LINK_CLASS}>
          {t('nav.roles')}
        </a>
        <a href="#architecture" className={NAV_LINK_CLASS}>
          {t('nav.architecture')}
        </a>
        <Link to="/careers/NAKAMA" className={NAV_LINK_CLASS}>
          {t('nav.careers')}
        </Link>
      </nav>
    </header>
  )
}
