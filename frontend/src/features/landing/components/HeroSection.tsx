import { ArrowDown, ArrowRight, ShieldCheck } from 'lucide-react'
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

const FEATURE_CHIPS = ['attendance', 'hiring'] as const

function LedgerRow({ label, amount, sign }: { label: string; amount: number; sign?: '-' | '+' }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="shrink-0 whitespace-nowrap text-sm tabular-nums text-card-foreground">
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
    <section aria-labelledby="hero-heading" className="border-b border-border bg-background">
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1.15fr_1fr] lg:gap-12">
        <div className="min-w-0">
          <h1
            id="hero-heading"
            className="max-w-2xl text-3xl font-bold leading-[1.12] tracking-tight text-balance sm:text-4xl lg:text-5xl"
          >
            {t('hero.headline')}
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {t('hero.subheadline')}
          </p>

          <div className="mt-7 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className={cn(buttonVariants({ variant: 'default', size: 'lg' }), 'w-full justify-center sm:w-auto')}
              >
                {t('hero.dashboardCta')}
                <ArrowRight aria-hidden="true" />
              </Link>
            ) : (
              <Link
                to="/login"
                className={cn(buttonVariants({ variant: 'default', size: 'lg' }), 'w-full justify-center sm:w-auto')}
              >
                {t('hero.primaryCta')}
                <ArrowRight aria-hidden="true" />
              </Link>
            )}
            <a
              href="#contact"
              className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'w-full justify-center sm:w-auto')}
            >
              {t('hero.contactCta')}
            </a>
          </div>

          <p className="mt-6 flex items-start gap-2 text-sm text-muted-foreground sm:items-center">
            <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground sm:mt-0" />
            <span>{t('hero.badge')}</span>
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>{t('hero.chips.prefix')}</span>
            {FEATURE_CHIPS.map((chip) => (
              <a
                key={chip}
                href="#features"
                className="inline-flex items-center gap-1 rounded-sm py-0.5 font-medium text-foreground underline decoration-muted-foreground/50 underline-offset-4 transition-colors hover:text-primary hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background pointer-coarse:min-h-11"
              >
                <span>{t(`hero.chips.${chip}`)}</span>
                <ArrowDown aria-hidden="true" className="size-3 shrink-0 text-muted-foreground" />
              </a>
            ))}
          </div>
        </div>

        <figure
          aria-labelledby="hero-ledger-title"
          className="min-w-0 rounded-lg border border-border bg-card p-5 sm:p-6"
        >
          <figcaption className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
            <span id="hero-ledger-title" className="text-sm font-semibold text-card-foreground">
              {t('hero.preview.title')}
            </span>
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
            <span className="text-sm font-semibold text-card-foreground">{t('hero.preview.takeHome')}</span>
            <span className="shrink-0 whitespace-nowrap text-2xl font-bold tabular-nums text-primary">
              {formatIDR(SAMPLE_TAKE_HOME)}
            </span>
          </div>
        </figure>
      </div>
    </section>
  )
}
