import { BookOpen, Calculator, CalendarRange, Eye, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { getPayrollStatusBadgeVariant } from '@/features/payroll/components/payrollUtils'
import {
  PAYROLL_GUIDE_DIFFERENCE_KEYS,
  PAYROLL_GUIDE_INPUT_KEYS,
  PAYROLL_GUIDE_LIFECYCLE,
  PAYROLL_GUIDE_VISIBILITY_KEYS,
} from '@/features/payroll/constants/payrollGuide'

export interface PayrollGuideDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function PayrollGuideDialog({ open, onOpenChange }: PayrollGuideDialogProps) {
  const { t } = useTranslation(['payroll', 'common'])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <div className="mb-1 flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </div>
          <DialogTitle>{t('payroll:guide.dialogTitle')}</DialogTitle>
          <DialogDescription>{t('payroll:guide.dialogDescription')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5 text-sm">
          {/* section 1: 4-step lifecycle */}
          <section className="space-y-2.5">
            <h2 className="font-semibold text-foreground">{t('payroll:guide.lifecycle.title')}</h2>
            <ol className="space-y-2">
              {PAYROLL_GUIDE_LIFECYCLE.map((step, index) => (
                <li
                  key={step.status}
                  className="rounded-lg border border-border bg-muted/30 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-background text-[11px] font-semibold text-foreground ring-1 ring-border tabular-nums">
                        {index + 1}
                      </span>
                      <span className="font-semibold text-foreground">
                        {t(`payroll:guide.lifecycle.${step.key}.title`)}
                      </span>
                      <Badge
                        variant={getPayrollStatusBadgeVariant(step.status)}
                        className="px-1.5 py-0 text-[10px]"
                      >
                        {step.status}
                      </Badge>
                    </div>
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {t('payroll:guide.actor', { who: t('common:roles.hc') })}
                    </span>
                  </div>
                  <p className="mt-1.5 text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {t('payroll:guide.actionLabel')}
                    </span>{' '}
                    {t(`payroll:guide.lifecycle.${step.key}.what`)}
                  </p>
                  <p className="mt-0.5 text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {t('payroll:guide.resultLabel')}
                    </span>{' '}
                    {t(`payroll:guide.lifecycle.${step.key}.result`)}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <Separator />

          {/* section 2: calculation inputs */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Calculator className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="font-semibold text-foreground">{t('payroll:guide.inputs.title')}</h2>
            </div>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {PAYROLL_GUIDE_INPUT_KEYS.map((key) => (
                <li key={key} className="rounded-md bg-muted/30 px-3 py-2">
                  <span className="font-semibold text-foreground">
                    {t(`payroll:guide.inputs.${key}.label`)}:
                  </span>{' '}
                  {t(`payroll:guide.inputs.${key}.detail`)}
                </li>
              ))}
            </ul>
            <p className="flex items-start gap-2 rounded-md border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>{t('payroll:guide.inputs.formulaPointer')}</span>
            </p>
          </section>

          <Separator />

          {/* section 3: why take-home differs between months */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <CalendarRange className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="font-semibold text-foreground">
                {t('payroll:guide.differences.title')}
              </h2>
            </div>
            <ul className="space-y-1.5 text-xs text-muted-foreground">
              {PAYROLL_GUIDE_DIFFERENCE_KEYS.map((key) => (
                <li key={key} className="rounded-md bg-muted/30 px-3 py-2">
                  <span className="font-semibold text-foreground">
                    {t(`payroll:guide.differences.${key}.label`)}:
                  </span>{' '}
                  {t(`payroll:guide.differences.${key}.detail`)}
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              {t('payroll:guide.differences.formulaPointer')}
            </p>
          </section>

          <Separator />

          {/* section 4: visibility rules */}
          <section className="space-y-2.5">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="font-semibold text-foreground">
                {t('payroll:guide.visibility.title')}
              </h2>
            </div>
            <div className="space-y-1.5 text-xs">
              {PAYROLL_GUIDE_VISIBILITY_KEYS.map((key) => (
                <div
                  key={key}
                  className="rounded-md border border-border bg-card px-3 py-2 text-muted-foreground"
                >
                  <span className="font-semibold text-foreground">
                    {t(`payroll:guide.visibility.${key}.role`)}:
                  </span>{' '}
                  {t(`payroll:guide.visibility.${key}.detail`)}
                </div>
              ))}
            </div>
          </section>
        </div>

        <DialogFooter className="pt-2">
          <Button type="button" onClick={() => onOpenChange(false)}>
            {t('payroll:guide.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
