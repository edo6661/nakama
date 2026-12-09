import { Scale, ScrollText, Server, ShieldCheck, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Reveal } from './Reveal'

type PillarKey = 'tenantIsolation' | 'compliance' | 'auditTrail' | 'infrastructure'

const PILLARS: ReadonlyArray<{ key: PillarKey; icon: LucideIcon }> = [
  { key: 'tenantIsolation', icon: ShieldCheck },
  { key: 'compliance', icon: Scale },
  { key: 'auditTrail', icon: ScrollText },
  { key: 'infrastructure', icon: Server },
]

export function ArchitectureSection() {
  const { t } = useTranslation('landing')

  return (
    <section id="architecture" className="scroll-mt-28 border-b border-border bg-muted/40 md:scroll-mt-16">
      <Reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t('architecture.title')}</h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('architecture.subtitle')}</p>
        </div>
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          {PILLARS.map(({ key, icon: Icon }) => (
            <article
              key={key}
              className="rounded-xl border border-border bg-card p-6 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
              </div>
              <h3 className="mt-5 text-lg font-semibold">{t(`architecture.${key}.title`)}</h3>
              <p className="mt-2 max-w-prose text-sm leading-relaxed text-muted-foreground">
                {t(`architecture.${key}.description`)}
              </p>
            </article>
          ))}
        </div>
      </Reveal>
    </section>
  )
}
