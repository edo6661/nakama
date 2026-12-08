import { ImageOff } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { AttendanceTranslator } from '@/features/attendance/components/attendanceUtils'
import { cn } from '@/lib/utils'

type PhotoKind = 'clock-in' | 'clock-out'
type ThumbSize = 'sm' | 'lg'

// alt text is derived at render so the preview dialog follows a language switch
interface PreviewState {
  url: string
  kind: PhotoKind
}

interface AttendancePhotoThumbsProps {
  attendanceDate: string
  clockInPhotoUrl: string | null
  clockOutPhotoUrl: string | null
  className?: string
  // sm keeps table rows compact; lg is for detail panels
  size?: ThumbSize
  showLabels?: boolean
  // lets parents refetch when presigned urls expire
  onRefresh?: () => void
}

const SIZE_CLASS: Record<ThumbSize, string> = {
  sm: 'h-11 w-11',
  lg: 'h-16 w-16',
}

function photoAlt(t: AttendanceTranslator, kind: PhotoKind, attendanceDate: string): string {
  return kind === 'clock-in'
    ? t('photos.clockInAlt', { date: attendanceDate })
    : t('photos.clockOutAlt', { date: attendanceDate })
}

function PhotoThumb({
  url,
  kind,
  attendanceDate,
  size,
  label,
  failed,
  onPreview,
  onError,
  onRefresh,
}: {
  url: string | null
  kind: PhotoKind
  attendanceDate: string
  size: ThumbSize
  label: string | null
  failed: boolean
  onPreview: (preview: PreviewState) => void
  onError: (url: string) => void
  onRefresh?: () => void
}) {
  const { t } = useTranslation('attendance')
  const alt = photoAlt(t, kind, attendanceDate)
  const unavailable = t('photos.unavailable')
  const sizeClass = SIZE_CLASS[size]

  let tile: ReactNode
  if (!url) {
    tile = (
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center text-xs text-muted-foreground',
          sizeClass,
          size === 'lg' && 'rounded-md border border-dashed border-border bg-muted/30',
        )}
        aria-label={
          kind === 'clock-in'
            ? t('photos.clockInMissing', { date: attendanceDate })
            : t('photos.clockOutMissing', { date: attendanceDate })
        }
      >
        —
      </span>
    )
  } else if (failed) {
    // expired presigned url → no broken-image icon
    const failedClass = cn(
      'inline-flex shrink-0 items-center justify-center rounded-md border border-dashed border-border bg-muted/30 text-muted-foreground',
      sizeClass,
    )
    const failedIcon = <ImageOff className={size === 'lg' ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
    // compact rows have no inline refresh link, so the tile itself refetches
    tile =
      size === 'sm' && onRefresh ? (
        <button
          type="button"
          className={cn(
            failedClass,
            'cursor-pointer transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
          aria-label={unavailable}
          title={unavailable}
          onClick={onRefresh}
        >
          {failedIcon}
        </button>
      ) : (
        <span className={failedClass} role="img" aria-label={unavailable} title={unavailable}>
          {failedIcon}
        </span>
      )
  } else {
    tile = (
      <button
        type="button"
        className={cn(
          'shrink-0 overflow-hidden rounded-md border border-border bg-muted transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          sizeClass,
        )}
        onClick={() => onPreview({ url, kind })}
        aria-label={t('photos.previewAria', { alt })}
      >
        <img
          src={url}
          alt={alt}
          className="h-full w-full object-cover"
          loading="lazy"
          onError={() => onError(url)}
        />
      </button>
    )
  }

  if (!label) return tile

  return (
    <div className="flex flex-col items-start gap-1">
      {tile}
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  )
}

export function AttendancePhotoThumbs({
  attendanceDate,
  clockInPhotoUrl,
  clockOutPhotoUrl,
  className,
  size = 'sm',
  showLabels = false,
  onRefresh,
}: AttendancePhotoThumbsProps) {
  const { t } = useTranslation('attendance')
  const { t: tCommon } = useTranslation('common')
  const [preview, setPreview] = useState<PreviewState | null>(null)
  // track failed urls (not booleans) so a refetched url gets a fresh attempt
  const [failedUrls, setFailedUrls] = useState<string[]>([])
  const [previewFailed, setPreviewFailed] = useState(false)

  const markFailed = (url: string) => {
    setFailedUrls((prev) => (prev.includes(url) ? prev : [...prev, url]))
  }
  const isFailed = (url: string | null) => Boolean(url && failedUrls.includes(url))
  const anyFailed = isFailed(clockInPhotoUrl) || isFailed(clockOutPhotoUrl)

  return (
    <>
      <div className={cn('flex flex-col gap-1.5', className)}>
        <div className={cn('flex gap-1.5', size === 'lg' ? 'items-start gap-3' : 'items-center')}>
          <PhotoThumb
            url={clockInPhotoUrl}
            kind="clock-in"
            attendanceDate={attendanceDate}
            size={size}
            label={showLabels ? t('photos.clockInLabel') : null}
            failed={isFailed(clockInPhotoUrl)}
            onPreview={(next) => {
              setPreviewFailed(false)
              setPreview(next)
            }}
            onError={markFailed}
            onRefresh={onRefresh}
          />
          <PhotoThumb
            url={clockOutPhotoUrl}
            kind="clock-out"
            attendanceDate={attendanceDate}
            size={size}
            label={showLabels ? t('photos.clockOutLabel') : null}
            failed={isFailed(clockOutPhotoUrl)}
            onPreview={(next) => {
              setPreviewFailed(false)
              setPreview(next)
            }}
            onError={markFailed}
            onRefresh={onRefresh}
          />
        </div>
        {size === 'lg' && anyFailed ? (
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{t('photos.unavailable')}</span>
            {onRefresh ? (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 text-xs"
                onClick={onRefresh}
              >
                {tCommon('actions.refresh')}
              </Button>
            ) : null}
          </p>
        ) : null}
      </div>

      <Dialog
        open={Boolean(preview)}
        onOpenChange={(next) => {
          if (!next) setPreview(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {preview?.kind === 'clock-out' ? t('photos.clockOutTitle') : t('photos.clockInTitle')}
            </DialogTitle>
            <DialogDescription>{attendanceDate}</DialogDescription>
          </DialogHeader>
          {preview ? (
            <div className="overflow-hidden rounded-md border border-border bg-muted">
              {previewFailed ? (
                <p className="px-3 py-10 text-center text-sm text-muted-foreground">
                  {t('photos.unavailable')}
                </p>
              ) : (
                <img
                  src={preview.url}
                  alt={photoAlt(t, preview.kind, attendanceDate)}
                  className="mx-auto max-h-[70vh] w-full object-contain"
                  onError={() => setPreviewFailed(true)}
                />
              )}
            </div>
          ) : null}
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPreview(null)}
            >
              {tCommon('actions.close')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
