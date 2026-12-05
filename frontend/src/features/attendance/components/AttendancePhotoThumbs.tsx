import { useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

type PhotoKind = 'clock-in' | 'clock-out'

interface PreviewState {
  url: string
  kind: PhotoKind
  alt: string
}

interface AttendancePhotoThumbsProps {
  attendanceDate: string
  clockInPhotoUrl: string | null
  clockOutPhotoUrl: string | null
  className?: string
}

function photoAlt(kind: PhotoKind, attendanceDate: string): string {
  const label = kind === 'clock-in' ? 'Clock-in' : 'Clock-out'
  return `${label} selfie for ${attendanceDate}`
}

function PhotoThumb({
  url,
  kind,
  attendanceDate,
  onPreview,
}: {
  url: string | null
  kind: PhotoKind
  attendanceDate: string
  onPreview: (preview: PreviewState) => void
}) {
  const alt = photoAlt(kind, attendanceDate)

  if (!url) {
    return (
      <span
        className="inline-flex h-9 w-9 items-center justify-center text-xs text-muted-foreground"
        aria-label={`No ${kind === 'clock-in' ? 'clock-in' : 'clock-out'} selfie for ${attendanceDate}`}
      >
        —
      </span>
    )
  }

  return (
    <button
      type="button"
      className="h-9 w-9 shrink-0 overflow-hidden rounded-md border border-border bg-muted transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => onPreview({ url, kind, alt })}
      aria-label={`Preview ${alt}`}
    >
      <img src={url} alt={alt} className="h-full w-full object-cover" loading="lazy" />
    </button>
  )
}

export function AttendancePhotoThumbs({
  attendanceDate,
  clockInPhotoUrl,
  clockOutPhotoUrl,
  className,
}: AttendancePhotoThumbsProps) {
  const [preview, setPreview] = useState<PreviewState | null>(null)

  return (
    <>
      <div className={cn('flex items-center gap-1.5', className)}>
        <PhotoThumb
          url={clockInPhotoUrl}
          kind="clock-in"
          attendanceDate={attendanceDate}
          onPreview={setPreview}
        />
        <PhotoThumb
          url={clockOutPhotoUrl}
          kind="clock-out"
          attendanceDate={attendanceDate}
          onPreview={setPreview}
        />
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
              {preview?.kind === 'clock-out' ? 'Clock-out selfie' : 'Clock-in selfie'}
            </DialogTitle>
            <DialogDescription>{attendanceDate}</DialogDescription>
          </DialogHeader>
          {preview ? (
            <div className="overflow-hidden rounded-md border border-border bg-muted">
              <img
                src={preview.url}
                alt={preview.alt}
                className="mx-auto max-h-[70vh] w-full object-contain"
              />
            </div>
          ) : null}
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPreview(null)}
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
