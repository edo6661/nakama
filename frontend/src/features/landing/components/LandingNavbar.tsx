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
  'inline-flex items-center whitespace-nowrap rounded-sm px-1 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card pointer-coarse:min-h-11'

const DRAWER_LINK_CLASS =
  'flex min-h-11 items-center rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

// four section anchors max; careers stays a product route, not a hash
const SECTION_LINKS = [
  { id: 'features', labelKey: 'nav.features' },
  { id: 'lifecycle', labelKey: 'nav.lifecycle' },
  { id: 'roles', labelKey: 'nav.roles' },
  { id: 'contact', labelKey: 'nav.contact' },
] as const

export function LandingNavbar() {
  const { t } = useTranslation('landing')
  const { isAuthenticated } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [activeSection, setActiveSection] = useState<string | null>(null)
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

  useEffect(() => {
    const sectionIds = SECTION_LINKS.map((link) => link.id)
    const elements = sectionIds
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null)
    if (elements.length === 0) return

    const visibility = new Map<string, number>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visibility.set(entry.target.id, entry.isIntersecting ? entry.intersectionRatio : 0)
        }
        let bestId: string | null = null
        let bestRatio = 0
        for (const id of sectionIds) {
          const ratio = visibility.get(id) ?? 0
          if (ratio > bestRatio) {
            bestRatio = ratio
            bestId = id
          }
        }
        setActiveSection(bestRatio > 0 ? bestId : null)
      },
      { rootMargin: '-20% 0px -55% 0px', threshold: [0, 0.25, 0.5, 0.75, 1] },
    )

    for (const el of elements) observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const closeDrawer = () => setMobileMenuOpen(false)

  const sectionLinkClass = (id: string, drawer = false) =>
    cn(
      drawer ? DRAWER_LINK_CLASS : NAV_LINK_CLASS,
      activeSection === id
        ? 'font-medium text-primary'
        : drawer
          ? 'text-foreground'
          : 'text-muted-foreground hover:text-foreground',
    )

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
          {SECTION_LINKS.map(({ id, labelKey }) => (
            <a key={id} href={`#${id}`} className={sectionLinkClass(id)} aria-current={activeSection === id ? 'true' : undefined}>
              {t(labelKey)}
            </a>
          ))}
          <Link to="/careers/NAKAMA" className={cn(NAV_LINK_CLASS, 'text-muted-foreground hover:text-foreground')}>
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
            <Link to="/login" className={cn(buttonVariants({ variant: 'default', size: 'sm' }))}>
              {t('nav.tryDemo')}
            </Link>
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
              {SECTION_LINKS.map(({ id, labelKey }) => (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    onClick={closeDrawer}
                    className={sectionLinkClass(id, true)}
                    aria-current={activeSection === id ? 'true' : undefined}
                  >
                    {t(labelKey)}
                  </a>
                </li>
              ))}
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
              <Link
                to="/login"
                onClick={closeDrawer}
                className={cn(buttonVariants({ variant: 'default', size: 'sm' }), 'w-full justify-center')}
              >
                {t('nav.tryDemo')}
              </Link>
            )}
          </div>
        </div>
      </dialog>
    </header>
  )
}
