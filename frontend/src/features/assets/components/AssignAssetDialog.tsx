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
import { useAssignAsset } from '@/features/assets/hooks/useAssets'
import type { CompanyAsset } from '@/features/assets/types/assets.types'
import { useOrgChartEmployeesQuery } from '@/features/employees/hooks/useEmployees'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'

interface AssignAssetFormValues {
  employee_id: string
  notes: string
}

export interface AssignAssetDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  asset: CompanyAsset | null
}

export function AssignAssetDialog({ open, onOpenChange, asset }: AssignAssetDialogProps) {
  const { t } = useTranslation('assets')
  const assignMutation = useAssignAsset()
  const employeesQuery = useOrgChartEmployeesQuery({ status: 'ACTIVE' }, open)
  const employeeId = useId()
  const notesId = useId()

  const schema = useMemo(
    () =>
      z.object({
        employee_id: z
          .string()
          .trim()
          .min(
            1,
            zodMessage('fieldRequired', {
              field: () => i18n.t('assets:assignDialog.employeeLabel'),
            }),
          ),
        notes: z
          .string()
          .trim()
          .max(
            2000,
            zodMessage('fieldMaxLength', {
              field: () => i18n.t('assets:assignDialog.notesLabel'),
              max: 2000,
            }),
          ),
      }),
    [],
  )

  const form = useForm<AssignAssetFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      employee_id: '',
      notes: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (!open) return
    form.reset({
      employee_id: '',
      notes: asset?.notes ?? '',
    })
    form.clearErrors()
  }, [open, asset, form])

  const employees = useMemo(() => employeesQuery.data?.items ?? [], [employeesQuery.data])

  const onSubmit = form.handleSubmit(async (values) => {
    if (!asset) return
    form.clearErrors('root')
    try {
      await assignMutation.mutateAsync({
        assetId: asset.id,
        payload: {
          employee_id: values.employee_id,
          notes: values.notes.trim() || null,
        },
      })
      notify.success(t('toast.assignedTitle'), { description: t('toast.assignedDescription') })
      onOpenChange(false)
    } catch (err) {
      form.setError('root', {
        message: getApiErrorMessage(err, t('toast.assignFailedTitle')),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('assignDialog.title')}</DialogTitle>
          <DialogDescription>
            {asset
              ? t('assignDialog.description', { code: asset.asset_code, name: asset.name })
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
            <Label htmlFor={employeeId}>{t('assignDialog.employeeLabel')}</Label>
            <Select
              id={employeeId}
              {...form.register('employee_id', {
                onChange: () => form.clearErrors('root'),
              })}
              disabled={assignMutation.isPending || employeesQuery.isLoading}
            >
              <option value="">{t('assignDialog.employeePlaceholder')}</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.full_name} ({emp.nik})
                </option>
              ))}
            </Select>
            {form.formState.errors.employee_id?.message ? (
              <p className="text-xs text-destructive">
                {form.formState.errors.employee_id.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={notesId}>{t('assignDialog.notesLabel')}</Label>
            <textarea
              id={notesId}
              rows={3}
              placeholder={t('assignDialog.notesPlaceholder')}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50"
              {...form.register('notes', {
                onChange: () => form.clearErrors('root'),
              })}
              disabled={assignMutation.isPending}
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
              disabled={assignMutation.isPending}
            >
              {t('assignDialog.cancel')}
            </Button>
            <Button type="submit" disabled={assignMutation.isPending}>
              {assignMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t('assignDialog.submitting')}
                </>
              ) : (
                t('assignDialog.submit')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
