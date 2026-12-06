import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Avatar, type AvatarProps } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

export interface EmployeeAvatarProps {
  name: string
  photoUrl: string | null | undefined
  size?: AvatarProps['size']
  // click-to-enlarge; only active while a usable photo exists
  previewable?: boolean
  className?: string
}

export function EmployeeAvatar({
  name,
  photoUrl,
  size = 'md',
  previewable = true,
  className,
}: EmployeeAvatarProps) {
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewFailed, setPreviewFailed] = useState(false)
  // failed url is tracked (not a flag) so a refetched presigned url retries
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  const usablePhoto = photoUrl && photoUrl !== failedUrl ? photoUrl : null
  const avatar = (
    <Avatar
      name={name}
      src={usablePhoto}
      size={size}
      className={className}
      onImageError={setFailedUrl}
    />
  )

  if (!previewable || !usablePhoto) {
    return avatar
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPreviewFailed(false)
          setPreviewOpen(true)
        }}
        aria-label={t('avatar.preview', { name })}
        className={cn(
          'shrink-0 cursor-pointer rounded-full transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        )}
      >
        {avatar}
      </button>

      {previewOpen ? (
        <Dialog open onOpenChange={setPreviewOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>{name}</DialogTitle>
              <DialogDescription>{t('avatar.enrolledPhoto')}</DialogDescription>
            </DialogHeader>
            <div className="overflow-hidden rounded-md border border-border bg-muted">
              {previewFailed ? (
                <p className="px-3 py-10 text-center text-sm text-muted-foreground">
                  {t('avatar.unavailable')}
                </p>
              ) : (
                <img
                  src={usablePhoto}
                  alt={name}
                  className="mx-auto max-h-[70vh] w-full object-contain"
                  onError={() => setPreviewFailed(true)}
                />
              )}
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPreviewOpen(false)}
              >
                {tCommon('actions.close')}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  )
}
