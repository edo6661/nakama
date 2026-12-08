import type { ComponentProps } from 'react'

import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export interface IconButtonProps extends Omit<ComponentProps<typeof Button>, 'children'> {
  // tooltip text and default aria-label; icon-only buttons need an accessible name
  label: string
  icon: ComponentProps<typeof Button>['children']
  // set true for destructive row actions (reject, cancel, delete)
  destructive?: boolean
  tone?: 'default' | 'destructive' | 'success'
  // disable tooltip when rendered inside native <dialog> top layer
  showTooltip?: boolean
}

export function IconButton({
  label,
  icon,
  destructive = false,
  tone = 'default',
  showTooltip = true,
  variant = 'ghost',
  size = 'icon-sm',
  className,
  'aria-label': ariaLabel,
  ...props
}: IconButtonProps) {
  const resolvedTone = destructive ? 'destructive' : tone

  const button = (
    <Button
      variant={variant}
      size={size}
      aria-label={ariaLabel ?? label}
      className={cn(
        // 44px touch target on coarse pointers for mobile ergonomics
        'pointer-coarse:h-11 pointer-coarse:w-11',
        resolvedTone === 'destructive' &&
          'text-destructive-text hover:bg-destructive/10 hover:text-destructive-text',
        resolvedTone === 'success' && 'text-success hover:bg-success/10 hover:text-success',
        className,
      )}
      {...props}
    >
      {icon}
    </Button>
  )

  if (!showTooltip) {
    return button
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
