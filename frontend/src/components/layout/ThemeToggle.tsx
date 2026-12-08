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

export interface ThemeToggleProps {
  /** collapse into a single cycle button below sm so narrow mobile headers keep room */
  compactMobile?: boolean
}

export function ThemeToggle({ compactMobile = false }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme()
  const { t } = useTranslation('shell')

  const currentIndex = THEME_OPTIONS.findIndex((option) => option.value === theme)
  const activeOption = THEME_OPTIONS[currentIndex >= 0 ? currentIndex : 0]
  const nextOption = THEME_OPTIONS[(currentIndex + 1) % THEME_OPTIONS.length]
  const ActiveIcon = activeOption.icon

  return (
    <>
      {compactMobile ? (
        <button
          type="button"
          aria-label={t('theme.cycle', { theme: t(activeOption.labelKey) })}
          title={t(activeOption.labelKey)}
          onClick={() => setTheme(nextOption.value)}
          className="inline-flex h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded-md border border-border bg-muted/60 text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer sm:hidden"
        >
          <ActiveIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}

      <div
        role="group"
        aria-label={t('theme.group')}
        className={cn(
          'inline-flex h-9 pointer-coarse:h-auto items-center rounded-md border border-border bg-muted/60 p-0.5',
          compactMobile && 'hidden sm:inline-flex',
        )}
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
                'inline-flex h-full w-8 pointer-coarse:h-11 pointer-coarse:w-11 items-center justify-center rounded-sm text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                isActive && 'bg-background text-foreground shadow-xs',
                !isActive && 'hover:text-foreground',
              )}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )
        })}
      </div>
    </>
  )
}
