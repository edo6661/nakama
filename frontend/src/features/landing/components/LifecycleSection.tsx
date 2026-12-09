import {
  CheckCircle2,
  LogOut,
  QrCode,
  TrendingUp,
  UserPlus,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { formatIDR } from '@/lib/money'
import { cn } from '@/lib/utils'

import { Reveal } from './Reveal'

const QR_SIZE = 17

/** decorative finder + data pattern for the landing mock — not a scannable code */
function buildMockQrCells(size: number): boolean[] {
  const cells = Array.from({ length: size * size }, () => false)
  const paintFinder = (originX: number, originY: number) => {
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        const edge = x === 0 || y === 0 || x === 6 || y === 6
        const core = x >= 2 && x <= 4 && y >= 2 && y <= 4
        cells[(originY + y) * size + (originX + x)] = edge || core
      }
    }
  }
  paintFinder(0, 0)
  paintFinder(size - 7, 0)
  paintFinder(0, size - 7)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = y * size + x
      if (cells[idx]) continue
      // sparse fill keeps the mock readable at small sizes
      cells[idx] = (x * 3 + y * 5 + (x ^ y)) % 3 === 0
    }
  }
  return cells
}

const QR_CELLS = buildMockQrCells(QR_SIZE)

const SAMPLE_NET = 12_810_000

/** employee lifecycle coverage: groups enhancements by journey stage + qr verify highlight */
export function LifecycleSection() {
  const { t } = useTranslation('landing')

  // resolve copy with literal keys so typed i18n stays happy
  const stages: ReadonlyArray<{
    key: string
    icon: LucideIcon
    title: string
    items: readonly string[]
    featured?: boolean
  }> = [
    {
      key: 'onboard',
      icon: UserPlus,
      title: t('lifecycle.stages.onboard.title'),
      items: [t('lifecycle.stages.onboard.items.checklist'), t('lifecycle.stages.onboard.items.contracts')],
    },
    {
      key: 'grow',
      icon: TrendingUp,
      title: t('lifecycle.stages.grow.title'),
      items: [t('lifecycle.stages.grow.items.movements'), t('lifecycle.stages.grow.items.kpi')],
    },
    {
      key: 'manage',
      icon: Wrench,
      title: t('lifecycle.stages.manage.title'),
      items: [t('lifecycle.stages.manage.items.leave'), t('lifecycle.stages.manage.items.operations')],
      featured: true,
    },
    {
      key: 'offboard',
      icon: LogOut,
      title: t('lifecycle.stages.offboard.title'),
      items: [t('lifecycle.stages.offboard.items.resign'), t('lifecycle.stages.offboard.items.clearance')],
    },
  ]

  const qrPoints = [
    t('lifecycle.qr.points.payslip'),
    t('lifecycle.qr.points.offering'),
    t('lifecycle.qr.points.public'),
  ] as const

  return (
    <section
      id="lifecycle"
      aria-labelledby="lifecycle-heading"
      className="scroll-mt-16 border-b border-border bg-background"
    >
      <Reveal className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
        <div className="max-w-2xl">
          <h2 id="lifecycle-heading" className="text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            {t('lifecycle.title')}
          </h2>
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('lifecycle.subtitle')}</p>
        </div>

        <ol className="mt-12 grid gap-8 lg:grid-cols-4 lg:gap-6">
          {stages.map(({ key, icon: Icon, title, items, featured }, index) => {
            const stepNumber = String(index + 1).padStart(2, '0')
            const isLast = index === stages.length - 1
            return (
              <li key={key} className="relative pl-10 lg:pl-0">
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className="absolute left-3.5 top-7 -bottom-8 w-px bg-border lg:hidden"
                  />
                )}
                <div className="flex items-center lg:gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute left-0 top-0 flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold tabular-nums lg:static',
                      featured
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border bg-background text-muted-foreground',
                    )}
                  >
                    {stepNumber}
                  </span>
                  {!isLast && <span aria-hidden="true" className="hidden h-px flex-1 bg-border lg:block" />}
                </div>
                <div className="lg:mt-5">
                  <div className="flex items-center gap-2">
                    <Icon
                      aria-hidden="true"
                      className={cn('size-4 shrink-0', featured ? 'text-foreground' : 'text-muted-foreground')}
                      strokeWidth={1.75}
                    />
                    <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
                  </div>
                  <ul className="mt-2.5 space-y-1.5 text-sm leading-relaxed text-muted-foreground">
                    {items.map((item) => (
                      <li key={item} className="flex gap-2">
                        <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-border" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </li>
            )
          })}
        </ol>

        {/* featured qr highlight — unique differentiator, not another feature card grid */}
        <div className="mt-12 grid items-center gap-8 border border-border p-6 md:grid-cols-[1.1fr_1fr] md:p-8">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <QrCode aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              {t('lifecycle.qr.eyebrow')}
            </p>
            <h3 className="mt-4 text-xl font-semibold tracking-tight sm:text-2xl">{t('lifecycle.qr.title')}</h3>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
              {t('lifecycle.qr.description')}
            </p>
            <p className="mt-4 font-mono text-xs text-muted-foreground">{t('lifecycle.qr.pathHint')}</p>
            <ul className="mt-5 space-y-2 text-sm text-muted-foreground">
              {qrPoints.map((point) => (
                <li key={point} className="flex items-start gap-2">
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          <figure
            aria-label={t('lifecycle.qr.mockAria')}
            className="mx-auto w-full max-w-sm rounded-lg border border-border bg-background p-4"
          >
            <figcaption className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <span className="text-sm font-semibold">{t('lifecycle.qr.mockTitle')}</span>
              <span className="text-[11px] text-muted-foreground">{t('lifecycle.qr.mockSample')}</span>
            </figcaption>
            <dl className="divide-y divide-border text-sm">
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">{t('lifecycle.qr.mockEmployee')}</dt>
                <dd className="font-medium tabular-nums">{t('lifecycle.qr.mockEmployeeValue')}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">{t('lifecycle.qr.mockPeriod')}</dt>
                <dd className="tabular-nums">{t('lifecycle.qr.mockPeriodValue')}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-muted-foreground">{t('lifecycle.qr.mockNet')}</dt>
                <dd className="font-semibold tabular-nums text-primary">{formatIDR(SAMPLE_NET)}</dd>
              </div>
            </dl>
            <div className="mt-4 flex items-end justify-between gap-4 border-t border-border pt-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-foreground">{t('lifecycle.qr.mockScanLabel')}</p>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">{t('lifecycle.qr.mockCode')}</p>
              </div>
              <div
                aria-hidden="true"
                className="grid size-20 shrink-0 gap-px border border-foreground bg-background p-1"
                style={{ gridTemplateColumns: `repeat(${QR_SIZE}, minmax(0, 1fr))` }}
              >
                {QR_CELLS.map((filled, index) => (
                  <span key={index} className={filled ? 'bg-foreground' : 'bg-background'} />
                ))}
              </div>
            </div>
          </figure>
        </div>
      </Reveal>
    </section>
  )
}
