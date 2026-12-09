import { useTranslation } from 'react-i18next'

import { Reveal } from './Reveal'

const PROOF_ITEMS = [
  { key: 'tenantIsolation', code: 'WHERE company_id = ?' },
  { key: 'onDeviceFace', code: 'Cosine >= 85%' },
  { key: 'explainablePayroll', code: 'PP 58/2023 · Audit' },
] as const

const STACK_ITEMS = ['Go', 'React', 'PostgreSQL / pgvector', 'Cloudflare R2'] as const

export function ArchitectureSection() {
  const { t } = useTranslation('landing')

  return (
    <section id="architecture" aria-labelledby="architecture-heading" className="scroll-mt-16 border-b border-border bg-background">
      <Reveal className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
        <div className="max-w-2xl">
          <h2 id="architecture-heading" className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            {t('architecture.title')}
          </h2>
          <p className="mt-3 text-base leading-relaxed text-muted-foreground">{t('architecture.subtitle')}</p>
        </div>

        <div className="mt-10 grid divide-y divide-border rounded-lg border border-border bg-card md:grid-cols-3 md:divide-x md:divide-y-0">
          {PROOF_ITEMS.map(({ key, code }) => (
            <div key={key} className="flex flex-col justify-between gap-4 p-6">
              <div>
                <h3 className="text-base font-semibold text-pretty text-foreground">
                  {t(`architecture.proofs.${key}.title`)}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {t(`architecture.proofs.${key}.description`)}
                </p>
              </div>
              <p className="font-mono text-xs text-muted-foreground">{code}</p>
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-md border border-border bg-muted/50 px-4 py-2.5 text-xs">
          <span className="font-mono uppercase tracking-wider text-muted-foreground">
            {t('architecture.stackLabel')}
          </span>
          <p className="font-mono text-foreground">{STACK_ITEMS.join(' · ')}</p>
        </div>
      </Reveal>
    </section>
  )
}
