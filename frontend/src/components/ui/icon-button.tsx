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
}

export function IconButton({
  label,
  icon,
  destructive = false,
  variant = 'ghost',
  size = 'icon-sm',
  className,
  'aria-label': ariaLabel,
  ...props
}: IconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={variant}
          size={size}
          aria-label={ariaLabel ?? label}
          className={cn(
            // 36px touch target on coarse pointers
            'pointer-coarse:h-9 pointer-coarse:w-9',
            destructive && 'text-destructive hover:bg-destructive/10 hover:text-destructive',
            className,
          )}
          {...props}
        >
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
