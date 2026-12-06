import type { PayrollStatus } from '@/features/payroll/types/payroll.types'

export interface PayrollLifecycleGuideStep {
  status: PayrollStatus
  title: string
  who: string
  what: string
  result: string
}

export interface PayrollGuideBullet {
  label: string
  detail: string
}

export interface PayrollVisibilityRule {
  role: string
  detail: string
}

// single copy source for console hints and guide dialog to keep messaging consistent and i18n-ready
export const PAYROLL_NEXT_STEP_HINTS: Record<PayrollStatus, string> = {
  DRAFT:
    'Calculate payroll. Alpha days, BPJS and PPh 21 TER are computed for every active employee.',
  CALCULATED:
    'Review the payslips, recalculate if data changed, then mark the period as reviewed.',
  REVIEWED_BY_HC:
    'Finalize to lock the period and publish PDF payslips to employees. Recalculating returns the period to Calculated.',
  FINALIZED:
    'This period is locked. Payslips are visible to employees in My Payslips.',
}

export const PAYROLL_GUIDE_COPY = {
  triggerLabel: 'How payroll works',
  nextStepBadge: 'Next step',
  finalizeDisabledHint:
    'At least one active employee payslip is required before you can finalize and publish PDFs.',
  dialogTitle: 'How Payroll Works',
  dialogDescription:
    'Monthly payroll lifecycle, calculation inputs, month-to-month differences, and role visibility rules.',
  closeLabel: 'Close',
  sections: {
    lifecycle: {
      title: '1. Four-Step Lifecycle',
      steps: [
        {
          status: 'DRAFT',
          title: 'Draft',
          who: 'HC',
          what: 'Create a monthly period (one per month and year). Only Draft periods can be deleted.',
          result: 'Period is initialized with no calculated payslips yet.',
        },
        {
          status: 'CALCULATED',
          title: 'Calculated',
          who: 'HC',
          what: 'Run Calculate Payroll (or Recalculate if salaries, attendance, or holidays changed).',
          result:
            'Computes effective working days, Alpha deductions, BPJS, PPh 21 TER, and Take-Home Pay for active employees.',
        },
        {
          status: 'REVIEWED_BY_HC',
          title: 'Reviewed by HC',
          who: 'HC',
          what: 'Inspect the period totals and individual payslips, then click Mark Reviewed by HC. Recalculating here resets the period back to Calculated.',
          result: 'Period is verified and ready to lock.',
        },
        {
          status: 'FINALIZED',
          title: 'Finalized',
          who: 'HC',
          what: 'Click Finalize & Publish PDFs (requires at least one payslip).',
          result:
            'Generates PDF payslips in Cloudflare R2, locks figures permanently, and publishes slips to My Payslips with an in-app notification.',
        },
      ] satisfies ReadonlyArray<PayrollLifecycleGuideStep>,
    },
    inputs: {
      title: '2. What Feeds the Numbers',
      items: [
        {
          label: 'Basic salary & fixed allowance',
          detail:
            'Loaded from each active employee salary profile (with join date on or before the end of the payroll month).',
        },
        {
          label: 'Effective working days',
          detail:
            'Counted from the company work week (work days per week) across the calendar month, excluding company holidays.',
        },
        {
          label: 'Alpha deductions',
          detail:
            'Each unexcused absence (ALPHA) in the month deducts basic salary divided by effective working days, capped at 100% of basic salary.',
        },
        {
          label: 'BPJS caps & employee shares',
          detail:
            'BPJS Kesehatan (1%) and BPJS Ketenagakerjaan (JHT 2% + JP 1%) apply statutory monthly wage caps to BPJS Kesehatan and JP.',
        },
        {
          label: 'PPh 21 TER (PP 58/2023)',
          detail:
            'Maps each employee PTKP status to TER Category A, B, or C and applies the matching monthly rate to taxable gross.',
        },
      ] satisfies ReadonlyArray<PayrollGuideBullet>,
      formulaPointer:
        'Open any employee row and expand "Formula details" to inspect the exact bases and rates used on that slip (older slips without a stored snapshot show a note that the tax snapshot is not available).',
    },
    differences: {
      title: '3. Why Take-Home Pay Can Differ Between Months',
      items: [
        {
          label: 'Working days change the Alpha rate',
          detail:
            'Months with more or fewer weekdays or holidays change effective working days, which changes the daily Alpha deduction even for the same Alpha count.',
        },
        {
          label: 'Attendance changes taxable gross',
          detail:
            'More or fewer Alpha days adjust the Alpha deduction and therefore alter that month’s taxable gross.',
        },
        {
          label: 'Monthly PPh 21 TER brackets',
          detail:
            'PPh 21 TER is looked up from that month’s taxable gross and PTKP status, so changes in salary, Alpha deduction, or PTKP can shift the effective TER rate.',
        },
      ] satisfies ReadonlyArray<PayrollGuideBullet>,
      formulaPointer:
        'Use "Formula details" inside the payslip breakdown dialog to compare inputs from one month to another.',
    },
    visibility: {
      title: '4. Who Can See What',
      rules: [
        {
          role: 'HC (Human Capital)',
          detail:
            'Full access to the Payroll Console (create, calculate, review, finalize, delete Draft periods, and download employee PDFs) and to their own published slips in My Payslips.',
        },
        {
          role: 'Employees & Direct Managers',
          detail:
            'Cannot access the Payroll Console and never see DRAFT, CALCULATED, or REVIEWED_BY_HC periods. They only see their own payslips in My Payslips after a period is FINALIZED.',
        },
        {
          role: 'Company Admin & Super Admin',
          detail:
            'Strictly blocked from accessing payroll periods, salary figures, and employee payslips.',
        },
      ] satisfies ReadonlyArray<PayrollVisibilityRule>,
    },
  },
} as const
