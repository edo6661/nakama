import { zodResolver } from '@hookform/resolvers/zod'
import { Pin } from 'lucide-react'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import {
  useCreateAnnouncementMutation,
  useDeleteAnnouncementMutation,
  useUpdateAnnouncementMutation,
} from '@/features/announcements/hooks/useAnnouncements'
import {
  ANNOUNCEMENT_CATEGORIES,
  type Announcement,
  type AnnouncementCategory,
} from '@/features/announcements/types/announcement.types'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage, getApiFieldError } from '@/lib/api'
import { formatDateTime } from '@/lib/format'

export function getAnnouncementCategoryVariant(
  category: AnnouncementCategory | string,
): NonNullable<BadgeProps['variant']> {
  switch (category) {
    case 'URGENT':
      return 'destructive'
    case 'POLICY':
      return 'warning'
    case 'EVENT':
      return 'secondary'
    default:
      return 'outline'
  }
}

const announcementFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, zodMessage('required'))
    .max(150, zodMessage('maxLength', { max: 150 })),
  category: z.enum(['GENERAL', 'POLICY', 'EVENT', 'URGENT']),
  content: z
    .string()
    .trim()
    .min(1, zodMessage('required'))
    .max(5000, zodMessage('maxLength', { max: 5000 })),
  is_pinned: z.boolean(),
})

type AnnouncementFormValues = z.infer<typeof announcementFormSchema>

export function AnnouncementDetailDialog({
  announcement,
  open,
  onOpenChange,
  canManage,
  onEdit,
}: {
  announcement: Announcement | null
  open: boolean
  onOpenChange: (open: boolean) => void
  canManage: boolean
  onEdit?: (announcement: Announcement) => void
}) {
  const { t } = useTranslation('dashboard')
  const { t: tCommon } = useTranslation('common')

  if (!announcement) {
    return null
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={getAnnouncementCategoryVariant(announcement.category)}>
              {t(`announcements.categories.${announcement.category}`)}
            </Badge>
            {announcement.is_pinned ? (
              <Badge variant="outline" className="gap-1">
                <Pin className="h-3 w-3" aria-hidden="true" />
                {t('announcements.pinnedBadge')}
              </Badge>
            ) : null}
          </div>
          <DialogTitle className="pt-1 text-lg">{announcement.title}</DialogTitle>
          <DialogDescription>
            {t('announcements.metaByAt', {
              author: announcement.published_by_name || t('announcements.unknownAuthor'),
              date: formatDateTime(announcement.created_at, {
                includeZone: true,
                day: 'numeric',
                englishLocale: 'en-US',
              }),
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[55vh] overflow-y-auto rounded-md border border-border/60 bg-muted/30 p-3.5 text-sm leading-relaxed whitespace-pre-wrap text-foreground">
          {announcement.content}
        </div>

        <DialogFooter>
          {canManage && onEdit ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false)
                onEdit(announcement)
              }}
            >
              {tCommon('actions.edit')}
            </Button>
          ) : null}
          <Button type="button" onClick={() => onOpenChange(false)}>
            {tCommon('actions.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AnnouncementFormDialog({
  open,
  onOpenChange,
  editing,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editing: Announcement | null
}) {
  const { t } = useTranslation('dashboard')
  const { t: tCommon } = useTranslation('common')
  const createMutation = useCreateAnnouncementMutation()
  const updateMutation = useUpdateAnnouncementMutation()
  const isSubmitting = createMutation.isPending || updateMutation.isPending

  const form = useForm<AnnouncementFormValues>({
    resolver: zodResolver(announcementFormSchema),
    defaultValues: {
      title: '',
      category: 'GENERAL',
      content: '',
      is_pinned: false,
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (!open) {
      return
    }
    if (editing) {
      form.reset({
        title: editing.title,
        category: editing.category,
        content: editing.content,
        is_pinned: editing.is_pinned,
      })
    } else {
      form.reset({
        title: '',
        category: 'GENERAL',
        content: '',
        is_pinned: false,
      })
    }
    form.clearErrors()
  }, [open, editing, form])

  const clearRootError = () => {
    if (form.formState.errors.root) {
      form.clearErrors('root')
    }
  }

  const handleSubmit = form.handleSubmit(async (values) => {
    form.clearErrors('root')
    try {
      if (editing) {
        await updateMutation.mutateAsync({ id: editing.id, payload: values })
      } else {
        await createMutation.mutateAsync(values)
      }
      onOpenChange(false)
    } catch (err) {
      const titleErr = getApiFieldError(err, 'title')
      const contentErr = getApiFieldError(err, 'content')
      const categoryErr = getApiFieldError(err, 'category')
      if (titleErr) form.setError('title', { message: titleErr })
      if (contentErr) form.setError('content', { message: contentErr })
      if (categoryErr) form.setError('category', { message: categoryErr })
      form.setError('root', {
        message: getApiErrorMessage(err, { fallback: t('announcements.form.submitError') }),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editing ? t('announcements.form.editTitle') : t('announcements.form.createTitle')}
          </DialogTitle>
          <DialogDescription>
            {editing
              ? t('announcements.form.editDescription')
              : t('announcements.form.createDescription')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {form.formState.errors.root?.message ? (
            <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="announcement-title">{t('announcements.form.titleLabel')}</Label>
            <Input
              id="announcement-title"
              placeholder={t('announcements.form.titlePlaceholder')}
              maxLength={150}
              aria-invalid={Boolean(form.formState.errors.title)}
              {...form.register('title', { onChange: clearRootError })}
            />
            {form.formState.errors.title?.message ? (
              <p className="text-xs text-destructive-text">{form.formState.errors.title.message}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="announcement-category">{t('announcements.form.categoryLabel')}</Label>
            <Select
              id="announcement-category"
              aria-invalid={Boolean(form.formState.errors.category)}
              {...form.register('category', { onChange: clearRootError })}
            >
              {ANNOUNCEMENT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {t(`announcements.categories.${category}`)}
                </option>
              ))}
            </Select>
            {form.formState.errors.category?.message ? (
              <p className="text-xs text-destructive-text">
                {form.formState.errors.category.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="announcement-content">{t('announcements.form.contentLabel')}</Label>
            <textarea
              id="announcement-content"
              rows={5}
              maxLength={5000}
              placeholder={t('announcements.form.contentPlaceholder')}
              aria-invalid={Boolean(form.formState.errors.content)}
              className="flex min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
              {...form.register('content', { onChange: clearRootError })}
            />
            {form.formState.errors.content?.message ? (
              <p className="text-xs text-destructive-text">
                {form.formState.errors.content.message}
              </p>
            ) : null}
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-md border border-border/60 bg-muted/20 px-3 py-2.5 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-input accent-primary"
              {...form.register('is_pinned', { onChange: clearRootError })}
            />
            <span className="font-medium text-foreground">
              {t('announcements.form.pinLabel')}
            </span>
          </label>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? tCommon('actions.saving')
                : editing
                  ? t('announcements.form.saveAction')
                  : t('announcements.form.publishAction')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function AnnouncementDeleteDialog({
  announcement,
  open,
  onOpenChange,
}: {
  announcement: Announcement | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('dashboard')
  const { t: tCommon } = useTranslation('common')
  const deleteMutation = useDeleteAnnouncementMutation()

  const handleDelete = async () => {
    if (!announcement) {
      return
    }
    try {
      await deleteMutation.mutateAsync(announcement.id)
      onOpenChange(false)
    } catch {
      // error is displayed inline via deleteMutation.error
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          deleteMutation.reset()
        }
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('announcements.delete.title')}</DialogTitle>
          <DialogDescription>
            {t('announcements.delete.description', { title: announcement?.title ?? '' })}
          </DialogDescription>
        </DialogHeader>

        {deleteMutation.isError ? (
          <InlineAlert>
            {getApiErrorMessage(deleteMutation.error, {
              fallback: t('announcements.delete.error'),
            })}
          </InlineAlert>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={deleteMutation.isPending}
          >
            {tCommon('actions.cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => void handleDelete()}
            disabled={deleteMutation.isPending}
          >
            {deleteMutation.isPending ? t('announcements.delete.deleting') : tCommon('actions.delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
