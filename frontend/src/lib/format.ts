import { getActiveLanguage, type AppLanguage } from '@/i18n'

export const WIB_TIME_ZONE = 'Asia/Jakarta' as const

// en-GB keeps DD MMM YYYY day-first order and 24-hour time aligned with id-ID and WIB
export type EnglishLocale = 'en-GB' | 'en-US'
export type IntlLocale = EnglishLocale | 'id-ID'

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_MS = 24 * 60 * 60 * 1000

// en-US is only kept where legacy screens already rendered "Dec 6, 2026"; indonesian is always id-ID
export function getIntlLocale(
  language: AppLanguage = getActiveLanguage(),
  englishLocale: EnglishLocale = 'en-GB',
): IntlLocale {
  return language === 'id' ? 'id-ID' : englishLocale
}

export function parseDateValue(value: string | Date | null | undefined): Date | null {
  if (!value) {
    return null
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  const trimmed = value.trim()
  if (!trimmed) {
    return null
  }

  // anchor date-only strings at midnight WIB so western browser timezones never shift the day
  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed)
  if (dateOnlyMatch) {
    const [, y, m, d] = dateOnlyMatch
    const anchored = new Date(`${y}-${m}-${d}T00:00:00+07:00`)
    return Number.isNaN(anchored.getTime()) ? null : anchored
  }

  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export interface FormatDateOptions {
  weekday?: Intl.DateTimeFormatOptions['weekday']
  day?: Intl.DateTimeFormatOptions['day']
  month?: Intl.DateTimeFormatOptions['month']
  year?: Intl.DateTimeFormatOptions['year']
  fallback?: string
  language?: AppLanguage
  englishLocale?: EnglishLocale
}

export function formatDate(
  value: string | Date | null | undefined,
  options: FormatDateOptions = {},
): string {
  const {
    weekday,
    day = '2-digit',
    month = 'short',
    year = 'numeric',
    fallback = '—',
    language,
    englishLocale,
  } = options

  const date = parseDateValue(value)
  if (!date) {
    return fallback
  }

  const locale = getIntlLocale(language, englishLocale)
  return new Intl.DateTimeFormat(locale, {
    timeZone: WIB_TIME_ZONE,
    weekday,
    day,
    month,
    year,
  }).format(date)
}

export interface FormatTimeOptions {
  withSeconds?: boolean
  includeZone?: boolean
  fallback?: string
  language?: AppLanguage
}

export function formatTime(
  value: string | Date | null | undefined,
  options: FormatTimeOptions = {},
): string {
  const {
    withSeconds = false,
    includeZone = false,
    fallback = '—',
    language,
  } = options

  const date = parseDateValue(value)
  if (!date) {
    return fallback
  }

  const locale = getIntlLocale(language)
  const formatted = new Intl.DateTimeFormat(locale, {
    timeZone: WIB_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined,
    hourCycle: 'h23',
  }).format(date)

  return includeZone ? `${formatted} WIB` : formatted
}

export interface FormatDateTimeOptions {
  withSeconds?: boolean
  includeZone?: boolean
  day?: Intl.DateTimeFormatOptions['day']
  month?: Intl.DateTimeFormatOptions['month']
  year?: Intl.DateTimeFormatOptions['year']
  fallback?: string
  language?: AppLanguage
  englishLocale?: EnglishLocale
}

export function formatDateTime(
  value: string | Date | null | undefined,
  options: FormatDateTimeOptions = {},
): string {
  const {
    withSeconds = false,
    includeZone = false,
    day = '2-digit',
    month = 'short',
    year = 'numeric',
    fallback = '—',
    language,
    englishLocale,
  } = options

  const date = parseDateValue(value)
  if (!date) {
    return fallback
  }

  const locale = getIntlLocale(language, englishLocale)
  const formatted = new Intl.DateTimeFormat(locale, {
    timeZone: WIB_TIME_ZONE,
    year,
    month,
    day,
    hour: '2-digit',
    minute: '2-digit',
    second: withSeconds ? '2-digit' : undefined,
    hourCycle: 'h23',
  }).format(date)

  return includeZone ? `${formatted} WIB` : formatted
}

export interface FormatMonthYearOptions {
  month?: 'long' | 'short'
  fallback?: string
  language?: AppLanguage
}

export function formatMonthYear(
  month: number | undefined,
  year: number | undefined,
  options?: FormatMonthYearOptions,
): string
export function formatMonthYear(
  value: string | Date | null | undefined,
  options?: FormatMonthYearOptions,
): string
export function formatMonthYear(
  monthOrValue: number | string | Date | null | undefined,
  yearOrOptions?: number | FormatMonthYearOptions,
  maybeOptions?: FormatMonthYearOptions,
): string {
  let date: Date | null = null
  let options: FormatMonthYearOptions = {}

  if (typeof monthOrValue === 'number') {
    const year = typeof yearOrOptions === 'number' ? yearOrOptions : undefined
    options = maybeOptions ?? {}
    if (monthOrValue >= 1 && monthOrValue <= 12 && year && year > 0) {
      date = new Date(Date.UTC(year, monthOrValue - 1, 15))
    }
  } else {
    options = typeof yearOrOptions === 'object' && yearOrOptions !== null ? yearOrOptions : {}
    if (monthOrValue !== undefined && monthOrValue !== null) {
      date = parseDateValue(monthOrValue)
    }
  }

  const { month = 'long', fallback = '—', language } = options
  if (!date) {
    return fallback
  }

  const locale = getIntlLocale(language)
  return new Intl.DateTimeFormat(locale, {
    timeZone: WIB_TIME_ZONE,
    month,
    year: 'numeric',
  }).format(date)
}

export function formatMonthName(
  month: number,
  width: 'long' | 'short' = 'long',
  language?: AppLanguage,
): string {
  if (month < 1 || month > 12) {
    return ''
  }
  const locale = getIntlLocale(language)
  return new Intl.DateTimeFormat(locale, {
    timeZone: WIB_TIME_ZONE,
    month: width,
  }).format(new Date(Date.UTC(2026, month - 1, 15)))
}

// monday-first to match the attendance calendar grid; 2026-01-05 is a monday
export function getWeekdayLabels(
  width: 'long' | 'short' | 'narrow' = 'short',
  language?: AppLanguage,
): string[] {
  const formatter = new Intl.DateTimeFormat(getIntlLocale(language), {
    timeZone: WIB_TIME_ZONE,
    weekday: width,
  })
  return Array.from({ length: 7 }, (_, index) =>
    formatter.format(new Date(Date.UTC(2026, 0, 5 + index, 12))),
  )
}

export function getMonthOptions(language?: AppLanguage): Array<{ value: number; label: string }> {
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1
    return {
      value: month,
      label: formatMonthName(month, 'long', language),
    }
  })
}

export function toWibIsoDateString(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: WIB_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026'
  const month = parts.find((p) => p.type === 'month')?.value ?? '01'
  const day = parts.find((p) => p.type === 'day')?.value ?? '01'
  return `${year}-${month}-${day}`
}

// calendar-day difference in WIB (target minus base); negative means the target is in the past
export function getWibDayDiff(target: Date, base: Date = new Date()): number {
  const baseMs = Date.parse(`${toWibIsoDateString(base)}T00:00:00Z`)
  const targetMs = Date.parse(`${toWibIsoDateString(target)}T00:00:00Z`)
  return Math.round((targetMs - baseMs) / DAY_MS)
}

export function formatRelativeDays(
  days: number,
  numeric: Intl.RelativeTimeFormatOptions['numeric'] = 'auto',
  language?: AppLanguage,
): string {
  return new Intl.RelativeTimeFormat(getIntlLocale(language), { numeric }).format(days, 'day')
}

export interface FormatRelativeOptions {
  now?: Date
  mode?: 'auto' | 'day'
  numeric?: Intl.RelativeTimeFormatOptions['numeric']
  fallback?: string
  language?: AppLanguage
}

export function formatRelative(
  value: string | Date | null | undefined,
  options: FormatRelativeOptions = {},
): string {
  const {
    now = new Date(),
    mode = 'auto',
    numeric = 'auto',
    fallback = '—',
    language,
  } = options

  const target = parseDateValue(value)
  if (!target) {
    return fallback
  }

  const locale = getIntlLocale(language)
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric })

  if (mode === 'day') {
    const diffDays = getWibDayDiff(target, now)
    if (Math.abs(diffDays) < 30) {
      return rtf.format(diffDays, 'day')
    }
    return formatDate(target, { fallback, language })
  }

  const diffSeconds = Math.round((target.getTime() - now.getTime()) / 1000)
  const absSeconds = Math.abs(diffSeconds)

  if (absSeconds < 60) {
    return rtf.format(0, 'second')
  }
  const diffMinutes = Math.round(diffSeconds / 60)
  if (Math.abs(diffMinutes) < 60) {
    return rtf.format(diffMinutes, 'minute')
  }
  const diffHours = Math.round(diffMinutes / 60)
  if (Math.abs(diffHours) < 24) {
    return rtf.format(diffHours, 'hour')
  }
  const diffDays = Math.round(diffHours / 24)
  if (Math.abs(diffDays) < 7) {
    return rtf.format(diffDays, 'day')
  }
  return formatDate(target, { fallback, language })
}

export function formatNumber(
  value: number | null | undefined,
  options?: Intl.NumberFormatOptions,
  language?: AppLanguage,
): string {
  const safe = typeof value === 'number' && Number.isFinite(value) ? value : 0
  return new Intl.NumberFormat(getIntlLocale(language), options).format(safe)
}
