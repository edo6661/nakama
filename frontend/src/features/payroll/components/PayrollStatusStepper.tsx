import { Calculator, Check, ClipboardCheck, FileEdit, Lock } from 'lucide-react'

import type { PayrollStatus } from '@/features/payroll/types/payroll.types'
import { cn } from '@/lib/utils'

interface StepDefinition {
  status: PayrollStatus
  label: string
  description: string
  icon: typeof FileEdit
}

const PAYROLL_STEPS: ReadonlyArray<StepDefinition> = [
  {
    status: 'DRAFT',
    label: 'Draft',
    description: 'Period initialized',
    icon: FileEdit,
  },
  {
    status: 'CALCULATED',
    label: 'Calculated',
    description: 'Alpha, BPJS & TER computed',
    icon: Calculator,
  },
  {
    status: 'REVIEWED_BY_HC',
    label: 'Reviewed by HC',
    description: 'Verified & ready to lock',
    icon: ClipboardCheck,
  },
  {
    status: 'FINALIZED',
    label: 'Finalized',
    description: 'Locked & PDFs published',
    icon: Lock,
  },
]

const STATUS_INDEX: Record<PayrollStatus, number> = {
  DRAFT: 0,
  CALCULATED: 1,
  REVIEWED_BY_HC: 2,
  FINALIZED: 3,
}

export interface PayrollStatusStepperProps {
  status: PayrollStatus
  className?: string
}

export function PayrollStatusStepper({ status, className }: PayrollStatusStepperProps) {
  const currentIndex = STATUS_INDEX[status] ?? 0
  const isFinalized = status === 'FINALIZED'

  return (
    <nav aria-label="Payroll lifecycle progress" className={cn('w-full', className)}>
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
                    'truncate text-xs font-semibold uppercase tracking-wide',
                    isCompleted && 'text-foreground',
                    isCurrent && 'text-primary',
                    isUpcoming && 'text-muted-foreground',
                  )}
                >
                  {step.label}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">{step.description}</p>
              </div>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
