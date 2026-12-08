import { Download, ExternalLink, FileText, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, buttonVariants } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Skeleton } from '@/components/ui/skeleton'
import {
  formatPreviewFileSize,
  getDisplayFileName,
  getFilePreviewKind,
  getFileTypeLabel,
} from '@/lib/filePreview'
import { cn, openExternalUrl } from '@/lib/utils'

export interface FilePreviewDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  file?: File | null
  url?: string | null
  fileName?: string | null
  mimeType?: string | null
  isLoading?: boolean
  errorMessage?: string | null
  onRetry?: () => void
}

export function FilePreviewDialog({
  open,
  onOpenChange,
  title,
  description,
  file = null,
  url = null,
  fileName = null,
  mimeType = null,
  isLoading = false,
  errorMessage = null,
  onRetry,
}: FilePreviewDialogProps) {
  const { t } = useTranslation('common')
  const [objectUrlEntry, setObjectUrlEntry] = useState<{ file: File; url: string } | null>(null)
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !file) {
      return
    }
    const nextUrl = URL.createObjectURL(file)
    let cancelled = false
    queueMicrotask(() => {
      if (!cancelled) {
        setObjectUrlEntry({ file, url: nextUrl })
      }
    })
    return () => {
      cancelled = true
      // revoke object url on close, file change, or unmount to prevent memory leaks
      URL.revokeObjectURL(nextUrl)
      setObjectUrlEntry((prev) => (prev?.url === nextUrl ? null : prev))
    }
  }, [open, file])

  const objectUrl = open && file && objectUrlEntry?.file === file ? objectUrlEntry.url : null
  const isPreparingLocalUrl = Boolean(open && file && !objectUrl)
  const resolvedUrl = file ? objectUrl : (url ?? null)
  const displayName = file?.name || fileName || getDisplayFileName(url, t('file.document'))
  const resolvedMime = file?.type || mimeType || null
  const formattedSize = formatPreviewFileSize(file?.size)
  const typeLabel = getFileTypeLabel(
    file ? file.name : (fileName ?? url),
    resolvedMime,
    t('file.unknownType'),
  )

  const kindFromName = getFilePreviewKind(file ? file.name : fileName, resolvedMime)
  const kind =
    kindFromName !== 'unsupported' ? kindFromName : getFilePreviewKind(url, resolvedMime)

  const hasImageLoadError = Boolean(resolvedUrl && failedImageUrl === resolvedUrl)
  const canOpenOrDownload = Boolean(resolvedUrl && !isLoading && !errorMessage)

  const resolvedDescription =
    description ??
    (formattedSize ? `${displayName} (${formattedSize})` : displayName)

  const handleRetry = () => {
    setFailedImageUrl(null)
    onRetry?.()
  }

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setFailedImageUrl(null)
    }
    onOpenChange(nextOpen)
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="truncate">{title}</DialogTitle>
          <DialogDescription className="truncate">{resolvedDescription}</DialogDescription>
        </DialogHeader>

        <div className="min-w-0">
          {isLoading || isPreparingLocalUrl ? (
            <div className="space-y-3" aria-busy="true" aria-label={t('file.loadingPreview')}>
              <Skeleton className="h-[55dvh] w-full rounded-md" />
              <p className="text-center text-xs text-muted-foreground">{t('file.generating')}</p>
            </div>
          ) : errorMessage ? (
            <div className="space-y-3 py-4">
              <InlineAlert>{errorMessage}</InlineAlert>
              {onRetry ? (
                <div className="flex justify-end">
                  <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    {t('actions.tryAgain')}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : !resolvedUrl ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-12 text-center">
              <FileText className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">{t('file.noFile')}</p>
            </div>
          ) : kind === 'image' ? (
            hasImageLoadError ? (
              <div className="space-y-3 py-4">
                <InlineAlert>{t('file.imageLoadFailed')}</InlineAlert>
                {onRetry ? (
                  <div className="flex justify-end">
                    <Button type="button" variant="outline" size="sm" onClick={handleRetry}>
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      {t('actions.tryAgain')}
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="overflow-hidden rounded-md border border-border bg-muted/30 p-2">
                <img
                  src={resolvedUrl}
                  alt={displayName}
                  onError={() => setFailedImageUrl(resolvedUrl)}
                  className="mx-auto max-h-[70dvh] w-full object-contain"
                />
              </div>
            )
          ) : kind === 'pdf' ? (
            // omit sandbox on pdf iframe because it breaks the built-in browser pdf viewer
            <iframe
              title={displayName}
              src={resolvedUrl}
              className="h-[70dvh] w-full rounded-md border border-border bg-background sm:h-[75dvh]"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/30 px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <FileText className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {t('file.unsupportedTitle')}
                </p>
                <p className="text-xs text-muted-foreground">{t('file.unsupportedHint')}</p>
              </div>
              <dl className="mt-1 grid w-full max-w-md grid-cols-1 gap-1.5 rounded-md border border-border bg-background px-4 py-3 text-left text-xs sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">{t('file.fileName')}</dt>
                  <dd className="truncate font-medium text-foreground" title={displayName}>
                    {displayName}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">{t('file.type')}</dt>
                  <dd className="truncate font-medium text-foreground" title={resolvedMime ?? typeLabel}>
                    {typeLabel}
                  </dd>
                </div>
                {formattedSize ? (
                  <div>
                    <dt className="text-muted-foreground">{t('file.size')}</dt>
                    <dd className="font-medium text-foreground">{formattedSize}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!canOpenOrDownload}
            onClick={() => {
              if (resolvedUrl) {
                openExternalUrl(resolvedUrl)
              }
            }}
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {t('file.openInNewTab')}
          </Button>

          {canOpenOrDownload && resolvedUrl ? (
            <a
              href={resolvedUrl}
              download={displayName}
              {...(file ? {} : { target: '_blank', rel: 'noopener noreferrer' })}
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('actions.download')}
            </a>
          ) : (
            <Button type="button" variant="outline" size="sm" disabled>
              <Download className="h-4 w-4" aria-hidden="true" />
              {t('actions.download')}
            </Button>
          )}

          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => handleDialogOpenChange(false)}
          >
            {t('actions.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
