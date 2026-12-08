import { cn } from '@/lib/utils'

export interface BrandMarkProps {
  className?: string
  /** logo only, for tight spots such as the mobile top bar */
  compact?: boolean
}

/** logo + wordmark; brand name stays literal in both locales */
export function BrandMark({ className, compact = false }: BrandMarkProps) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2', className)}>
      {/* navy ring has low contrast on dark surfaces, so dark mode gets a light tile */}
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md dark:bg-foreground">
        <img
          src="/images/logo/nakama-mark.png"
          alt=""
          aria-hidden="true"
          width={24}
          height={24}
          className="size-6 object-contain"
          draggable={false}
        />
      </span>
      {compact ? null : (
        <span className="truncate text-sm font-semibold tracking-tight text-foreground">
          Nakama HRIS
        </span>
      )}
    </span>
  )
}
