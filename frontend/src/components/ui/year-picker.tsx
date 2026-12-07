import { Select } from '@/components/ui/select'

const MIN_YEAR = 1960
const FUTURE_YEARS = 5

// wire format stays a plain "YYYY" string so api/db/ai contracts are untouched
export function buildYearOptions(preserved?: string): string[] {
  const top = new Date().getFullYear() + FUTURE_YEARS
  const years: string[] = []
  for (let year = top; year >= MIN_YEAR; year -= 1) {
    years.push(String(year))
  }
  // legacy or ai-typed values outside the range are kept visible instead of dropped
  if (preserved && !years.includes(preserved)) {
    years.unshift(preserved)
  }
  return years
}

export interface YearPickerProps {
  value: string
  onChange: (value: string) => void
  placeholder: string
  'aria-label'?: string
  id?: string
  disabled?: boolean
  invalid?: boolean
  className?: string
}

export function YearPicker({
  value,
  onChange,
  placeholder,
  disabled,
  invalid,
  className,
  id,
  'aria-label': ariaLabel,
}: YearPickerProps) {
  const options = buildYearOptions(value)
  return (
    <Select
      id={id}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel ?? placeholder}
      aria-invalid={invalid || undefined}
      className={className}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{placeholder}</option>
      {options.map((year) => (
        <option key={year} value={year}>
          {year}
        </option>
      ))}
    </Select>
  )
}
