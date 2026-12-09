import { useTranslation } from 'react-i18next'

const LAYERS = ['backend', 'frontend', 'aiService'] as const

export function ArchitectureSection() {
  const { t } = useTranslation('landing')

  return (
    <section id="architecture" className="scroll-mt-28 md:scroll-mt-16 border-b border-border bg-card">
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t('architecture.title')}</h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('architecture.subtitle')}</p>
        </div>
        <dl className="mt-12 grid divide-y divide-border border-y border-border md:grid-cols-3 md:divide-x md:divide-y-0">
          {LAYERS.map((key) => (
            <div key={key} className="py-6 md:px-6 md:first:pl-0 md:last:pr-0">
              <dt className="text-lg font-semibold">{t(`architecture.${key}.title`)}</dt>
              <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {t(`architecture.${key}.description`)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}
