import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Radar,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  MasterDeleteDialog,
  MasterEmptyState,
  MasterErrorState,
  MasterRowsSkeleton,
} from '@/features/master-data/components/MasterStateViews'
import {
  applyMasterServerErrors,
  formatShortDate,
  masterZodMessage,
} from '@/features/master-data/components/masterFormUtils'
import {
  useBranchesQuery,
  useCreateBranchMutation,
  useDeleteBranchMutation,
  useUpdateBranchMutation,
} from '@/features/master-data/hooks/useMasterData'
import type { Branch } from '@/features/master-data/types/master.types'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'

const JAKARTA_PRESETS = [
  {
    labelKey: 'branches.presets.scbd',
    name: 'Jakarta HQ (SCBD)',
    address: 'Jl. Jend. Sudirman Kav. 52-53, SCBD, Jakarta Selatan',
    latitude: -6.2246,
    longitude: 106.8097,
    radius_meters: 100,
  },
  {
    labelKey: 'branches.presets.thamrin',
    name: 'Jakarta Thamrin Office',
    address: 'Jl. M.H. Thamrin No. 1, Jakarta Pusat',
    latitude: -6.1944,
    longitude: 106.8229,
    radius_meters: 100,
  },
] as const

const branchSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, masterZodMessage('validation.branchNameRequired'))
    .max(100, masterZodMessage('validation.branchNameMax', { max: 100 })),
  address: z
    .string()
    .trim()
    .max(300, masterZodMessage('validation.addressMax', { max: 300 }))
    .optional(),
  latitude: z
    .number(masterZodMessage('validation.latitudeInvalid'))
    .refine((v) => Number.isFinite(v), masterZodMessage('validation.latitudeInvalid'))
    .min(-90, masterZodMessage('validation.latitudeRange'))
    .max(90, masterZodMessage('validation.latitudeRange')),
  longitude: z
    .number(masterZodMessage('validation.longitudeInvalid'))
    .refine((v) => Number.isFinite(v), masterZodMessage('validation.longitudeInvalid'))
    .min(-180, masterZodMessage('validation.longitudeRange'))
    .max(180, masterZodMessage('validation.longitudeRange')),
  radius_meters: z
    .number(masterZodMessage('validation.radiusInvalid'))
    .int(masterZodMessage('validation.radiusWhole'))
    .min(10, masterZodMessage('validation.radiusMin', { min: 10 })),
})

type BranchFormValues = z.infer<typeof branchSchema>

function getGoogleMapsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat},${lng}`
}

function BranchFormDialog({
  branch,
  open,
  onOpenChange,
}: {
  branch: Branch | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
  const isEditing = Boolean(branch)
  const createMutation = useCreateBranchMutation()
  const updateMutation = useUpdateBranchMutation()

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getValues,
    setError,
    clearErrors,
    control,
    trigger,
    formState: { errors, isSubmitting },
  } = useForm<BranchFormValues>({
    resolver: zodResolver(branchSchema),
    mode: 'onBlur',
    defaultValues: {
      name: '',
      address: '',
      latitude: -6.2246,
      longitude: 106.8097,
      radius_meters: 100,
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  useEffect(() => {
    if (!open) return
    if (branch) {
      reset({
        name: branch.name,
        address: branch.address ?? '',
        latitude: branch.latitude,
        longitude: branch.longitude,
        radius_meters: branch.radius_meters,
      })
    } else {
      reset({
        name: '',
        address: '',
        latitude: -6.2246,
        longitude: 106.8097,
        radius_meters: 100,
      })
    }
  }, [open, branch, reset])

  const isPending = isSubmitting || createMutation.isPending || updateMutation.isPending
  const latValue = useWatch({ control, name: 'latitude' })
  const lngValue = useWatch({ control, name: 'longitude' })
  const hasValidCoords =
    Number.isFinite(latValue) &&
    Number.isFinite(lngValue) &&
    latValue >= -90 &&
    latValue <= 90 &&
    lngValue >= -180 &&
    lngValue <= 180

  const handleApplyPreset = (preset: (typeof JAKARTA_PRESETS)[number]) => {
    clearErrors()
    if (!getValues('name')?.trim()) {
      setValue('name', preset.name, { shouldValidate: true, shouldDirty: true })
    }
    if (!getValues('address')?.trim()) {
      setValue('address', preset.address, { shouldValidate: true, shouldDirty: true })
    }
    setValue('latitude', preset.latitude, { shouldValidate: true, shouldDirty: true })
    setValue('longitude', preset.longitude, { shouldValidate: true, shouldDirty: true })
    setValue('radius_meters', preset.radius_meters, { shouldValidate: true, shouldDirty: true })
  }

  const onSubmit = async (values: BranchFormValues) => {
    clearErrors('root')
    const trimmedAddress = values.address?.trim() ?? ''
    const payload = {
      name: values.name.trim(),
      address: trimmedAddress ? trimmedAddress : null,
      latitude: values.latitude,
      longitude: values.longitude,
      radius_meters: values.radius_meters,
    }

    try {
      if (branch) {
        await updateMutation.mutateAsync({ id: branch.id, payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      onOpenChange(false)
    } catch (err) {
      applyMasterServerErrors(
        err,
        setError,
        ['name', 'address', 'latitude', 'longitude', 'radius_meters'],
        'branch',
        isEditing ? t('toast.branch.updateFallback') : t('toast.branch.createFallback'),
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeOnOutsideClick={!isPending}
        className="max-h-[90dvh] max-w-xl overflow-y-auto"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" aria-hidden="true" />
            {isEditing ? t('branches.form.editTitle') : t('branches.form.createTitle')}
          </DialogTitle>
          <DialogDescription>{t('branches.form.description')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          {errors.root?.message ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errors.root.message}</span>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted/30 p-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Compass className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{t('branches.form.presetsHint')}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {JAKARTA_PRESETS.map((preset) => (
                <Button
                  key={preset.labelKey}
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => handleApplyPreset(preset)}
                >
                  {t(preset.labelKey)}
                </Button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="branch-name">
              {t('branches.form.name')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
            </Label>
            <Input
              id="branch-name"
              placeholder={t('branches.form.namePlaceholder')}
              disabled={isPending}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'branch-name-error' : undefined}
              {...register('name')}
            />
            {errors.name?.message ? (
              <p id="branch-name-error" role="alert" className="text-xs text-destructive-text">
                {errors.name.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="branch-address">{t('branches.form.address')}</Label>
            <Input
              id="branch-address"
              placeholder={t('branches.form.addressPlaceholder')}
              disabled={isPending}
              aria-invalid={Boolean(errors.address)}
              aria-describedby={errors.address ? 'branch-address-error' : undefined}
              {...register('address')}
            />
            {errors.address?.message ? (
              <p id="branch-address-error" role="alert" className="text-xs text-destructive-text">
                {errors.address.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="branch-latitude">
                {t('branches.form.latitude')}{' '}
                <span aria-hidden="true" className="text-destructive-text">*</span>
              </Label>
              <Input
                id="branch-latitude"
                type="number"
                step="any"
                disabled={isPending}
                className="font-mono"
                aria-invalid={Boolean(errors.latitude)}
                aria-describedby={errors.latitude ? 'branch-latitude-error' : undefined}
                {...register('latitude', { valueAsNumber: true })}
              />
              {errors.latitude?.message ? (
                <p id="branch-latitude-error" role="alert" className="text-xs text-destructive-text">
                  {errors.latitude.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="branch-longitude">
                {t('branches.form.longitude')}{' '}
                <span aria-hidden="true" className="text-destructive-text">*</span>
              </Label>
              <Input
                id="branch-longitude"
                type="number"
                step="any"
                disabled={isPending}
                className="font-mono"
                aria-invalid={Boolean(errors.longitude)}
                aria-describedby={errors.longitude ? 'branch-longitude-error' : undefined}
                {...register('longitude', { valueAsNumber: true })}
              />
              {errors.longitude?.message ? (
                <p id="branch-longitude-error" role="alert" className="text-xs text-destructive-text">
                  {errors.longitude.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="branch-radius">
                {t('branches.form.radius')}{' '}
                <span aria-hidden="true" className="text-destructive-text">*</span>
              </Label>
              <Input
                id="branch-radius"
                type="number"
                min={10}
                step={1}
                disabled={isPending}
                className="font-mono"
                aria-invalid={Boolean(errors.radius_meters)}
                aria-describedby={errors.radius_meters ? 'branch-radius-error' : undefined}
                {...register('radius_meters', { valueAsNumber: true })}
              />
              {errors.radius_meters?.message ? (
                <p id="branch-radius-error" role="alert" className="text-xs text-destructive-text">
                  {errors.radius_meters.message}
                </p>
              ) : null}
            </div>
          </div>

          {hasValidCoords ? (
            <div className="flex items-center justify-between rounded-md border border-border bg-muted/20 px-3 py-2 text-xs">
              <span className="font-mono text-muted-foreground">
                {t('branches.form.preview', {
                  lat: latValue.toFixed(6),
                  lng: lngValue.toFixed(6),
                })}
              </span>
              <a
                href={getGoogleMapsUrl(latValue, lngValue)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                {t('branches.form.openMaps')}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          ) : null}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {tCommon('actions.saving')}
                </>
              ) : isEditing ? (
                t('shared.saveChanges')
              ) : (
                t('branches.form.submitCreate')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function BranchesTab() {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
  const branchesQuery = useBranchesQuery()
  const deleteMutation = useDeleteBranchMutation()

  const [formOpen, setFormOpen] = useState(false)
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null)
  const [deletingBranch, setDeletingBranch] = useState<Branch | null>(null)

  const branches = branchesQuery.data ?? []

  const handleOpenCreate = () => {
    setEditingBranch(null)
    setFormOpen(true)
  }

  const handleOpenEdit = (branch: Branch) => {
    setEditingBranch(branch)
    setFormOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!deletingBranch) return
    try {
      await deleteMutation.mutateAsync(deletingBranch.id)
      setDeletingBranch(null)
    } catch {
      // error toast handled by mutation
    }
  }

  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle as="h2" className="text-lg">{t('branches.title')}</CardTitle>
          <CardDescription>{t('branches.description')}</CardDescription>
        </div>
        <Button onClick={handleOpenCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t('branches.new')}
        </Button>
      </CardHeader>

      <CardContent>
        {branchesQuery.isLoading ? (
          <MasterRowsSkeleton rows={4} columns={4} />
        ) : branchesQuery.isError ? (
          <MasterErrorState
            title={t('branches.loadErrorTitle')}
            message={getApiErrorMessage(branchesQuery.error, t('branches.loadErrorFallback'))}
            onRetry={() => {
              void branchesQuery.refetch()
            }}
          />
        ) : branches.length === 0 ? (
          <MasterEmptyState
            icon={<MapPin className="h-6 w-6" aria-hidden="true" />}
            title={t('branches.emptyTitle')}
            description={t('branches.emptyDescription')}
            actionLabel={t('branches.new')}
            onAction={handleOpenCreate}
          />
        ) : (
          <Table aria-label={t('branches.tableLabel')}>
            <TableHeader>
              <TableRow>
                <TableHead>{t('branches.columns.branch')}</TableHead>
                <TableHead>{t('branches.columns.coordinates')}</TableHead>
                <TableHead>{t('branches.columns.radius')}</TableHead>
                <TableHead>{t('shared.columns.created')}</TableHead>
                <TableHead className="text-right">{tCommon('labels.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {branches.map((branch) => (
                <TableRow key={branch.id}>
                  <TableCell>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-semibold text-foreground">{branch.name}</span>
                      <span className="max-w-xs truncate text-xs text-muted-foreground">
                        {branch.address || t('branches.noAddress')}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <span className="font-mono text-xs text-foreground">
                        {branch.latitude.toFixed(6)}, {branch.longitude.toFixed(6)}
                      </span>
                      <a
                        href={getGoogleMapsUrl(branch.latitude, branch.longitude)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex w-fit items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        {t('branches.verifyOnMaps')}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary" className="font-mono">
                      <Radar className="h-3 w-3" aria-hidden="true" />
                      {t('branches.radiusValue', { radius: branch.radius_meters })}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {formatShortDate(branch.created_at)}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      <IconButton
                        label={t('branches.actions.edit')}
                        aria-label={t('shared.editNamed', { name: branch.name })}
                        icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => handleOpenEdit(branch)}
                      />
                      <IconButton
                        label={t('branches.actions.delete')}
                        aria-label={t('shared.deleteNamed', { name: branch.name })}
                        destructive
                        icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setDeletingBranch(branch)}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <BranchFormDialog
        branch={editingBranch}
        open={formOpen}
        onOpenChange={(nextOpen) => {
          setFormOpen(nextOpen)
          if (!nextOpen) setEditingBranch(null)
        }}
      />

      <MasterDeleteDialog
        open={Boolean(deletingBranch)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeletingBranch(null)
        }}
        title={t('branches.delete.title')}
        description={t('shared.deleteConfirm', { name: deletingBranch?.name ?? '' })}
        warningText={t('branches.delete.warning')}
        isPending={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
      />
    </Card>
  )
}
