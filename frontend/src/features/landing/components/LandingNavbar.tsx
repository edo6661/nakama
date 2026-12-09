import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { BrandMark } from '@/components/layout/BrandMark'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { cn } from '@/lib/utils'

const NAV_LINK_CLASS =
  'inline-flex items-center whitespace-nowrap rounded-sm px-1 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card pointer-coarse:min-h-11'

export function LandingNavbar() {
  const { t } = useTranslation('landing')
  const { isAuthenticated } = useAuth()

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <Link
          to="/"
          aria-label={t('nav.brand')}
          className="min-w-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
        >
          <BrandMark />
        </Link>

        <nav aria-label={t('nav.primaryLabel')} className="hidden items-center gap-6 md:flex">
          <a href="#features" className={NAV_LINK_CLASS}>
            {t('nav.features')}
          </a>
          <a href="#roles" className={NAV_LINK_CLASS}>
            {t('nav.roles')}
          </a>
          <a href="#architecture" className={NAV_LINK_CLASS}>
            {t('nav.architecture')}
          </a>
          <a href="#faq" className={NAV_LINK_CLASS}>
            {t('nav.faq')}
          </a>
          <a href="#contact" className={NAV_LINK_CLASS}>
            {t('nav.contact')}
          </a>
          <Link to="/careers/NAKAMA" className={NAV_LINK_CLASS}>
            {t('nav.careers')}
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <LanguageSwitcher />
          <ThemeToggle compactMobile />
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
        aria-label={t('nav.mobileLabel')}
        className="flex items-center gap-5 overflow-x-auto border-t border-border px-3 py-1.5 md:hidden"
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
        <a href="#faq" className={NAV_LINK_CLASS}>
          {t('nav.faq')}
        </a>
        <a href="#contact" className={NAV_LINK_CLASS}>
          {t('nav.contact')}
        </a>
        <Link to="/careers/NAKAMA" className={NAV_LINK_CLASS}>
          {t('nav.careers')}
        </Link>
      </nav>
    </header>
  )
}
