import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useEffect, useId, useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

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
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useReturnAsset } from '@/features/assets/hooks/useAssets'
import type { CompanyAsset } from '@/features/assets/types/assets.types'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'

interface ReturnAssetFormValues {
  status: 'AVAILABLE' | 'MAINTENANCE' | 'RETIRED'
  notes: string
}

export interface ReturnAssetDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  asset: CompanyAsset | null
}

const RETURN_STATUS_OPTIONS: ReadonlyArray<'AVAILABLE' | 'MAINTENANCE' | 'RETIRED'> = [
  'AVAILABLE',
  'MAINTENANCE',
  'RETIRED',
]

export function ReturnAssetDialog({ open, onOpenChange, asset }: ReturnAssetDialogProps) {
  const { t } = useTranslation('assets')
  const returnMutation = useReturnAsset()
  const statusId = useId()
  const notesId = useId()

  const schema = useMemo(
    () =>
      z.object({
        status: z.enum(['AVAILABLE', 'MAINTENANCE', 'RETIRED']),
        notes: z
          .string()
          .trim()
          .max(
            2000,
            zodMessage('fieldMaxLength', {
              field: () => i18n.t('assets:returnDialog.notesLabel'),
              max: 2000,
            }),
          ),
      }),
    [],
  )

  const form = useForm<ReturnAssetFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      status: 'AVAILABLE',
      notes: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (!open) return
    form.reset({
      status: 'AVAILABLE',
      notes: asset?.notes ?? '',
    })
    form.clearErrors()
  }, [open, asset, form])

  const onSubmit = form.handleSubmit(async (values) => {
    if (!asset) return
    form.clearErrors('root')
    try {
      await returnMutation.mutateAsync({
        assetId: asset.id,
        payload: {
          status: values.status,
          notes: values.notes.trim() || null,
        },
      })
      notify.success(t('toast.returnedTitle'), { description: t('toast.returnedDescription') })
      onOpenChange(false)
    } catch (err) {
      form.setError('root', {
        message: getApiErrorMessage(err, t('toast.returnFailedTitle')),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('returnDialog.title')}</DialogTitle>
          <DialogDescription>
            {asset
              ? t('returnDialog.description', {
                  code: asset.asset_code,
                  name: asset.name,
                  holder: asset.assigned_to_employee_name ?? t('table.unassigned'),
                })
              : ''}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            void onSubmit(e)
          }}
          className="space-y-4"
        >
          {form.formState.errors.root?.message ? (
            <InlineAlert variant="destructive">{form.formState.errors.root.message}</InlineAlert>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor={statusId}>{t('returnDialog.nextStatusLabel')}</Label>
            <Select
              id={statusId}
              {...form.register('status', {
                onChange: () => form.clearErrors('root'),
              })}
              disabled={returnMutation.isPending}
            >
              {RETURN_STATUS_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {t(`statuses.${status}`)}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={notesId}>{t('returnDialog.notesLabel')}</Label>
            <textarea
              id={notesId}
              rows={3}
              placeholder={t('returnDialog.notesPlaceholder')}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
              {...form.register('notes', {
                onChange: () => form.clearErrors('root'),
              })}
              disabled={returnMutation.isPending}
            />
            {form.formState.errors.notes?.message ? (
              <p className="text-xs text-destructive">{form.formState.errors.notes.message}</p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={returnMutation.isPending}
            >
              {t('returnDialog.cancel')}
            </Button>
            <Button type="submit" disabled={returnMutation.isPending}>
              {returnMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t('returnDialog.submitting')}
                </>
              ) : (
                t('returnDialog.submit')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
