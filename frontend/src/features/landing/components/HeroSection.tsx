import {
  ArrowRight,
  BriefcaseBusiness,
  CheckCircle2,
  Command,
  Receipt,
  ScanFace,
  ShieldCheck,
} from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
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

type PreviewTab = 'payroll' | 'attendance' | 'recruitment'

const PREVIEW_TABS: ReadonlyArray<{ id: PreviewTab; icon: typeof Receipt }> = [
  { id: 'payroll', icon: Receipt },
  { id: 'attendance', icon: ScanFace },
  { id: 'recruitment', icon: BriefcaseBusiness },
]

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

function PreviewRow({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn('shrink-0 whitespace-nowrap text-sm tabular-nums', highlight && 'font-medium text-foreground')}>
        {value}
      </dd>
    </div>
  )
}

export function HeroSection() {
  const { t } = useTranslation('landing')
  const { isAuthenticated } = useAuth()
  const [activeTab, setActiveTab] = useState<PreviewTab>('payroll')
  const tabRefs = useRef<Partial<Record<PreviewTab, HTMLButtonElement | null>>>({})
  const moveFocusRef = useRef(false)

  useEffect(() => {
    if (!moveFocusRef.current) return
    moveFocusRef.current = false
    tabRefs.current[activeTab]?.focus()
  }, [activeTab])

  const selectTab = (id: PreviewTab, moveFocus = false) => {
    moveFocusRef.current = moveFocus
    setActiveTab(id)
  }

  const onTabListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = PREVIEW_TABS.findIndex((tab) => tab.id === activeTab)
    if (index < 0) return
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault()
      selectTab(PREVIEW_TABS[(index + 1) % PREVIEW_TABS.length].id, true)
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault()
      selectTab(PREVIEW_TABS[(index - 1 + PREVIEW_TABS.length) % PREVIEW_TABS.length].id, true)
    } else if (event.key === 'Home') {
      event.preventDefault()
      selectTab(PREVIEW_TABS[0].id, true)
    } else if (event.key === 'End') {
      event.preventDefault()
      selectTab(PREVIEW_TABS[PREVIEW_TABS.length - 1].id, true)
    }
  }

  return (
    <section className="relative border-b border-border bg-background">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1.15fr_1fr]">
        <div className="min-w-0">
          <h1 className="max-w-2xl text-4xl font-bold leading-[1.1] tracking-tight text-balance sm:text-5xl lg:text-6xl">
            {t('hero.headline')}
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            {t('hero.subheadline')}
          </p>
          <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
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
            {t('hero.badge')}
          </p>
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 border border-border bg-muted px-2 py-1 text-xs font-medium text-foreground">
              <Command aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              <kbd className="font-mono text-[11px]">{t('hero.commandShortcut')}</kbd>
            </span>
            <span>{t('hero.commandHint')}</span>
          </p>
        </div>

        <div className="min-w-0 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div
            role="tablist"
            aria-label={t('hero.preview.tablistLabel')}
            onKeyDown={onTabListKeyDown}
            className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
          >
            {PREVIEW_TABS.map(({ id, icon: Icon }) => {
              const isSelected = activeTab === id
              return (
                <button
                  key={id}
                  id={`hero-preview-tab-${id}`}
                  ref={(el) => {
                    tabRefs.current[id] = el
                  }}
                  type="button"
                  role="tab"
                  tabIndex={isSelected ? 0 : -1}
                  aria-selected={isSelected}
                  aria-controls={`hero-preview-panel-${id}`}
                  onClick={() => selectTab(id)}
                  className={cn(
                    'flex min-w-0 items-center justify-center gap-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-colors sm:gap-1.5 sm:px-2 sm:text-xs',
                    isSelected
                      ? 'border border-border bg-background text-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                  <span className="truncate">{t(`hero.preview.tabs.${id}`)}</span>
                </button>
              )
            })}
          </div>

          {activeTab === 'payroll' && (
            <figure
              id="hero-preview-panel-payroll"
              role="tabpanel"
              aria-labelledby="hero-preview-tab-payroll"
              className="mt-5"
            >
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
          )}

          {activeTab === 'attendance' && (
            <figure
              id="hero-preview-panel-attendance"
              role="tabpanel"
              aria-labelledby="hero-preview-tab-attendance"
              className="mt-5"
            >
              <figcaption className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
                <div>
                  <span className="block text-sm font-semibold">{t('hero.preview.attendance.title')}</span>
                  <span className="text-xs text-muted-foreground">{t('hero.preview.attendance.shift')}</span>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge variant="success" className="gap-1">
                    <CheckCircle2 aria-hidden="true" className="size-3" />
                    {t('hero.preview.attendance.statusBadge')}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">{t('hero.preview.sample')}</span>
                </div>
              </figcaption>
              <dl className="divide-y divide-border">
                <PreviewRow
                  label={t('hero.preview.attendance.clockInLabel')}
                  value={t('hero.preview.attendance.clockInValue')}
                  highlight
                />
                <PreviewRow
                  label={t('hero.preview.attendance.similarityLabel')}
                  value={t('hero.preview.attendance.similarityValue')}
                  highlight
                />
                <PreviewRow
                  label={t('hero.preview.attendance.geofenceLabel')}
                  value={t('hero.preview.attendance.geofenceValue')}
                />
                <PreviewRow
                  label={t('hero.preview.attendance.evidenceLabel')}
                  value={t('hero.preview.attendance.evidenceValue')}
                />
                <PreviewRow
                  label={t('hero.preview.attendance.alphaLabel')}
                  value={t('hero.preview.attendance.alphaValue')}
                />
              </dl>
              <div className="mt-1 flex items-baseline justify-between gap-4 border-t-2 border-foreground pt-4">
                <span className="text-sm font-semibold">{t('hero.preview.attendance.summaryLabel')}</span>
                <span className="shrink-0 whitespace-nowrap text-xl font-bold tabular-nums text-primary">
                  {t('hero.preview.attendance.summaryValue')}
                </span>
              </div>
            </figure>
          )}

          {activeTab === 'recruitment' && (
            <figure
              id="hero-preview-panel-recruitment"
              role="tabpanel"
              aria-labelledby="hero-preview-tab-recruitment"
              className="mt-5"
            >
              <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div>
                  <span className="block text-sm font-semibold">{t('hero.preview.recruitment.title')}</span>
                  <span className="text-xs text-muted-foreground">{t('hero.preview.sample')}</span>
                </div>
              </figcaption>
              <dl className="divide-y divide-border">
                <PreviewRow
                  label={t('hero.preview.recruitment.pipelineLabel')}
                  value={t('hero.preview.recruitment.pipelineValue')}
                  highlight
                />
                <PreviewRow
                  label={t('hero.preview.recruitment.manpowerLabel')}
                  value={t('hero.preview.recruitment.manpowerValue')}
                />
                <PreviewRow
                  label={t('hero.preview.recruitment.offeringLabel')}
                  value={t('hero.preview.recruitment.offeringValue')}
                />
                <PreviewRow
                  label={t('hero.preview.recruitment.kpiLabel')}
                  value={t('hero.preview.recruitment.kpiValue')}
                  highlight
                />
              </dl>
              <div className="mt-1 flex items-baseline justify-between gap-4 border-t-2 border-foreground pt-4">
                <span className="text-sm font-semibold">{t('hero.preview.recruitment.summaryLabel')}</span>
                <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-primary">
                  {t('hero.preview.recruitment.summaryValue')}
                </span>
              </div>
            </figure>
          )}
        </div>
      </div>
    </section>
  )
}
