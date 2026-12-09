import {
  Bot,
  BriefcaseBusiness,
  CalendarCheck,
  Receipt,
  ScanFace,
  SlidersHorizontal,
  Target,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { Reveal } from './Reveal'

type FeatureKey = 'biometric' | 'payroll' | 'recruitment' | 'kpi' | 'leave' | 'masterData' | 'ai'

const FEATURES: ReadonlyArray<{ key: FeatureKey; icon: LucideIcon; wide?: boolean }> = [
  { key: 'biometric', icon: ScanFace },
  { key: 'payroll', icon: Receipt },
  { key: 'recruitment', icon: BriefcaseBusiness },
  { key: 'kpi', icon: Target },
  { key: 'leave', icon: CalendarCheck },
  { key: 'masterData', icon: SlidersHorizontal },
  // span full width on tablet/desktop so the 7-module grid stays balanced without orphan gaps
  { key: 'ai', icon: Bot, wide: true },
]

export function FeaturesSection() {
  const { t } = useTranslation('landing')

  return (
    <section id="features" className="scroll-mt-28 border-b border-border bg-muted/40 md:scroll-mt-16">
      <Reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t('features.title')}</h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('features.subtitle')}</p>
        </div>
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ key, icon: Icon, wide }) => (
            <article
              key={key}
              className={cn(
                'rounded-xl border border-border bg-card p-6 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md',
                wide && 'sm:col-span-2 lg:col-span-3 lg:flex lg:items-center lg:gap-6',
              )}
            >
              <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
              </div>
              <div className={cn(wide ? 'mt-4 lg:mt-0' : 'mt-5')}>
                <h3 className="text-lg font-semibold">{t(`features.${key}.title`)}</h3>
                <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
                  {t(`features.${key}.description`)}
                </p>
              </div>
            </article>
          ))}
        </div>
      </Reveal>
    </section>
  )
}
