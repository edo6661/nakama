import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { Reveal } from './Reveal'

const FAQ_KEYS = ['compliance', 'security', 'lifecycle', 'qrVerify', 'deployment', 'aiPrivacy'] as const

type FaqKey = (typeof FAQ_KEYS)[number]

export function FaqSection() {
  const { t } = useTranslation('landing')
  const [openKey, setOpenKey] = useState<FaqKey | null>('compliance')

  const toggleItem = (key: FaqKey) => {
    setOpenKey((prev) => (prev === key ? null : key))
  }

  return (
    <section id="faq" aria-labelledby="faq-heading" className="scroll-mt-16 border-b border-border bg-muted">
      <Reveal className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 md:py-20 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <h2 id="faq-heading" className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            {t('faq.title')}
          </h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-muted-foreground">{t('faq.subtitle')}</p>
        </div>

        <div className="divide-y divide-border rounded-lg border border-border bg-card px-5 sm:px-6">
          {FAQ_KEYS.map((key) => {
            const isOpen = openKey === key
            const triggerId = `faq-trigger-${key}`
            const panelId = `faq-panel-${key}`

            return (
              <div key={key}>
                <h3>
                  <button
                    id={triggerId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggleItem(key)}
                    className="flex w-full items-center justify-between gap-4 py-4 text-left text-base font-semibold transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card sm:py-5"
                  >
                    <span>{t(`faq.items.${key}.question`)}</span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        'size-4 shrink-0 text-muted-foreground transition-transform duration-200',
                        isOpen && 'rotate-180 text-foreground',
                      )}
                    />
                  </button>
                </h3>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  hidden={!isOpen}
                  className="animate-in fade-in-0 pb-4 pr-8 text-sm leading-relaxed text-muted-foreground duration-150 sm:pb-5"
                >
                  {t(`faq.items.${key}.answer`)}
                </div>
              </div>
            )
          })}
        </div>
      </Reveal>
    </section>
  )
}
