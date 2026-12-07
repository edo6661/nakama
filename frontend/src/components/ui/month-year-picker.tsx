import { useTranslation } from 'react-i18next'

import { Select } from '@/components/ui/select'
import { buildYearOptions } from '@/components/ui/year-picker'
import { getMonthOptions } from '@/lib/format'
import { cn } from '@/lib/utils'

interface ParsedMonthYear {
  year: string
  month: string
}

// accepts YYYY-MM and bare YYYY (ai extraction emits both); anything else is legacy text
function parseMonthYear(value: string): ParsedMonthYear | null {
  const full = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value)
  if (full) {
    return { year: full[1], month: String(Number(full[2])) }
  }
  const yearOnly = /^(\d{4})$/.exec(value)
  if (yearOnly) {
    return { year: yearOnly[1], month: '' }
  }
  return null
}

function formatMonthYear(year: string, month: string): string {
  if (!year) {
    return ''
  }
  return month ? `${year}-${month.padStart(2, '0')}` : year
}

export interface MonthYearPickerProps {
  value: string
  onChange: (value: string) => void
  monthPlaceholder: string
  yearPlaceholder: string
  'aria-label'?: string
  disabled?: boolean
  className?: string
}

export function MonthYearPicker({
  value,
  onChange,
  monthPlaceholder,
  yearPlaceholder,
  disabled,
  className,
  'aria-label': ariaLabel,
}: MonthYearPickerProps) {
  // subscribe so month names follow the active language
  useTranslation()
  const trimmed = value.trim()
  const parsed = parseMonthYear(trimmed)
  const legacy = trimmed !== '' && parsed === null
  const year = parsed?.year ?? (legacy ? trimmed : '')
  const month = parsed?.month ?? ''
  const monthOptions = getMonthOptions()
  const yearOptions = buildYearOptions(year)

  const handleMonth = (next: string) => {
    // picking a month first assumes the current year so the value stays valid
    const baseYear = parsed ? parsed.year : String(new Date().getFullYear())
    onChange(formatMonthYear(baseYear, next))
  }

  const handleYear = (next: string) => {
    if (legacy && next === trimmed) {
      return
    }
    onChange(formatMonthYear(next, next ? month : ''))
  }

  return (
    <div className={cn('grid grid-cols-2 gap-2', className)} role="group" aria-label={ariaLabel}>
      <Select
        value={month}
        disabled={disabled}
        aria-label={ariaLabel ? `${ariaLabel} ${monthPlaceholder}` : monthPlaceholder}
        onChange={(event) => handleMonth(event.target.value)}
      >
        <option value="">{monthPlaceholder}</option>
        {monthOptions.map((option) => (
          <option key={option.value} value={String(option.value)}>
            {option.label}
          </option>
        ))}
      </Select>
      <Select
        value={year}
        disabled={disabled}
        aria-label={ariaLabel ? `${ariaLabel} ${yearPlaceholder}` : yearPlaceholder}
        onChange={(event) => handleYear(event.target.value)}
      >
        <option value="">{yearPlaceholder}</option>
        {yearOptions.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </Select>
    </div>
  )
}
