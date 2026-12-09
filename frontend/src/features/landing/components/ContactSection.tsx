import { Check, Copy, ExternalLink, FileText, Mail, MessageCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { Reveal } from './Reveal'

const CONTACT_WHATSAPP = '6289649762100'
const CONTACT_EMAIL = 'muhammadridho5654@gmail.com'
const CONTACT_LINKEDIN = 'https://www.linkedin.com/in/muhammad-ridho-81890720a/'

const TEXT_LINK_CLASS =
  'inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:min-h-11'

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
    <section id="contact" aria-labelledby="contact-heading" className="scroll-mt-16 border-b border-border bg-background">
      <Reveal className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-12 sm:px-6 md:py-16 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-xl">
          <h2 id="contact-heading" className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">
            {t('contact.title')}
          </h2>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">{t('contact.subtitle')}</p>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{t('contact.note')}</p>
        </div>

        <div className="flex flex-col items-start gap-4 lg:items-end">
          <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row sm:items-center">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ variant: 'default', size: 'default' }), 'w-full justify-center sm:w-auto')}
            >
              <MessageCircle aria-hidden="true" />
              {t('contact.cta.whatsapp')}
            </a>

            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className={cn(buttonVariants({ variant: 'outline', size: 'default' }), 'w-full justify-center sm:w-auto')}
            >
              <Mail aria-hidden="true" />
              {t('contact.cta.email')}
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Button type="button" variant="ghost" size="sm" onClick={handleCopyEmail} className="h-auto px-0">
              {copied ? <Check aria-hidden="true" className="text-success" /> : <Copy aria-hidden="true" />}
              {copied ? t('contact.cta.emailCopied') : t('contact.cta.copyEmail')}
            </Button>

            <a href="/cv.pdf" target="_blank" rel="noopener noreferrer" className={TEXT_LINK_CLASS}>
              <FileText aria-hidden="true" className="size-3.5" />
              {t('contact.cta.viewCv')}
            </a>

            <a href={CONTACT_LINKEDIN} target="_blank" rel="noopener noreferrer" className={TEXT_LINK_CLASS}>
              {t('contact.cta.linkedin')}
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          </div>
        </div>
      </Reveal>
    </section>
  )
}
