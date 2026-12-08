import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

export interface TableProps extends ComponentProps<'table'> {
  wrapperClassName?: string
  // sticky header requires a vertically bounded scroll container to take effect
  stickyHeader?: boolean
}

export function Table({ className, wrapperClassName, stickyHeader = false, ...props }: TableProps) {
  const { t } = useTranslation('common')
  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={props['aria-label'] ?? t('labels.dataTable')}
      className={cn(
        'relative w-full overflow-x-auto rounded-md border border-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        stickyHeader && 'max-h-[70dvh] overflow-y-auto',
        wrapperClassName,
      )}
    >
      <table className={cn('w-full caption-bottom text-sm', className)} {...props} />
    </div>
  )
}

export interface TableHeaderProps extends ComponentProps<'thead'> {
  sticky?: boolean
}

export function TableHeader({ className, sticky = false, ...props }: TableHeaderProps) {
  return (
    <thead
      className={cn(
        'bg-muted/50 [&_tr]:border-b',
        sticky && 'sticky top-0 z-10 bg-muted',
        className,
      )}
      {...props}
    />
  )
}

export function TableBody({ className, ...props }: ComponentProps<'tbody'>) {
  return <tbody className={cn('[&_tr:last-child]:border-0', className)} {...props} />
}

export function TableFooter({ className, ...props }: ComponentProps<'tfoot'>) {
  return (
    <tfoot
      className={cn('border-t border-border bg-muted/50 font-medium [&>tr]:last:border-b-0', className)}
      {...props}
    />
  )
}

export function TableRow({ className, ...props }: ComponentProps<'tr'>) {
  return (
    <tr
      className={cn(
        'border-b border-border transition-colors hover:bg-muted/40 data-[state=selected]:bg-muted',
        className,
      )}
      {...props}
    />
  )
}

export function TableHead({ className, scope = 'col', ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope={scope}
      className={cn(
        'h-10 px-4 text-left align-middle text-xs font-medium uppercase tracking-wider text-muted-foreground [&:has([role=checkbox])]:pr-0',
        className,
      )}
      {...props}
    />
  )
}

export function TableCell({ className, ...props }: ComponentProps<'td'>) {
  return (
    <td
      className={cn('px-4 py-3 align-middle text-foreground [&:has([role=checkbox])]:pr-0', className)}
      {...props}
    />
  )
}

export function TableCaption({ className, ...props }: ComponentProps<'caption'>) {
  return (
    <caption className={cn('mt-3 text-sm text-muted-foreground', className)} {...props} />
  )
}
