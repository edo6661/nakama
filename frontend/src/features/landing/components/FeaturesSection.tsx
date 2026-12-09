import { Bot, CalendarCheck, Receipt, ScanFace, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const FEATURES: ReadonlyArray<{ key: 'biometric' | 'payroll' | 'ai' | 'leave'; icon: LucideIcon }> = [
  { key: 'biometric', icon: ScanFace },
  { key: 'payroll', icon: Receipt },
  { key: 'ai', icon: Bot },
  { key: 'leave', icon: CalendarCheck },
]

export function FeaturesSection() {
  const { t } = useTranslation('landing')

  return (
    <section id="features" className="scroll-mt-28 md:scroll-mt-16 border-b border-border">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t('features.title')}</h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('features.subtitle')}</p>
        </div>
        <div className="mt-12 grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-2">
          {FEATURES.map(({ key, icon: Icon }) => (
            <article key={key} className="bg-background p-6 sm:p-8">
              <Icon aria-hidden="true" className="size-6 text-primary" strokeWidth={1.75} />
              <h3 className="mt-5 text-lg font-semibold">{t(`features.${key}.title`)}</h3>
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
                {t(`features.${key}.description`)}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
