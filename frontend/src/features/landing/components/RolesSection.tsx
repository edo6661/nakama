import { useTranslation } from 'react-i18next'

import { Reveal } from './Reveal'

const ROLE_KEYS = ['superAdmin', 'companyAdmin', 'hc', 'manager', 'employee'] as const

export function RolesSection() {
  const { t } = useTranslation('landing')

  return (
    <section id="roles" className="scroll-mt-28 border-b border-border bg-background md:scroll-mt-16">
      <Reveal className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{t('roles.title')}</h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">{t('roles.subtitle')}</p>
        </div>
        <dl className="divide-y divide-border border-y border-border">
          {ROLE_KEYS.map((key) => (
            <div key={key} className="grid gap-1 py-5 sm:grid-cols-[11rem_1fr] sm:gap-6">
              <dt className="text-base font-semibold">{t(`roles.${key}.title`)}</dt>
              <dd className="text-sm leading-relaxed text-muted-foreground">{t(`roles.${key}.description`)}</dd>
            </div>
          ))}
        </dl>
      </Reveal>
    </section>
  )
}
