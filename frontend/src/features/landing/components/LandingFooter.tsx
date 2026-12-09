import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

const FOOTER_LINK_CLASS =
  'inline-flex items-center rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:min-h-11'

export function LandingFooter() {
  const { t } = useTranslation('landing')

  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-base font-semibold tracking-tight">{t('footer.brand')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('footer.copyright', { year: new Date().getFullYear() })}</p>
        </div>
        <nav aria-label={t('footer.navLabel')} className="flex items-center gap-6">
          <Link to="/login" className={FOOTER_LINK_CLASS}>
            {t('footer.liveDemo')}
          </Link>
          <Link to="/careers/NAKAMA" className={FOOTER_LINK_CLASS}>
            {t('footer.careersPortal')}
          </Link>
        </nav>
      </div>
    </footer>
  )
}
