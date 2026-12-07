import { Monitor, Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useTheme, type ThemePreference } from '@/components/layout/ThemeProvider'
import { cn } from '@/lib/utils'

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference
  labelKey: 'theme.light' | 'theme.dark' | 'theme.system'
  icon: typeof Sun
}> = [
  { value: 'light', labelKey: 'theme.light', icon: Sun },
  { value: 'dark', labelKey: 'theme.dark', icon: Moon },
  { value: 'system', labelKey: 'theme.system', icon: Monitor },
]

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const { t } = useTranslation('shell')

  return (
    <div
      role="group"
      aria-label={t('theme.group')}
      className="inline-flex items-center rounded-md border border-border bg-muted/60 p-0.5"
    >
      {THEME_OPTIONS.map((option) => {
        const Icon = option.icon
        const isActive = theme === option.value

        return (
          <button
            key={option.value}
            type="button"
            aria-label={t(option.labelKey)}
            aria-pressed={isActive}
            title={t(option.labelKey)}
            onClick={() => setTheme(option.value)}
            className={cn(
              'inline-flex h-7 w-7 pointer-coarse:h-9 pointer-coarse:w-9 items-center justify-center rounded-sm text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
              isActive && 'bg-background text-foreground shadow-xs',
              !isActive && 'hover:text-foreground',
            )}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )
      })}
    </div>
  )
}
