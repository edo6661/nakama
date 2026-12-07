export type FilePreviewKind = 'image' | 'pdf' | 'unsupported'

const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.bmp',
  '.avif',
])

function stripUrlSuffix(value: string): string {
  return value.trim().split('#')[0].split('?')[0]
}

export function getFileExtension(nameOrUrl?: string | null): string {
  if (!nameOrUrl) {
    return ''
  }
  const clean = stripUrlSuffix(nameOrUrl)
  if (!clean || clean.startsWith('blob:') || clean.startsWith('data:')) {
    return ''
  }
  const lastSegment = clean.split('/').pop() ?? clean
  const dotIndex = lastSegment.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === lastSegment.length - 1) {
    return ''
  }
  return lastSegment.slice(dotIndex).toLowerCase()
}

export function getDisplayFileName(nameOrUrl?: string | null, fallback = 'document'): string {
  if (!nameOrUrl) {
    return fallback
  }
  const clean = stripUrlSuffix(nameOrUrl)
  if (!clean || clean.startsWith('blob:') || clean.startsWith('data:')) {
    return fallback
  }
  const lastSegment = clean.split('/').pop() ?? ''
  if (!lastSegment) {
    return fallback
  }
  try {
    return decodeURIComponent(lastSegment)
  } catch {
    return lastSegment
  }
}

export function getFilePreviewKind(
  nameOrUrl?: string | null,
  mimeType?: string | null,
): FilePreviewKind {
  const normalizedMime = (mimeType ?? '').trim().toLowerCase().split(';')[0].trim()
  if (normalizedMime === 'application/pdf') {
    return 'pdf'
  }
  if (normalizedMime.startsWith('image/')) {
    return 'image'
  }
  // trust explicit non-generic mime types over filename extension
  if (normalizedMime && normalizedMime !== 'application/octet-stream') {
    return 'unsupported'
  }

  const ext = getFileExtension(nameOrUrl)
  if (ext === '.pdf') {
    return 'pdf'
  }
  if (IMAGE_EXTENSIONS.has(ext)) {
    return 'image'
  }
  return 'unsupported'
}

export function formatPreviewFileSize(bytes?: number | null): string | null {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) {
    return null
  }
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function getFileTypeLabel(
  nameOrUrl: string | null | undefined,
  mimeType: string | null | undefined,
  unknownLabel: string,
): string {
  const ext = getFileExtension(nameOrUrl)
  if (ext) {
    return ext.slice(1).toUpperCase()
  }
  const trimmedMime = mimeType?.trim()
  if (trimmedMime) {
    return trimmedMime
  }
  return unknownLabel
}
