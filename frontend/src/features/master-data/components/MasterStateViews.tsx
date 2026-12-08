import { AlertTriangle, Loader2, Plus, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { EmptyState, ErrorState, RowsSkeleton } from '@/components/ui/state-views'

export interface MasterDeleteDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  warningText?: string
  confirmLabel?: string
  isPending: boolean
  onConfirm: () => Promise<void> | void
}

export function MasterDeleteDialog({
  open,
  onOpenChange,
  title,
  description,
  warningText,
  confirmLabel,
  isPending,
  onConfirm,
}: MasterDeleteDialogProps) {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive-text">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {warningText ? (
          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive-text"
          >
            {warningText}
          </div>
        ) : null}

        <DialogFooter className="pt-1">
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
            onClick={() => {
              void onConfirm()
            }}
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {t('shared.deleting')}
              </>
            ) : (
              <>
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {confirmLabel ?? t('shared.deletePermanently')}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function MasterErrorState({
  title,
  message,
  onRetry,
}: {
  title: string
  message: string
  onRetry: () => void
}) {
  return <ErrorState title={title} message={message} onRetry={onRetry} />
}

export function MasterEmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  disabled = false,
}: {
  icon: ReactNode
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
  disabled?: boolean
}) {
  return (
    <EmptyState
      icon={icon}
      title={title}
      description={description}
      actionLabel={actionLabel}
      actionIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
      onAction={onAction}
      disabled={disabled}
    />
  )
}

export function MasterRowsSkeleton({ rows = 4, columns = 4 }: { rows?: number; columns?: number }) {
  return <RowsSkeleton rows={rows} columns={columns} />
}
