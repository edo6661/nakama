import { Megaphone, Pencil, Pin, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { IconButton } from '@/components/ui/icon-button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  AnnouncementDeleteDialog,
  AnnouncementDetailDialog,
  AnnouncementFormDialog,
  getAnnouncementCategoryVariant,
} from '@/features/announcements/components/AnnouncementDialogs'
import { useAnnouncementsQuery } from '@/features/announcements/hooks/useAnnouncements'
import type { Announcement } from '@/features/announcements/types/announcement.types'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { getApiErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'

const DEFAULT_VISIBLE_COUNT = 4

export function AnnouncementsWidget() {
  const { t } = useTranslation('dashboard')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const canManage = user?.active_role === 'ADMIN' || user?.active_role === 'HC'

  const announcementsQuery = useAnnouncementsQuery()
  const items = announcementsQuery.data ?? []

  const [showAll, setShowAll] = useState(false)
  const [detailTarget, setDetailTarget] = useState<Announcement | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editingTarget, setEditingTarget] = useState<Announcement | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Announcement | null>(null)

  const visibleItems = showAll ? items : items.slice(0, DEFAULT_VISIBLE_COUNT)

  const openCreate = () => {
    setEditingTarget(null)
    setFormOpen(true)
  }

  const openEdit = (item: Announcement) => {
    setEditingTarget(item)
    setFormOpen(true)
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
              <Megaphone className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <CardTitle as="h2" className="text-base">
                {t('announcements.title')}
              </CardTitle>
              <CardDescription>{t('announcements.description')}</CardDescription>
            </div>
          </div>

          {canManage ? (
            <Button type="button" size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('announcements.actions.new')}
            </Button>
          ) : null}
        </CardHeader>

        <CardContent>
          {announcementsQuery.isLoading ? (
            <div className="flex flex-col gap-3">
              {[1, 2, 3].map((row) => (
                <div key={row} className="rounded-md border border-border/60 p-3">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="mt-2 h-3 w-full" />
                </div>
              ))}
            </div>
          ) : announcementsQuery.isError ? (
            <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
              <p className="text-xs text-destructive-text">
                {getApiErrorMessage(announcementsQuery.error, {
                  fallback: t('announcements.loadError'),
                })}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void announcementsQuery.refetch()}
              >
                {tCommon('actions.retry')}
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
              <p className="text-sm font-medium text-foreground">{t('announcements.emptyTitle')}</p>
              <p className="max-w-md text-xs text-muted-foreground">
                {t('announcements.emptyDescription')}
              </p>
              {canManage ? (
                <Button type="button" variant="outline" size="sm" className="mt-1" onClick={openCreate}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('announcements.actions.new')}
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {visibleItems.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-card p-3 transition-colors hover:bg-accent/30"
                >
                  <button
                    type="button"
                    onClick={() => setDetailTarget(item)}
                    className="min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.is_pinned ? (
                        <Badge variant="outline" className="gap-1 text-[11px]">
                          <Pin className="h-3 w-3" aria-hidden="true" />
                          {t('announcements.pinnedBadge')}
                        </Badge>
                      ) : null}
                      <Badge
                        variant={getAnnouncementCategoryVariant(item.category)}
                        className="text-[11px]"
                      >
                        {t(`announcements.categories.${item.category}`)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatDate(item.created_at, { englishLocale: 'en-US' })}
                      </span>
                    </div>

                    <p className="mt-1.5 text-sm font-semibold text-foreground">{item.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                      {item.content}
                    </p>
                  </button>

                  {canManage ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <IconButton
                        label={t('announcements.actions.editItem', { title: item.title })}
                        icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => openEdit(item)}
                      />
                      <IconButton
                        label={t('announcements.actions.deleteItem', { title: item.title })}
                        destructive
                        icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setDeleteTarget(item)}
                      />
                    </div>
                  ) : null}
                </div>
              ))}

              {items.length > DEFAULT_VISIBLE_COUNT ? (
                <div className="pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAll((prev) => !prev)}
                  >
                    {showAll
                      ? t('announcements.actions.showLess')
                      : t('announcements.actions.showAll', { count: items.length })}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <AnnouncementDetailDialog
        announcement={detailTarget}
        open={Boolean(detailTarget)}
        onOpenChange={(next) => {
          if (!next) {
            setDetailTarget(null)
          }
        }}
        canManage={canManage}
        onEdit={openEdit}
      />

      {canManage ? (
        <>
          <AnnouncementFormDialog
            open={formOpen}
            onOpenChange={setFormOpen}
            editing={editingTarget}
          />
          <AnnouncementDeleteDialog
            announcement={deleteTarget}
            open={Boolean(deleteTarget)}
            onOpenChange={(next) => {
              if (!next) {
                setDeleteTarget(null)
              }
            }}
          />
        </>
      ) : null}
    </>
  )
}
