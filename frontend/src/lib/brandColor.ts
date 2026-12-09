const HEX_COLOR_REGEX = /^#[0-9A-Fa-f]{6}$/

export function normalizeHexColor(value: string | null | undefined): string | null {
  if (!value) {
    return null
  }
  const trimmed = value.trim()
  if (!HEX_COLOR_REGEX.test(trimmed)) {
    return null
  }
  return trimmed.toUpperCase()
}

function linearizeChannel(channelByte: number): number {
  const srgb = channelByte / 255
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
}

/**
 * Picks dark slate or pure white foreground text based on WCAG relative luminance
 * so custom brand accent buttons and badges remain readable.
 */
export function getAccessibleContrastColor(hex: string): '#FFFFFF' | '#0F172A' {
  const r = linearizeChannel(Number.parseInt(hex.slice(1, 3), 16))
  const g = linearizeChannel(Number.parseInt(hex.slice(3, 5), 16))
  const b = linearizeChannel(Number.parseInt(hex.slice(5, 7), 16))
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.179 ? '#0F172A' : '#FFFFFF'
}
