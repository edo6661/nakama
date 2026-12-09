import { Menu, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { BrandMark } from '@/components/layout/BrandMark'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Button, buttonVariants } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { cn } from '@/lib/utils'

const NAV_LINK_CLASS =
  'inline-flex items-center whitespace-nowrap rounded-sm px-1 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card pointer-coarse:min-h-11'

const DRAWER_LINK_CLASS =
  'flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function LandingNavbar() {
  const { t } = useTranslation('landing')
  const { isAuthenticated } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const drawerId = useId()
  const drawerRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideDrawerRef = useRef(false)

  useEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) return
    if (mobileMenuOpen && !dialog.open) {
      dialog.showModal()
    } else if (!mobileMenuOpen && dialog.open) {
      dialog.close()
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) return
    const handleClose = () => setMobileMenuOpen(false)
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [])

  const closeDrawer = () => setMobileMenuOpen(false)

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-card">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t('nav.openMenu')}
            aria-expanded={mobileMenuOpen}
            aria-controls={drawerId}
            onClick={() => setMobileMenuOpen(true)}
            className="shrink-0 lg:hidden"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </Button>

          <Link
            to="/"
            aria-label={t('nav.brand')}
            className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            <BrandMark />
          </Link>
        </div>

        <nav aria-label={t('nav.primaryLabel')} className="hidden items-center gap-4 lg:flex xl:gap-6">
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
          <div className="hidden items-center gap-1.5 sm:flex sm:gap-2">
            <LanguageSwitcher />
            <ThemeToggle compactMobile />
          </div>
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

      {/* mobile and tablet navigation drawer using native modal dialog */}
      <dialog
        id={drawerId}
        ref={drawerRef}
        aria-label={t('nav.mobileLabel')}
        onPointerDown={(event) => {
          const el = drawerRef.current
          if (!el) return
          const rect = el.getBoundingClientRect()
          pressedOutsideDrawerRef.current =
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
        }}
        onPointerUp={(event) => {
          const el = drawerRef.current
          if (!el) return
          const rect = el.getBoundingClientRect()
          const outside =
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          if (pressedOutsideDrawerRef.current && outside) {
            closeDrawer()
          }
          pressedOutsideDrawerRef.current = false
        }}
        className="m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-r border-border bg-card p-0 text-foreground backdrop:bg-scrim open:animate-in open:fade-in-0 open:slide-in-from-left-4 duration-150 ease-out"
      >
        <div className="flex h-full flex-col">
          <div className="flex h-16 items-center justify-between gap-2 px-4">
            <Link
              to="/"
              onClick={closeDrawer}
              aria-label={t('nav.brand')}
              className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <BrandMark />
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={t('nav.closeMenu')}
              onClick={closeDrawer}
              className="shrink-0 pointer-coarse:h-11 pointer-coarse:w-11"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          <Separator />

          <nav aria-label={t('nav.mobileLabel')} className="flex-1 overflow-y-auto px-3 py-4">
            <ul className="flex flex-col gap-1">
              <li>
                <a href="#features" onClick={closeDrawer} className={DRAWER_LINK_CLASS}>
                  {t('nav.features')}
                </a>
              </li>
              <li>
                <a href="#roles" onClick={closeDrawer} className={DRAWER_LINK_CLASS}>
                  {t('nav.roles')}
                </a>
              </li>
              <li>
                <a href="#architecture" onClick={closeDrawer} className={DRAWER_LINK_CLASS}>
                  {t('nav.architecture')}
                </a>
              </li>
              <li>
                <a href="#faq" onClick={closeDrawer} className={DRAWER_LINK_CLASS}>
                  {t('nav.faq')}
                </a>
              </li>
              <li>
                <a href="#contact" onClick={closeDrawer} className={DRAWER_LINK_CLASS}>
                  {t('nav.contact')}
                </a>
              </li>
              <li>
                <Link to="/careers/NAKAMA" onClick={closeDrawer} className={DRAWER_LINK_CLASS}>
                  {t('nav.careers')}
                </Link>
              </li>
            </ul>
          </nav>

          <Separator />

          <div className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between gap-2 sm:hidden">
              <LanguageSwitcher />
              <ThemeToggle />
            </div>
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                onClick={closeDrawer}
                className={cn(buttonVariants({ variant: 'default', size: 'sm' }), 'w-full justify-center')}
              >
                {t('nav.goToDashboard')}
              </Link>
            ) : (
              <div className="flex flex-col gap-2">
                <Link
                  to="/login"
                  onClick={closeDrawer}
                  className={cn(buttonVariants({ variant: 'default', size: 'sm' }), 'w-full justify-center')}
                >
                  {t('nav.tryDemo')}
                </Link>
                <Link
                  to="/login"
                  onClick={closeDrawer}
                  className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'w-full justify-center sm:hidden')}
                >
                  {t('nav.signIn')}
                </Link>
              </div>
            )}
          </div>
        </div>
      </dialog>
    </header>
  )
}
