import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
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
import { InlineAlert } from '@/components/ui/inline-alert'
import {
  formatOffboardingDate,
  getClearanceProgress,
} from '@/features/offboarding/components/offboardingUtils'
import { useCompleteOffboardingMutation } from '@/features/offboarding/hooks/useOffboarding'
import type { OffboardingRequest } from '@/features/offboarding/types/offboarding.types'
import { getApiErrorMessage } from '@/lib/api'

export interface CompleteOffboardingDialogProps {
  request: OffboardingRequest | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CompleteOffboardingDialog({
  request,
  open,
  onOpenChange,
}: CompleteOffboardingDialogProps) {
  const { t } = useTranslation('offboarding')
  const { t: tCommon } = useTranslation('common')
  const completeMutation = useCompleteOffboardingMutation()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setError(null)
    }
  }, [open, request?.id])

  const progress = getClearanceProgress(request?.clearance_items)
  const remaining = Math.max(0, progress.total - progress.done)

  const handleConfirm = async () => {
    if (!request) return
    setError(null)
    try {
      await completeMutation.mutateAsync(request.id)
      onOpenChange(false)
    } catch (err) {
      setError(getApiErrorMessage(err, t('errors.complete')))
    }
  }

  const isPending = completeMutation.isPending

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5" />
            <span>{t('completeDialog.title')}</span>
          </DialogTitle>
          <DialogDescription>{t('completeDialog.description')}</DialogDescription>
        </DialogHeader>

        {request ? (
          <div className="space-y-3">
            {error ? <InlineAlert variant="destructive">{error}</InlineAlert> : null}

            <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  {request.employee_name || request.employee_nik || '—'}
                </span>
                <Badge variant="outline">
                  {t('table.clearanceCount', { done: progress.done, total: progress.total })}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                {t('table.lastWorkingDay')}:{' '}
                <span className="font-medium text-foreground">
                  {formatOffboardingDate(request.last_working_day)}
                </span>
              </p>
            </div>

            {remaining > 0 ? (
              <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-foreground">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <span>
                  {t('completeDialog.incompleteWarning', {
                    remaining,
                    total: progress.total,
                  })}
                </span>
              </div>
            ) : null}

            <ul className="space-y-1.5 rounded-md border border-border bg-card p-3 text-xs text-muted-foreground">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>{t('completeDialog.consequenceDeactivate')}</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>{t('completeDialog.consequenceSessions')}</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>{t('completeDialog.consequenceHistory')}</span>
              </li>
            </ul>
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => onOpenChange(false)}
          >
            {tCommon('actions.cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={handleConfirm}
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('actions.completing')}
              </>
            ) : (
              t('completeDialog.confirm')
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
