import type { ComponentType } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import { FaceAttendanceMock, HiringConversionMock, PayrollPeriodMock } from './FeatureMomentMocks'
import { Reveal } from './Reveal'

interface FeatureMoment {
  key: 'biometric' | 'payroll' | 'recruitment'
  eyebrow: string
  title: string
  description: string
  Mock: ComponentType
  mockFirstOnDesktop: boolean
}

/** three asymmetric product moments alternating copy and live system screenshots */
export function FeaturesSection() {
  const { t } = useTranslation('landing')

  const moments: readonly FeatureMoment[] = [
    {
      key: 'biometric',
      eyebrow: t('features.biometric.eyebrow'),
      title: t('features.biometric.title'),
      description: t('features.biometric.description'),
      Mock: FaceAttendanceMock,
      mockFirstOnDesktop: false,
    },
    {
      key: 'payroll',
      eyebrow: t('features.payroll.eyebrow'),
      title: t('features.payroll.title'),
      description: t('features.payroll.description'),
      Mock: PayrollPeriodMock,
      mockFirstOnDesktop: true,
    },
    {
      key: 'recruitment',
      eyebrow: t('features.recruitment.eyebrow'),
      title: t('features.recruitment.title'),
      description: t('features.recruitment.description'),
      Mock: HiringConversionMock,
      mockFirstOnDesktop: false,
    },
  ]

  return (
    <section id="features" aria-labelledby="features-heading" className="scroll-mt-16 border-b border-border bg-background">
      <Reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <h2 id="features-heading" className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            {t('features.title')}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('features.subtitle')}</p>
        </div>

        <div className="mt-14 space-y-16 md:mt-16 md:space-y-24">
          {moments.map(({ key, eyebrow, title, description, Mock, mockFirstOnDesktop }) => (
            <article
              key={key}
              className={cn(
                'grid items-center gap-8 lg:gap-12',
                mockFirstOnDesktop
                  ? 'lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]'
                  : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]',
              )}
            >
              {/* keep copy first in dom so mobile stacks text before mock */}
              <div className={cn('min-w-0', mockFirstOnDesktop && 'lg:order-2')}>
                <p className="text-xs font-medium tabular-nums text-muted-foreground">{eyebrow}</p>
                <h3 className="mt-3 text-xl font-semibold tracking-tight text-balance sm:text-2xl">{title}</h3>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">{description}</p>
              </div>
              <div className={cn('min-w-0', mockFirstOnDesktop && 'lg:order-1')}>
                <Mock />
              </div>
            </article>
          ))}
        </div>
      </Reveal>
    </section>
  )
}
