import { Check, Cloud, Copy, ExternalLink, FileText, Mail, MessageCircle, Server, Workflow, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { Reveal } from './Reveal'

const CONTACT_WHATSAPP = '6289649762100'
const CONTACT_EMAIL = 'muhammadridho5654@gmail.com'
const CONTACT_LINKEDIN = 'https://www.linkedin.com/in/muhammad-ridho-81890720a/'

type DeploymentKey = 'managedCloud' | 'selfHosted' | 'customIntegration'

const DEPLOYMENT_OPTIONS: ReadonlyArray<{ key: DeploymentKey; icon: LucideIcon }> = [
  { key: 'managedCloud', icon: Cloud },
  { key: 'selfHosted', icon: Server },
  { key: 'customIntegration', icon: Workflow },
]

export function ContactSection() {
  const { t } = useTranslation('landing')
  const [copied, setCopied] = useState(false)
  const resetTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current)
      }
    }
  }, [])

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL)
      setCopied(true)
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current)
      }
      resetTimerRef.current = window.setTimeout(() => {
        setCopied(false)
      }, 2500)
    } catch {
      window.location.href = `mailto:${CONTACT_EMAIL}`
    }
  }

  const whatsappUrl = `https://wa.me/${CONTACT_WHATSAPP}?text=${encodeURIComponent(t('contact.cta.whatsappMessage'))}`

  return (
    <section id="contact" className="scroll-mt-28 border-b border-border bg-muted/40 md:scroll-mt-16">
      <Reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t('contact.title')}</h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('contact.subtitle')}</p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {DEPLOYMENT_OPTIONS.map(({ key, icon: Icon }) => (
            <article
              key={key}
              className="rounded-xl border border-border bg-card p-6 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
              </div>
              <h3 className="mt-5 text-lg font-semibold">{t(`contact.options.${key}.title`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {t(`contact.options.${key}.description`)}
              </p>
            </article>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'default', size: 'lg' }))}
          >
            <MessageCircle aria-hidden="true" />
            {t('contact.cta.whatsapp')}
          </a>

          <a href={`mailto:${CONTACT_EMAIL}`} className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}>
            <Mail aria-hidden="true" />
            {t('contact.cta.email')}
          </a>

          <Button type="button" variant="outline" size="lg" onClick={handleCopyEmail}>
            {copied ? <Check aria-hidden="true" className="text-success" /> : <Copy aria-hidden="true" />}
            {copied ? t('contact.cta.emailCopied') : t('contact.cta.copyEmail')}
          </Button>

          <a
            href="/cv.pdf"
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}
          >
            <FileText aria-hidden="true" />
            {t('contact.cta.viewCv')}
          </a>

          <a
            href={CONTACT_LINKEDIN}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(buttonVariants({ variant: 'ghost', size: 'lg' }))}
          >
            {t('contact.cta.linkedin')}
            <ExternalLink aria-hidden="true" />
          </a>
        </div>
      </Reveal>
    </section>
  )
}
