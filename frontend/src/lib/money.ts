// id-ID grouping without currency style — ui shows 12.000.000, not Rp12.000.000
const idrNumberFormatter = new Intl.NumberFormat('id-ID', {
  maximumFractionDigits: 0,
})

export function formatIDR(amount: number | null | undefined): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0
  return idrNumberFormatter.format(safe)
}

// 12 digits keeps values far below float precision limits and above any realistic salary
export const IDR_INPUT_MAX_DIGITS = 12

/** digits only, capped; idr is whole rupiah so signs, decimals and letters are dropped */
export function sanitizeIdrDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, IDR_INPUT_MAX_DIGITS)
}

/** input text -> number; empty commits 0 so the form value is never NaN */
export function parseIdrInput(raw: string): number {
  const digits = sanitizeIdrDigits(raw)
  return digits === '' ? 0 : Number(digits)
}

/** number -> grouped digits for input display (12.000.000, no Rp) */
export function formatIdrInput(amount: number | null | undefined): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? Math.max(0, Math.trunc(amount)) : 0
  return formatIDR(safe)
}

/** abbreviated axis/tooltip labels (1.2B / 12M / 500K) without Rp */
export function formatCompactIDR(amount: number | null | undefined): string {
  const safe = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0
  const abs = Math.abs(safe)
  const sign = safe < 0 ? '-' : ''

  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(1)}B`
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(0)}M`
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(0)}K`
  }
  return formatIDR(safe)
}
