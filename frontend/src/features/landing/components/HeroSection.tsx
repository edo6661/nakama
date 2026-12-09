import { ArrowRight, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { buttonVariants } from '@/components/ui/button'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { formatIDR } from '@/lib/money'
import { cn } from '@/lib/utils'

// synthetic sample (labeled in ui): 1% bpjs on base, pph 21 ter figure is illustrative only
const SAMPLE_BASE = 12_000_000
const SAMPLE_ALLOWANCES = 1_500_000
const SAMPLE_BPJS_HEALTH = 120_000
const SAMPLE_BPJS_JP = 120_000
const SAMPLE_PPH21 = 450_000
const SAMPLE_TAKE_HOME =
  SAMPLE_BASE + SAMPLE_ALLOWANCES - SAMPLE_BPJS_HEALTH - SAMPLE_BPJS_JP - SAMPLE_PPH21

function LedgerRow({ label, amount, sign }: { label: string; amount: number; sign?: '-' | '+' }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="shrink-0 whitespace-nowrap text-sm tabular-nums">
        {sign === '-' ? '− ' : ''}
        {formatIDR(amount)}
      </dd>
    </div>
  )
}

export function HeroSection() {
  const { t } = useTranslation('landing')
  const { isAuthenticated } = useAuth()

  return (
    <section className="border-b border-border">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1.15fr_1fr]">
        <div>
          <h1 className="max-w-2xl text-4xl font-bold leading-[1.1] tracking-tight text-balance sm:text-5xl lg:text-6xl">
            {t('hero.headline')}
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {t('hero.subheadline')}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {isAuthenticated ? (
              <Link to="/dashboard" className={cn(buttonVariants({ variant: 'default', size: 'lg' }))}>
                {t('hero.dashboardCta')}
                <ArrowRight aria-hidden="true" />
              </Link>
            ) : (
              <Link to="/login" className={cn(buttonVariants({ variant: 'default', size: 'lg' }))}>
                {t('hero.primaryCta')}
                <ArrowRight aria-hidden="true" />
              </Link>
            )}
            <Link to="/careers/NAKAMA" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}>
              {t('hero.secondaryCta')}
            </Link>
          </div>
          <p className="mt-6 flex items-start gap-2 text-sm text-muted-foreground sm:items-center">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success sm:mt-0" />
            {t('hero.badge')}
          </p>
        </div>

        <figure className="rounded-xl border border-border bg-card p-6" aria-label={t('hero.preview.title')}>
          <figcaption className="flex items-baseline justify-between gap-4 border-b border-border pb-3">
            <span className="text-sm font-semibold">{t('hero.preview.title')}</span>
            <span className="text-xs text-muted-foreground">{t('hero.preview.sample')}</span>
          </figcaption>
          <dl className="divide-y divide-border">
            <LedgerRow label={t('hero.preview.baseSalary')} amount={SAMPLE_BASE} />
            <LedgerRow label={t('hero.preview.allowances')} amount={SAMPLE_ALLOWANCES} />
            <LedgerRow label={t('hero.preview.bpjsHealth')} amount={SAMPLE_BPJS_HEALTH} sign="-" />
            <LedgerRow label={t('hero.preview.bpjsJp')} amount={SAMPLE_BPJS_JP} sign="-" />
            <LedgerRow label={t('hero.preview.pph21')} amount={SAMPLE_PPH21} sign="-" />
          </dl>
          <div className="mt-1 flex items-baseline justify-between gap-4 border-t-2 border-foreground pt-4">
            <span className="text-sm font-semibold">{t('hero.preview.takeHome')}</span>
            <span className="shrink-0 whitespace-nowrap text-2xl font-bold tabular-nums text-primary">
              {formatIDR(SAMPLE_TAKE_HOME)}
            </span>
          </div>
        </figure>
      </div>
    </section>
  )
}
