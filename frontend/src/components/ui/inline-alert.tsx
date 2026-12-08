import { AlertCircle } from 'lucide-react'
import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react'

import { cn } from '@/lib/utils'

export interface InlineAlertProps extends Omit<ComponentProps<'div'>, 'title'> {
  title?: ReactNode
  variant?: 'destructive'
}

// rendered inside the dialog because native dialogs sit in the top layer and hide toasts
export function InlineAlert({
  title,
  variant = 'destructive',
  className,
  children,
  ...props
}: InlineAlertProps) {
  const ref = useRef<HTMLDivElement>(null)

  // scrollable dialogs: the alert may mount off-screen after a long form submit
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  return (
    <div
      ref={ref}
      role="alert"
      data-variant={variant}
      className={cn(
        'flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive-text',
        className,
      )}
      {...props}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 wrap-break-word">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div>{children}</div>
      </div>
    </div>
  )
}
