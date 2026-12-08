import { AlertCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, type ButtonProps } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export interface EmptyStateProps {
  icon: ReactNode
  title: string
  description: string
  actionLabel?: string
  actionIcon?: ReactNode
  actionVariant?: ButtonProps['variant']
  onAction?: () => void
  disabled?: boolean
  className?: string
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionIcon,
  actionVariant = 'default',
  onAction,
  disabled = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-6 py-12 text-center',
        className,
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        {icon}
      </div>
      <div className="max-w-md space-y-1">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="text-pretty text-xs text-muted-foreground">{description}</p>
      </div>
      {actionLabel && onAction ? (
        <Button variant={actionVariant} size="sm" onClick={onAction} disabled={disabled}>
          {actionIcon}
          {actionLabel}
        </Button>
      ) : null}
    </div>
  )
}

export interface ErrorStateProps {
  title: string
  message: string
  onRetry?: () => void
  retryLabel?: string
  className?: string
}

export function ErrorState({ title, message, onRetry, retryLabel, className }: ErrorStateProps) {
  const { t } = useTranslation('common')

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-6 py-10 text-center',
        className,
      )}
    >
      <AlertCircle className="h-8 w-8 text-destructive-text" aria-hidden="true" />
      <div className="max-w-md space-y-1">
        <p className="text-sm font-semibold text-destructive-text">{title}</p>
        <p className="text-pretty text-xs text-muted-foreground">{message}</p>
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {retryLabel ?? t('actions.tryAgain')}
        </Button>
      ) : null}
    </div>
  )
}

export function RowsSkeleton({ rows = 4, columns = 4 }: { rows?: number; columns?: number }) {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4" aria-busy="true">
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <div
          key={rowIdx}
          className="grid gap-4"
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: columns }).map((__, colIdx) => (
            <Skeleton key={colIdx} className="h-5 w-full" />
          ))}
        </div>
      ))}
    </div>
  )
}
