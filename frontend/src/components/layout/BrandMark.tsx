import { cn } from '@/lib/utils'

export interface BrandMarkProps {
  className?: string
}

/** logo + wordmark; brand name stays literal in both locales */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2', className)}>
      {/* navy ring has low contrast on dark surfaces, so dark mode gets a light tile */}
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md dark:bg-foreground">
        <img
          src="/images/logo/nakama-mark.png"
          alt=""
          width={28}
          height={28}
          className="size-6 object-contain"
          draggable={false}
        />
      </span>
      <span className="truncate text-sm font-semibold tracking-tight text-foreground">
        Nakama HRIS
      </span>
    </span>
  )
}
