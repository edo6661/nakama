import type { PayrollStatus } from '@/features/payroll/types/payroll.types'

// copy lives in the payroll i18n namespace; this file only holds typed keys shared by console hints and the guide dialog

export const PAYROLL_NEXT_STEP_KEYS = {
  DRAFT: 'nextStep.draft',
  CALCULATED: 'nextStep.calculated',
  REVIEWED_BY_HC: 'nextStep.reviewedByHc',
  FINALIZED: 'nextStep.finalized',
} as const satisfies Record<PayrollStatus, string>

export const PAYROLL_GUIDE_LIFECYCLE = [
  { status: 'DRAFT', key: 'draft' },
  { status: 'CALCULATED', key: 'calculated' },
  { status: 'REVIEWED_BY_HC', key: 'reviewedByHc' },
  { status: 'FINALIZED', key: 'finalized' },
] as const satisfies ReadonlyArray<{ status: PayrollStatus; key: string }>

export const PAYROLL_GUIDE_INPUT_KEYS = [
  'salary',
  'workingDays',
  'alpha',
  'bpjs',
  'pph21',
] as const

export const PAYROLL_GUIDE_DIFFERENCE_KEYS = ['workingDays', 'attendance', 'terBrackets'] as const

export const PAYROLL_GUIDE_VISIBILITY_KEYS = ['hc', 'employee', 'admin'] as const
