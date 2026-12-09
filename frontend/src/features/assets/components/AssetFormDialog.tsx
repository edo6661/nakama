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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { ASSET_CATEGORIES } from '@/features/assets/components/AssetUtils'
import { useCreateAsset, useUpdateAsset } from '@/features/assets/hooks/useAssets'
import type { AssetCategory, AssetStatus, CompanyAsset } from '@/features/assets/types/assets.types'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage, getApiFieldError } from '@/lib/api'
import { notify } from '@/lib/notify'

interface AssetFormValues {
  asset_code: string
  name: string
  category: AssetCategory
  serial_number: string
  status: AssetStatus
  notes: string
}

export interface AssetFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  asset: CompanyAsset | null
}

const EDITABLE_STATUSES: ReadonlyArray<Exclude<AssetStatus, 'ASSIGNED'>> = [
  'AVAILABLE',
  'MAINTENANCE',
  'RETIRED',
]

export function AssetFormDialog({ open, onOpenChange, asset }: AssetFormDialogProps) {
  const { t } = useTranslation('assets')
  const createMutation = useCreateAsset()
  const updateMutation = useUpdateAsset()
  const isEditing = Boolean(asset)
  const isAssigned = asset?.status === 'ASSIGNED'

  const codeId = useId()
  const nameId = useId()
  const categoryId = useId()
  const serialId = useId()
  const statusId = useId()
  const notesId = useId()

  const schema = useMemo(
    () =>
      z.object({
        asset_code: z
          .string()
          .trim()
          .min(
            1,
            zodMessage('fieldRequired', { field: () => i18n.t('assets:formDialog.assetCode') }),
          )
          .max(
            60,
            zodMessage('fieldMaxLength', {
              field: () => i18n.t('assets:formDialog.assetCode'),
              max: 60,
            }),
          ),
        name: z
          .string()
          .trim()
          .min(1, zodMessage('fieldRequired', { field: () => i18n.t('assets:formDialog.name') }))
          .max(
            160,
            zodMessage('fieldMaxLength', {
              field: () => i18n.t('assets:formDialog.name'),
              max: 160,
            }),
          ),
        category: z.enum(['LAPTOP', 'PHONE', 'ACCESS_CARD', 'OTHER']),
        serial_number: z
          .string()
          .trim()
          .max(
            120,
            zodMessage('fieldMaxLength', {
              field: () => i18n.t('assets:formDialog.serialNumber'),
              max: 120,
            }),
          ),
        status: z.enum(['AVAILABLE', 'ASSIGNED', 'MAINTENANCE', 'RETIRED']),
        notes: z
          .string()
          .trim()
          .max(
            2000,
            zodMessage('fieldMaxLength', {
              field: () => i18n.t('assets:formDialog.notes'),
              max: 2000,
            }),
          ),
      }),
    [],
  )

  const form = useForm<AssetFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      asset_code: '',
      name: '',
      category: 'LAPTOP',
      serial_number: '',
      status: 'AVAILABLE',
      notes: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (!open) return
    form.reset({
      asset_code: asset?.asset_code ?? '',
      name: asset?.name ?? '',
      category: asset?.category ?? 'LAPTOP',
      serial_number: asset?.serial_number ?? '',
      status: asset?.status ?? 'AVAILABLE',
      notes: asset?.notes ?? '',
    })
    form.clearErrors()
  }, [open, asset, form])

  const isPending = createMutation.isPending || updateMutation.isPending

  const onSubmit = form.handleSubmit(async (values) => {
    form.clearErrors('root')
    const payload = {
      asset_code: values.asset_code.trim().toUpperCase(),
      name: values.name.trim(),
      category: values.category,
      serial_number: values.serial_number.trim() || null,
      status: isAssigned ? 'ASSIGNED' : values.status,
      notes: values.notes.trim() || null,
    }

    try {
      if (asset) {
        await updateMutation.mutateAsync({ assetId: asset.id, payload })
        notify.success(t('toast.updatedTitle'), { description: t('toast.updatedDescription') })
      } else {
        await createMutation.mutateAsync(payload)
        notify.success(t('toast.createdTitle'), { description: t('toast.createdDescription') })
      }
      onOpenChange(false)
    } catch (err) {
      const codeError = getApiFieldError(err, 'asset_code')
      if (codeError) {
        form.setError('asset_code', { message: codeError })
      }
      const fallback = asset ? t('toast.updateFailedTitle') : t('toast.createFailedTitle')
      form.setError('root', { message: getApiErrorMessage(err, fallback) })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? t('formDialog.editTitle') : t('formDialog.createTitle')}</DialogTitle>
          <DialogDescription>
            {isEditing ? t('formDialog.editDescription') : t('formDialog.createDescription')}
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

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={codeId}>{t('formDialog.assetCode')}</Label>
              <Input
                id={codeId}
                placeholder={t('formDialog.assetCodePlaceholder')}
                {...form.register('asset_code', {
                  onChange: () => form.clearErrors('root'),
                })}
                disabled={isPending}
              />
              {form.formState.errors.asset_code?.message ? (
                <p className="text-xs text-destructive">{form.formState.errors.asset_code.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={categoryId}>{t('formDialog.category')}</Label>
              <Select
                id={categoryId}
                {...form.register('category', {
                  onChange: () => form.clearErrors('root'),
                })}
                disabled={isPending}
              >
                {ASSET_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {t(`categories.${category}`)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={nameId}>{t('formDialog.name')}</Label>
            <Input
              id={nameId}
              placeholder={t('formDialog.namePlaceholder')}
              {...form.register('name', {
                onChange: () => form.clearErrors('root'),
              })}
              disabled={isPending}
            />
            {form.formState.errors.name?.message ? (
              <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={serialId}>{t('formDialog.serialNumber')}</Label>
              <Input
                id={serialId}
                placeholder={t('formDialog.serialNumberPlaceholder')}
                {...form.register('serial_number', {
                  onChange: () => form.clearErrors('root'),
                })}
                disabled={isPending}
              />
              {form.formState.errors.serial_number?.message ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.serial_number.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={statusId}>{t('formDialog.status')}</Label>
              <Select
                id={statusId}
                {...form.register('status', {
                  onChange: () => form.clearErrors('root'),
                })}
                disabled={isPending || isAssigned}
              >
                {isAssigned ? (
                  <option value="ASSIGNED">{t('statuses.ASSIGNED')}</option>
                ) : (
                  EDITABLE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {t(`statuses.${status}`)}
                    </option>
                  ))
                )}
              </Select>
              {isAssigned ? (
                <p className="text-xs text-muted-foreground">{t('formDialog.statusAssignedHint')}</p>
              ) : null}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={notesId}>{t('formDialog.notes')}</Label>
            <textarea
              id={notesId}
              rows={3}
              placeholder={t('formDialog.notesPlaceholder')}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
              {...form.register('notes', {
                onChange: () => form.clearErrors('root'),
              })}
              disabled={isPending}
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
              disabled={isPending}
            >
              {t('formDialog.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {isEditing ? t('formDialog.saving') : t('formDialog.creating')}
                </>
              ) : isEditing ? (
                t('formDialog.updateSubmit')
              ) : (
                t('formDialog.createSubmit')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
