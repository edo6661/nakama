import { CheckCircle2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { formatIDR } from '@/lib/money'
import { cn } from '@/lib/utils'

// synthetic samples (labeled in ui): illustrative batch total and offering salary only
const SAMPLE_BATCH_NET_THP = 412_500_000
const SAMPLE_OFFER_SALARY = 14_000_000

const PIPELINE_COUNTS = {
  applied: 12,
  interview: 4,
  offering: 2,
  hired: 1,
} as const

function MockFigure({
  titleId,
  title,
  sampleLabel,
  children,
}: {
  titleId: string
  title: string
  sampleLabel: string
  children: ReactNode
}) {
  return (
    <figure aria-labelledby={titleId} className="min-w-0 rounded-lg border border-border bg-card p-5 sm:p-6">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <span id={titleId} className="text-sm font-semibold text-card-foreground">
          {title}
        </span>
        <span className="text-xs text-muted-foreground">{sampleLabel}</span>
      </figcaption>
      {children}
    </figure>
  )
}

function MockLedgerRow({ label, value, emphasize = false }: { label: string; value: string; emphasize?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'text-sm tabular-nums',
          emphasize ? 'font-semibold text-primary' : 'font-medium text-card-foreground',
        )}
      >
        {value}
      </dd>
    </div>
  )
}

/** inline mock 01: on-device face match, branch geofence, and 23:59 wib alpha check */
export function FaceAttendanceMock() {
  const { t } = useTranslation('landing')

  return (
    <MockFigure
      titleId="feature-mock-biometric-title"
      title={t('features.biometric.mock.title')}
      sampleLabel={t('features.sample')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-card-foreground">{t('features.biometric.mock.context')}</p>
          <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">{t('features.biometric.mock.time')}</p>
        </div>
        <Badge variant="success">{t('features.biometric.mock.status')}</Badge>
      </div>

      <dl className="divide-y divide-border">
        <MockLedgerRow label={t('features.biometric.mock.faceLabel')} value={t('features.biometric.mock.faceValue')} />
        <MockLedgerRow label={t('features.biometric.mock.geoLabel')} value={t('features.biometric.mock.geoValue')} />
        <MockLedgerRow
          label={t('features.biometric.mock.alphaLabel')}
          value={t('features.biometric.mock.alphaValue')}
        />
      </dl>

      <div className="border-t border-border pt-3.5">
        <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full w-[94%] rounded-full bg-success" />
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{t('features.biometric.mock.similarityCaption')}</span>
          <span className="font-medium tabular-nums text-card-foreground">
            {t('features.biometric.mock.similarityScore')}
          </span>
        </div>
      </div>
    </MockFigure>
  )
}

/** inline mock 02: monthly payroll status stepper, alpha deduction summary, and batch net thp */
export function PayrollPeriodMock() {
  const { t } = useTranslation('landing')

  // resolve step labels literally so i18n checks verify every key
  const steps = [
    { key: 'draft', label: t('features.payroll.mock.steps.draft'), state: 'done' as const },
    { key: 'calculated', label: t('features.payroll.mock.steps.calculated'), state: 'done' as const },
    { key: 'reviewed', label: t('features.payroll.mock.steps.reviewed'), state: 'current' as const },
    { key: 'finalized', label: t('features.payroll.mock.steps.finalized'), state: 'upcoming' as const },
  ]

  return (
    <MockFigure
      titleId="feature-mock-payroll-title"
      title={t('features.payroll.mock.title')}
      sampleLabel={t('features.sample')}
    >
      <ol
        aria-label={t('features.payroll.mock.stepperAria')}
        className="grid grid-cols-2 gap-3 border-b border-border py-3.5 sm:grid-cols-4"
      >
        {steps.map((step) => (
          <li
            key={step.key}
            aria-current={step.state === 'current' ? 'step' : undefined}
            className={cn(
              'border-t-2 pt-2',
              step.state === 'done' && 'border-success',
              step.state === 'current' && 'border-primary',
              step.state === 'upcoming' && 'border-border',
            )}
          >
            <div className="flex items-center gap-1.5">
              {step.state === 'done' ? (
                <CheckCircle2 aria-hidden="true" className="size-3.5 shrink-0 text-success" />
              ) : (
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    step.state === 'current' ? 'bg-primary' : 'bg-border',
                  )}
                />
              )}
              <span
                className={cn(
                  'text-xs',
                  step.state === 'current'
                    ? 'font-semibold text-primary'
                    : step.state === 'done'
                      ? 'font-medium text-card-foreground'
                      : 'text-muted-foreground',
                )}
              >
                {step.label}
              </span>
            </div>
          </li>
        ))}
      </ol>

      <dl className="divide-y divide-border">
        <MockLedgerRow
          label={t('features.payroll.mock.employeesLabel')}
          value={t('features.payroll.mock.employeesValue')}
        />
        <MockLedgerRow label={t('features.payroll.mock.alphaLabel')} value={t('features.payroll.mock.alphaValue')} />
        <MockLedgerRow
          label={t('features.payroll.mock.netLabel')}
          value={formatIDR(SAMPLE_BATCH_NET_THP)}
          emphasize
        />
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
        <span>{t('features.payroll.mock.complianceNote')}</span>
        <span className="font-medium text-card-foreground">{t('features.payroll.mock.exportsNote')}</span>
      </div>
    </MockFigure>
  )
}

/** inline mock 03: manpower approval, applicant pipeline, offering pdf, and employee conversion */
export function HiringConversionMock() {
  const { t } = useTranslation('landing')

  const stages = [
    { key: 'applied', label: t('features.recruitment.mock.stages.applied'), count: PIPELINE_COUNTS.applied, active: false },
    {
      key: 'interview',
      label: t('features.recruitment.mock.stages.interview'),
      count: PIPELINE_COUNTS.interview,
      active: false,
    },
    {
      key: 'offering',
      label: t('features.recruitment.mock.stages.offering'),
      count: PIPELINE_COUNTS.offering,
      active: false,
    },
    { key: 'hired', label: t('features.recruitment.mock.stages.hired'), count: PIPELINE_COUNTS.hired, active: true },
  ]

  return (
    <MockFigure
      titleId="feature-mock-recruitment-title"
      title={t('features.recruitment.mock.title')}
      sampleLabel={t('features.sample')}
    >
      <ol
        aria-label={t('features.recruitment.mock.pipelineAria')}
        className="grid grid-cols-2 gap-3 border-b border-border py-3.5 sm:grid-cols-4"
      >
        {stages.map((stage) => (
          <li
            key={stage.key}
            className={cn('border-t-2 pt-2', stage.active ? 'border-primary' : 'border-border')}
          >
            <p className={cn('text-xs', stage.active ? 'font-semibold text-primary' : 'text-muted-foreground')}>
              {stage.label}
            </p>
            <p
              className={cn(
                'mt-0.5 text-sm font-semibold tabular-nums',
                stage.active ? 'text-primary' : 'text-card-foreground',
              )}
            >
              {stage.count}
            </p>
          </li>
        ))}
      </ol>

      <dl className="divide-y divide-border">
        <MockLedgerRow
          label={t('features.recruitment.mock.candidateLabel')}
          value={t('features.recruitment.mock.candidateValue')}
        />
        <MockLedgerRow
          label={t('features.recruitment.mock.manpowerLabel')}
          value={t('features.recruitment.mock.manpowerValue')}
        />
        <MockLedgerRow
          label={t('features.recruitment.mock.offerLabel')}
          value={t('features.recruitment.mock.offerValue', { salary: formatIDR(SAMPLE_OFFER_SALARY) })}
        />
        <MockLedgerRow
          label={t('features.recruitment.mock.employeeLabel')}
          value={t('features.recruitment.mock.employeeValue')}
        />
      </dl>
    </MockFigure>
  )
}
