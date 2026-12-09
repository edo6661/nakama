import { useTranslation } from 'react-i18next'

import { Reveal } from './Reveal'

const PILLAR_KEYS = ['tenantIsolation', 'compliance', 'auditTrail', 'infrastructure'] as const

export function ArchitectureSection() {
  const { t } = useTranslation('landing')

  return (
    <section id="architecture" className="scroll-mt-16 border-b border-border bg-background">
      <Reveal className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t('architecture.title')}</h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">{t('architecture.subtitle')}</p>
        </div>
        <dl className="divide-y divide-border border-y border-border">
          {PILLAR_KEYS.map((key) => (
            <div key={key} className="grid gap-1 py-5 sm:grid-cols-[minmax(0,14rem)_1fr] sm:gap-6">
              <dt className="text-base font-semibold text-pretty">{t(`architecture.${key}.title`)}</dt>
              <dd className="text-sm leading-relaxed text-muted-foreground">
                {t(`architecture.${key}.description`)}
              </dd>
            </div>
          ))}
        </dl>
      </Reveal>
    </section>
  )
}
