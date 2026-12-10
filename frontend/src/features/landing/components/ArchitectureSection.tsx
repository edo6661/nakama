import { useTranslation } from 'react-i18next'

import { PrdOverviewDialog } from './PrdOverviewDialog'
import { Reveal } from './Reveal'

const PROOF_ITEMS = [
  { key: 'tenantIsolation', code: 'WHERE company_id = ?' },
  { key: 'onDeviceFace', code: 'Cosine >= 85%' },
  { key: 'explainablePayroll', code: 'PP 58/2023 · Audit' },
] as const

export function ArchitectureSection() {
  const { t } = useTranslation('landing')

  return (
    <section id="architecture" aria-labelledby="architecture-heading" className="scroll-mt-16 border-b border-border bg-background">
      <Reveal className="mx-auto max-w-6xl px-4 py-14 sm:px-6 md:py-20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <h2 id="architecture-heading" className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
              {t('architecture.title')}
            </h2>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">{t('architecture.subtitle')}</p>
          </div>
          <div className="shrink-0">
            <PrdOverviewDialog />
          </div>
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
      </Reveal>
    </section>
  )
}
