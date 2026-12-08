import { Calculator, Check, ClipboardCheck, FileEdit, Info, Lock } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PAYROLL_STATUS_KEYS } from '@/features/payroll/components/payrollUtils'
import type { PayrollStatus } from '@/features/payroll/types/payroll.types'
import { cn } from '@/lib/utils'

interface StepDefinition {
  status: PayrollStatus
  descriptionKey:
    | 'stepper.description.draft'
    | 'stepper.description.calculated'
    | 'stepper.description.reviewedByHc'
    | 'stepper.description.finalized'
  icon: typeof FileEdit
}

const PAYROLL_STEPS: ReadonlyArray<StepDefinition> = [
  { status: 'DRAFT', descriptionKey: 'stepper.description.draft', icon: FileEdit },
  { status: 'CALCULATED', descriptionKey: 'stepper.description.calculated', icon: Calculator },
  {
    status: 'REVIEWED_BY_HC',
    descriptionKey: 'stepper.description.reviewedByHc',
    icon: ClipboardCheck,
  },
  { status: 'FINALIZED', descriptionKey: 'stepper.description.finalized', icon: Lock },
]

const STATUS_INDEX: Record<PayrollStatus, number> = {
  DRAFT: 0,
  CALCULATED: 1,
  REVIEWED_BY_HC: 2,
  FINALIZED: 3,
}

export interface PayrollStatusStepperProps {
  status: PayrollStatus
  hint?: string
  className?: string
}

export function PayrollStatusStepper({ status, hint, className }: PayrollStatusStepperProps) {
  const { t } = useTranslation('payroll')
  const currentIndex = STATUS_INDEX[status] ?? 0
  const isFinalized = status === 'FINALIZED'

  return (
    <div className={cn('w-full space-y-3', className)}>
      <nav aria-label={t('stepper.ariaLabel')} className="w-full">
        <ol className="grid grid-cols-1 gap-2 sm:grid-cols-4 sm:gap-3">
          {PAYROLL_STEPS.map((step, index) => {
            const Icon = step.icon
            const isCompleted = isFinalized ? index <= currentIndex : index < currentIndex
            const isCurrent = !isFinalized && index === currentIndex
            const isUpcoming = index > currentIndex

            return (
              <li
                key={step.status}
                aria-current={index === currentIndex ? 'step' : undefined}
                className={cn(
                  'relative flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                  isCompleted && 'border-success/40 bg-success/10',
                  isCurrent && 'border-primary bg-primary/10',
                  isUpcoming && 'border-border bg-muted/40 opacity-75',
                )}
              >
                <div
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold',
                    isCompleted && 'border-success bg-success text-success-foreground',
                    isCurrent && 'border-primary bg-primary text-primary-foreground',
                    isUpcoming && 'border-border bg-background text-muted-foreground',
                  )}
                >
                  {isCompleted ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      'text-xs font-semibold uppercase tracking-wide leading-snug',
                      isCompleted && 'text-foreground',
                      isCurrent && 'text-primary',
                      isUpcoming && 'text-muted-foreground',
                    )}
                  >
                    {t(PAYROLL_STATUS_KEYS[step.status])}
                  </p>
                  <p className="text-xs leading-snug text-muted-foreground">{t(step.descriptionKey)}</p>
                </div>
              </li>
            )
          })}
        </ol>
      </nav>

      {hint ? (
        <div
          role="status"
          className={cn(
            'flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs',
            isFinalized
              ? 'border-success/35 bg-success/10 text-foreground'
              : 'border-primary/25 bg-primary/5 text-foreground',
          )}
        >
          <Info
            className={cn(
              'mt-0.5 h-4 w-4 shrink-0',
              isFinalized ? 'text-success' : 'text-primary',
            )}
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <span className="font-semibold">{t('stepper.nextStep')}:</span> {hint}
          </p>
        </div>
      ) : null}
    </div>
  )
}
