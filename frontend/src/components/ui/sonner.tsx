import { Toaster as SonnerToaster, type ToasterProps } from 'sonner'

import { useTheme } from '@/components/layout/ThemeProvider'

export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useTheme()

  return (
    <SonnerToaster
      theme={resolvedTheme}
      closeButton
      toastOptions={{
        classNames: {
          toast: 'border border-border bg-card text-card-foreground shadow-xs rounded-lg',
          description: 'text-muted-foreground',
          actionButton: 'bg-primary text-primary-foreground',
          cancelButton: 'bg-secondary text-secondary-foreground',
          success: 'border-success/40 [&_[data-icon]]:text-success',
          error: 'border-destructive/40 [&_[data-icon]]:text-destructive-text',
          warning: 'border-warning/40 [&_[data-icon]]:text-warning',
        },
      }}
      {...props}
    />
  )
}

