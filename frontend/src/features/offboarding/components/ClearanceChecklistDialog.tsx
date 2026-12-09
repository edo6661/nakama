import { CheckSquare, Loader2, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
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
import {
  getClearanceProgress,
  getOffboardingStatusBadgeVariant,
} from '@/features/offboarding/components/offboardingUtils'
import { useUpdateClearanceMutation } from '@/features/offboarding/hooks/useOffboarding'
import type { ClearanceItem, OffboardingRequest } from '@/features/offboarding/types/offboarding.types'
import { getApiErrorMessage } from '@/lib/api'

const MAX_CLEARANCE_ITEMS = 50

export interface ClearanceChecklistDialogProps {
  request: OffboardingRequest | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

function buildItemKey(label: string, existing: ClearanceItem[]): string {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'item'

  let candidate = base
  let suffix = 2
  const keys = new Set(existing.map((item) => item.key))
  while (keys.has(candidate)) {
    candidate = `${base}_${suffix}`
    suffix += 1
  }
  return candidate
}

export function ClearanceChecklistDialog({
  request,
  open,
  onOpenChange,
}: ClearanceChecklistDialogProps) {
  const { t } = useTranslation('offboarding')
  const { t: tCommon } = useTranslation('common')
  const updateClearance = useUpdateClearanceMutation()

  const [items, setItems] = useState<ClearanceItem[]>([])
  const [newLabel, setNewLabel] = useState('')
  const [error, setError] = useState<string | null>(null)

  const isEditable = request?.status === 'PENDING' || request?.status === 'APPROVED'

  useEffect(() => {
    if (open && request) {
      setItems(
        (request.clearance_items ?? []).map((item) => ({
          key: item.key,
          label: item.label,
          done: Boolean(item.done),
          note: item.note ?? '',
        })),
      )
      setNewLabel('')
      setError(null)
    }
  }, [open, request])

  const progress = getClearanceProgress(items)

  const handleToggleItem = (index: number) => {
    if (!isEditable) return
    setError(null)
    setItems((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, done: !item.done } : item)),
    )
  }

  const handleNoteChange = (index: number, note: string) => {
    if (!isEditable) return
    setError(null)
    setItems((prev) => prev.map((item, idx) => (idx === index ? { ...item, note } : item)))
  }

  const handleRemoveItem = (index: number) => {
    if (!isEditable) return
    setError(null)
    setItems((prev) => prev.filter((_, idx) => idx !== index))
  }

  const handleAddItem = () => {
    if (!isEditable) return
    const trimmed = newLabel.trim()
    if (!trimmed || items.length >= MAX_CLEARANCE_ITEMS) {
      return
    }
    setError(null)
    setItems((prev) => [
      ...prev,
      {
        key: buildItemKey(trimmed, prev),
        label: trimmed.slice(0, 150),
        done: false,
        note: '',
      },
    ])
    setNewLabel('')
  }

  const handleSave = async () => {
    if (!request || !isEditable) return
    setError(null)
    try {
      await updateClearance.mutateAsync({
        requestId: request.id,
        payload: {
          clearance_items: items.map((item) => ({
            key: item.key,
            label: item.label.trim(),
            done: item.done,
            note: item.note?.trim() ? item.note.trim() : undefined,
          })),
        },
      })
      onOpenChange(false)
    } catch (err) {
      setError(getApiErrorMessage(err, t('errors.clearance')))
    }
  }

  const isPending = updateClearance.isPending

  return (
    <Dialog open={open} onOpenChange={(next) => !isPending && onOpenChange(next)}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckSquare className="h-5 w-5 text-primary" />
            <span>{t('clearanceDialog.title')}</span>
          </DialogTitle>
          <DialogDescription>{t('clearanceDialog.description')}</DialogDescription>
        </DialogHeader>

        {request ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/40 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">
                  {request.employee_name || request.employee_nik || '—'}
                </p>
                {request.employee_nik ? (
                  <p className="text-xs text-muted-foreground">{request.employee_nik}</p>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline">
                  {t('table.clearanceCount', { done: progress.done, total: progress.total })}
                </Badge>
                <Badge variant={getOffboardingStatusBadgeVariant(request.status)}>
                  {t(`status.${request.status}`)}
                </Badge>
              </div>
            </div>

            {!isEditable ? (
              <div className="rounded-md border border-border bg-muted/50 p-3 text-xs text-muted-foreground">
                {t('clearanceDialog.readOnlyHint')}
              </div>
            ) : null}

            {error ? <InlineAlert variant="destructive">{error}</InlineAlert> : null}

            <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
              {items.length === 0 ? (
                <p className="rounded-md border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                  {t('clearanceDialog.emptyItems')}
                </p>
              ) : (
                items.map((item, index) => (
                  <div
                    key={item.key}
                    className="space-y-2 rounded-md border border-border bg-card p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={item.done}
                          disabled={!isEditable || isPending}
                          onChange={() => handleToggleItem(index)}
                          className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
                        />
                        <span
                          className={
                            item.done
                              ? 'text-sm font-medium text-muted-foreground line-through'
                              : 'text-sm font-medium text-foreground'
                          }
                        >
                          {item.label}
                        </span>
                      </label>
                      {isEditable ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={tCommon('actions.delete')}
                          disabled={isPending}
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => handleRemoveItem(index)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </div>
                    <Input
                      value={item.note ?? ''}
                      maxLength={500}
                      disabled={!isEditable || isPending}
                      placeholder={t('clearanceDialog.notePlaceholder')}
                      onChange={(e) => handleNoteChange(index, e.target.value)}
                    />
                  </div>
                ))
              )}
            </div>

            {isEditable && items.length < MAX_CLEARANCE_ITEMS ? (
              <div className="flex gap-2">
                <Input
                  value={newLabel}
                  maxLength={150}
                  disabled={isPending}
                  placeholder={t('clearanceDialog.newItemPlaceholder')}
                  onChange={(e) => setNewLabel(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleAddItem()
                    }
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={isPending || !newLabel.trim()}
                  onClick={handleAddItem}
                >
                  <Plus className="h-4 w-4" />
                  {t('actions.addClearanceItem')}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => onOpenChange(false)}
          >
            {tCommon('actions.close')}
          </Button>
          {isEditable ? (
            <Button type="button" disabled={isPending} onClick={handleSave}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t('actions.savingClearance')}
                </>
              ) : (
                t('actions.saveClearance')
              )}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
