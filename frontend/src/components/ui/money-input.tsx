import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ComponentProps,
  type FocusEvent,
} from 'react'

import { Input } from '@/components/ui/input'
import { formatIdrInput, parseIdrInput, sanitizeIdrDigits } from '@/lib/money'
import { cn } from '@/lib/utils'

export interface MoneyInputProps
  extends Omit<
    ComponentProps<typeof Input>,
    'value' | 'defaultValue' | 'onChange' | 'type' | 'inputMode'
  > {
  // z.coerce schemas type the form input as unknown; accept it and always emit number
  value: unknown
  onChange: (value: number) => void
}

function toNumber(value: unknown): number {
  const parsed = typeof value === 'string' ? parseIdrInput(value) : Number(value ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0
}

function formatText(digits: string): string {
  return digits === '' ? '' : formatIdrInput(Number(digits))
}

// position in formatted text after the nth digit
function caretAfterDigits(formatted: string, digitCount: number): number {
  if (digitCount <= 0) {
    return 0
  }
  let seen = 0
  for (let i = 0; i < formatted.length; i += 1) {
    if (/\d/.test(formatted[i])) {
      seen += 1
      if (seen === digitCount) {
        return i + 1
      }
    }
  }
  return formatted.length
}

export function MoneyInput({ value, onChange, onBlur, className, ref, ...props }: MoneyInputProps) {
  const numericValue = toNumber(value)
  const [text, setText] = useState(() => formatIdrInput(numericValue))
  const inputRef = useRef<HTMLInputElement | null>(null)
  const pendingCaret = useRef<number | null>(null)

  const setRefs = useCallback(
    (node: HTMLInputElement | null) => {
      inputRef.current = node
      if (typeof ref === 'function') {
        ref(node)
      } else if (ref) {
        ref.current = node
      }
    },
    [ref],
  )

  // external reset / server value: re-sync only when it differs from what the text already means
  const [prevValue, setPrevValue] = useState(numericValue)
  if (prevValue !== numericValue) {
    setPrevValue(numericValue)
    if (parseIdrInput(text) !== numericValue) {
      setText(formatIdrInput(numericValue))
    }
  }

  useLayoutEffect(() => {
    if (pendingCaret.current !== null && inputRef.current) {
      inputRef.current.setSelectionRange(pendingCaret.current, pendingCaret.current)
      pendingCaret.current = null
    }
  }, [text])

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value
    const caret = event.target.selectionStart ?? raw.length

    // leading zeros are dropped so "05" becomes "5"; count caret digits on the same basis
    const digits = sanitizeIdrDigits(raw).replace(/^0+(?=\d)/, '')
    const digitsBeforeCaret = sanitizeIdrDigits(raw.slice(0, caret))
      .replace(/^0+(?=\d)/, '')
      .slice(0, digits.length).length

    const formatted = formatText(digits)
    const nextCaret = caretAfterDigits(formatted, digitsBeforeCaret)
    if (formatted === text) {
      // rejected keystroke: no re-render, so react resets the dom value and caret after this handler
      const node = event.target
      requestAnimationFrame(() => node.setSelectionRange(nextCaret, nextCaret))
    } else {
      pendingCaret.current = nextCaret
      setText(formatted)
    }
    onChange(parseIdrInput(digits))
  }

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    // empty field settles on 0 once the user leaves it
    setText(formatIdrInput(parseIdrInput(text)))
    onBlur?.(event)
  }

  return (
    <Input
      {...props}
      ref={setRefs}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      className={cn('tabular-nums', className)}
      value={text}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  )
}
