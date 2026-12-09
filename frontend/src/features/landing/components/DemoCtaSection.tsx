import { ArrowRight, Command, MessageSquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { cn } from '@/lib/utils'

import { Reveal } from './Reveal'

export function DemoCtaSection() {
  const { t } = useTranslation('landing')
  const { isAuthenticated } = useAuth()

  return (
    <section className="bg-primary text-primary-foreground">
      <Reveal className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between md:py-20">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t('demoCta.title')}</h2>
          <p className="mt-4 text-base leading-relaxed text-primary-foreground/90">{t('demoCta.description')}</p>
          <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-primary-foreground/85">
            <span className="inline-flex items-center gap-1.5 border border-primary-foreground/25 bg-primary-foreground/10 px-2 py-1 text-xs font-medium">
              <Command aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              <kbd className="font-mono text-[11px]">{t('demoCta.commandShortcut')}</kbd>
            </span>
            <span>{t('demoCta.commandHint')}</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <Link
            to={isAuthenticated ? '/dashboard' : '/login'}
            className={cn(
              buttonVariants({ variant: 'secondary', size: 'lg' }),
              'focus-visible:ring-primary-foreground focus-visible:ring-offset-primary',
            )}
          >
            {isAuthenticated ? t('hero.dashboardCta') : t('demoCta.cta')}
            <ArrowRight aria-hidden="true" />
          </Link>
          <a
            href="#contact"
            className={cn(
              buttonVariants({ variant: 'outline', size: 'lg' }),
              'border-primary-foreground/30 bg-transparent text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:ring-primary-foreground focus-visible:ring-offset-primary',
            )}
          >
            <MessageSquare aria-hidden="true" />
            {t('demoCta.contactCta')}
          </a>
        </div>
      </Reveal>
    </section>
  )
}
