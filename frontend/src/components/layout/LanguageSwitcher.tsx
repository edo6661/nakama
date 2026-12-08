import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { changeAppLanguage, getActiveLanguage, type AppLanguage } from '@/i18n'
import { cn } from '@/lib/utils'

const LANGUAGE_OPTIONS: ReadonlyArray<{
  value: AppLanguage
  shortKey: 'language.enShort' | 'language.idShort'
  nameKey: 'language.en' | 'language.id'
}> = [
  { value: 'en', shortKey: 'language.enShort', nameKey: 'language.en' },
  { value: 'id', shortKey: 'language.idShort', nameKey: 'language.id' },
]

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation('common')
  const [isChanging, setIsChanging] = useState(false)

  const currentLanguage = getActiveLanguage()
  // read i18n.resolvedLanguage so typescript sees active subscription to language updates
  const activeLanguage: AppLanguage =
    i18n.resolvedLanguage === 'id' ? 'id' : currentLanguage

  const handleSelect = async (nextLanguage: AppLanguage) => {
    if (nextLanguage === activeLanguage || isChanging) {
      return
    }
    setIsChanging(true)
    try {
      await changeAppLanguage(nextLanguage)
    } finally {
      setIsChanging(false)
    }
  }

  return (
    <div
      role="group"
      aria-label={t('language.switchLabel')}
      aria-busy={isChanging}
      className="inline-flex h-9 pointer-coarse:h-auto items-center rounded-md border border-border bg-muted/60 p-0.5"
    >
      {LANGUAGE_OPTIONS.map((option) => {
        const isActive = activeLanguage === option.value
        const fullName = t(option.nameKey)
        const shortLabel = t(option.shortKey)

        return (
          <button
            key={option.value}
            type="button"
            aria-label={fullName}
            aria-pressed={isActive}
            title={fullName}
            disabled={isChanging}
            onClick={() => {
              void handleSelect(option.value)
            }}
            className={cn(
              'inline-flex h-full pointer-coarse:h-11 pointer-coarse:min-w-11 items-center justify-center rounded-sm px-2.5 text-xs font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:cursor-wait',
              isActive && 'bg-background text-foreground shadow-xs',
              !isActive && 'hover:text-foreground',
            )}
          >
            {shortLabel}
          </button>
        )
      })}
    </div>
  )
}
