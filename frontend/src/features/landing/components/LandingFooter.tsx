import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

const CONTACT_WHATSAPP = '6289649762100'
const CONTACT_EMAIL = 'muhammadridho5654@gmail.com'
const CONTACT_LINKEDIN = 'https://www.linkedin.com/in/muhammad-ridho-81890720a/'

const FOOTER_LINK_CLASS =
  'inline-flex items-center rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:min-h-11'

export function LandingFooter() {
  const { t } = useTranslation('landing')
  const whatsappUrl = `https://wa.me/${CONTACT_WHATSAPP}?text=${encodeURIComponent(t('contact.cta.whatsappMessage'))}`

  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] md:items-start">
        <div>
          <p className="text-base font-semibold tracking-tight">{t('footer.brand')}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t('footer.copyright', { year: new Date().getFullYear() })}</p>
        </div>

        <nav aria-label={t('footer.navLabel')} className="flex flex-col items-start gap-2.5">
          <Link to="/login" className={FOOTER_LINK_CLASS}>
            {t('footer.liveDemo')}
          </Link>
          <Link to="/careers/NAKAMA" className={FOOTER_LINK_CLASS}>
            {t('footer.careersPortal')}
          </Link>
          <a href="#contact" className={FOOTER_LINK_CLASS}>
            {t('footer.contact')}
          </a>
        </nav>

        <div className="flex flex-col items-start gap-2.5">
          <p className="text-sm font-semibold text-foreground">{t('footer.contact')}</p>
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={FOOTER_LINK_CLASS}>
            {t('contact.cta.whatsapp')}
          </a>
          <a href={`mailto:${CONTACT_EMAIL}`} className={FOOTER_LINK_CLASS}>
            {t('contact.cta.email')}
          </a>
          <a href={CONTACT_LINKEDIN} target="_blank" rel="noopener noreferrer" className={FOOTER_LINK_CLASS}>
            {t('contact.cta.linkedin')}
          </a>
          <a href="/cv.pdf" target="_blank" rel="noopener noreferrer" className={FOOTER_LINK_CLASS}>
            {t('contact.cta.viewCv')}
          </a>
        </div>
      </div>
    </footer>
  )
}
