import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

export interface ReasonTextProps {
  text?: string | null
  label?: string
  className?: string
}

// short notes fit two lines; only longer ones need the expand toggle
const EXPAND_THRESHOLD = 90

// null-safe: old and approved rows have no note, so nothing renders
export function ReasonText({ text, label, className }: ReasonTextProps) {
  const { t } = useTranslation('common')
  const [expanded, setExpanded] = useState(false)
  const value = text?.trim()

  if (!value) {
    return null
  }

  const isLong = value.length > EXPAND_THRESHOLD

  return (
    <div className={cn('max-w-56 text-xs text-muted-foreground', className)}>
      <p
        title={value}
        className={cn('wrap-break-word whitespace-normal', !expanded && 'line-clamp-2')}
      >
        <span className="font-medium text-foreground">{label ?? t('labels.reason')}:</span> {value}
      </p>
      {isLong ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-0.5 inline-flex min-h-7 cursor-pointer items-center py-0.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          {expanded ? t('labels.showLess') : t('labels.showMore')}
        </button>
      ) : null}
    </div>
  )
}
