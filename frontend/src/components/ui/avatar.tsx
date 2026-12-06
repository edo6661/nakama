import { cva, type VariantProps } from 'class-variance-authority'
import { useState, type ComponentProps } from 'react'

import { cn } from '@/lib/utils'

const avatarVariants = cva(
  'relative inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full border border-border bg-muted font-medium text-muted-foreground',
  {
    variants: {
      size: {
        sm: 'h-8 w-8 text-xs',
        md: 'h-9 w-9 text-xs',
        lg: 'h-12 w-12 text-sm',
      },
    },
    defaultVariants: {
      size: 'md',
    },
  },
)

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0].charAt(0)
  const last = parts.length > 1 ? parts[parts.length - 1].charAt(0) : ''
  return `${first}${last}`.toUpperCase()
}

export interface AvatarProps
  extends Omit<ComponentProps<'span'>, 'children'>,
    VariantProps<typeof avatarVariants> {
  name: string
  src?: string | null
  // lets parents react when a presigned url has expired
  onImageError?: (src: string) => void
}

export function Avatar({ name, src, size, className, onImageError, ...props }: AvatarProps) {
  // track the failed url (not a boolean) so a refetched url gets a fresh attempt
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const showImage = Boolean(src) && src !== failedSrc

  return (
    <span className={cn(avatarVariants({ size }), className)} {...props}>
      {showImage && src ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => {
            setFailedSrc(src)
            onImageError?.(src)
          }}
        />
      ) : (
        <span aria-hidden="true">{getInitials(name)}</span>
      )}
    </span>
  )
}

export { avatarVariants }
