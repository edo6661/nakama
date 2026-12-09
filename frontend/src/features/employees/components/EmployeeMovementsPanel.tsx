import { zodResolver } from '@hookform/resolvers/zod'
import {
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Download,
  Eye,
  FileText,
  History,
  Loader2,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Badge, type BadgeProps } from '@/components/ui/badge'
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
import { FilePreviewDialog } from '@/components/ui/file-preview-dialog'
import { IconButton } from '@/components/ui/icon-button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/state-views'
import {
  applyEmployeeServerErrors,
  employeeFieldName,
  employeesZodMessage,
} from '@/features/employees/components/employeeUtils'
import {
  useCreateEmployeeMovementMutation,
  useDeleteEmployeeMovementMutation,
  useEmployeeMovementsQuery,
  useMyMovementsQuery,
  useUpdateEmployeeMovementMutation,
} from '@/features/employees/hooks/useEmployees'
import {
  EMPLOYEE_MOVEMENT_TYPES,
  type EmployeeMovement,
  type EmployeeMovementType,
} from '@/features/employees/types/employee.types'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { cn, openExternalUrl } from '@/lib/utils'

const MAX_MOVEMENT_FILE_BYTES = 5 * 1024 * 1024
const ALLOWED_MOVEMENT_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png']

const movementFormSchema = z.object({
  movement_type: z.enum(EMPLOYEE_MOVEMENT_TYPES),
  effective_date: z
    .string()
    .trim()
    .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.effectiveDate') }))
    .regex(/^\d{4}-\d{2}-\d{2}$/, employeesZodMessage('validation.joinDateFormat')),
  from_label: z
    .string()
    .trim()
    .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.fromLabel') }))
    .max(
      200,
      zodMessage('fieldMaxLength', {
        field: employeeFieldName('fieldNames.fromLabel'),
        max: 200,
      }),
    ),
  to_label: z
    .string()
    .trim()
    .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.toLabel') }))
    .max(
      200,
      zodMessage('fieldMaxLength', {
        field: employeeFieldName('fieldNames.toLabel'),
        max: 200,
      }),
    ),
  notes: z
    .string()
    .trim()
    .max(
      2000,
      zodMessage('fieldMaxLength', {
        field: employeeFieldName('fieldNames.movementNotes'),
        max: 2000,
      }),
    ),
})

type MovementFormValues = z.infer<typeof movementFormSchema>

interface EmployeeMovementsPanelProps {
  mode: 'employee' | 'me'
  employeeId?: string
  canManage: boolean
}

function getMovementBadgeVariant(type: EmployeeMovementType): BadgeProps['variant'] {
  switch (type) {
    case 'PROMOTION':
      return 'success'
    case 'MUTATION':
      return 'default'
    case 'SALARY_ADJUSTMENT':
      return 'warning'
    case 'DEMOTION':
      return 'destructive'
    default:
      return 'secondary'
  }
}

function getMovementIcon(type: EmployeeMovementType) {
  switch (type) {
    case 'PROMOTION':
      return TrendingUp
    case 'MUTATION':
      return Repeat
    case 'SALARY_ADJUSTMENT':
      return ArrowUpRight
    case 'DEMOTION':
      return TrendingDown
    default:
      return Briefcase
  }
}

function getMovementDotStyle(type: EmployeeMovementType): string {
  switch (type) {
    case 'PROMOTION':
      return 'border-success/50 bg-success/10 text-success'
    case 'MUTATION':
      return 'border-info/50 bg-info/10 text-info'
    case 'SALARY_ADJUSTMENT':
      return 'border-warning/50 bg-warning/10 text-warning'
    case 'DEMOTION':
      return 'border-destructive/50 bg-destructive/10 text-destructive'
    default:
      return 'border-border bg-muted text-muted-foreground'
  }
}

export function EmployeeMovementsPanel({
  mode,
  employeeId,
  canManage,
}: EmployeeMovementsPanelProps) {
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')

  const isEmployeeMode = mode === 'employee'
  const employeeMovementsQuery = useEmployeeMovementsQuery(
    employeeId,
    isEmployeeMode && Boolean(employeeId),
  )
  const myMovementsQuery = useMyMovementsQuery(!isEmployeeMode)

  const activeQuery = isEmployeeMode ? employeeMovementsQuery : myMovementsQuery
  const movements = activeQuery.data ?? []

  const targetEmployeeId = employeeId ?? ''
  const createMutation = useCreateEmployeeMovementMutation(targetEmployeeId)
  const updateMutation = useUpdateEmployeeMovementMutation(targetEmployeeId)
  const deleteMutation = useDeleteEmployeeMovementMutation(targetEmployeeId)

  const [formOpen, setFormOpen] = useState(false)
  const [editingMovement, setEditingMovement] = useState<EmployeeMovement | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [previewTarget, setPreviewTarget] = useState<EmployeeMovement | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<EmployeeMovement | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const form = useForm<MovementFormValues>({
    resolver: zodResolver(movementFormSchema),
    defaultValues: {
      movement_type: 'PROMOTION',
      effective_date: '',
      from_label: '',
      to_label: '',
      notes: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  const openCreateDialog = () => {
    setEditingMovement(null)
    setSelectedFile(null)
    setFileError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    form.reset({
      movement_type: 'PROMOTION',
      effective_date: '',
      from_label: '',
      to_label: '',
      notes: '',
    })
    form.clearErrors()
    setFormOpen(true)
  }

  const openEditDialog = (movement: EmployeeMovement) => {
    setEditingMovement(movement)
    setSelectedFile(null)
    setFileError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    form.reset({
      movement_type: movement.movement_type,
      effective_date: movement.effective_date,
      from_label: movement.from_label,
      to_label: movement.to_label,
      notes: movement.notes ?? '',
    })
    form.clearErrors()
    setFormOpen(true)
  }

  const handleFileChange = (file: File | null) => {
    setFileError(null)
    if (!file) {
      setSelectedFile(null)
      return
    }
    if (!ALLOWED_MOVEMENT_MIME_TYPES.includes(file.type)) {
      setSelectedFile(null)
      setFileError(t('movements.dialog.fileTypeInvalid'))
      return
    }
    if (file.size > MAX_MOVEMENT_FILE_BYTES) {
      setSelectedFile(null)
      setFileError(t('movements.dialog.fileTooLarge'))
      return
    }
    setSelectedFile(file)
  }

  const onSubmit = async (values: MovementFormValues) => {
    if (!employeeId) return
    form.clearErrors('root')

    const payload = {
      movement_type: values.movement_type,
      effective_date: values.effective_date,
      from_label: values.from_label.trim(),
      to_label: values.to_label.trim(),
      notes: values.notes.trim() || null,
      file: selectedFile,
    }

    try {
      if (editingMovement) {
        await updateMutation.mutateAsync({
          movementId: editingMovement.id,
          payload,
        })
      } else {
        await createMutation.mutateAsync(payload)
      }
      setFormOpen(false)
      setEditingMovement(null)
      setSelectedFile(null)
    } catch (err) {
      applyEmployeeServerErrors(
        err,
        form.setError,
        ['movement_type', 'effective_date', 'from_label', 'to_label', 'notes'],
        getApiErrorMessage(err, t('movements.dialog.saveFallback')),
      )
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleteError(null)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, t('movements.deleteDialog.failedFallback')))
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">{t('movements.title')}</CardTitle>
          <CardDescription>
            {canManage ? t('movements.subtitleHC') : t('movements.subtitleEmployee')}
          </CardDescription>
        </div>
        {canManage && employeeId ? (
          <Button type="button" size="sm" onClick={openCreateDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('movements.addButton')}
          </Button>
        ) : null}
      </CardHeader>

      <CardContent>
        {activeQuery.isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : activeQuery.isError ? (
          <ErrorState
            title={t('movements.loadErrorTitle')}
            message={getApiErrorMessage(activeQuery.error, t('movements.loadErrorFallback'))}
            onRetry={() => {
              void activeQuery.refetch()
            }}
          />
        ) : movements.length === 0 ? (
          <EmptyState
            icon={<History className="h-6 w-6" aria-hidden="true" />}
            title={t('movements.emptyTitle')}
            description={
              canManage ? t('movements.emptyDescriptionHC') : t('movements.emptyDescriptionEmployee')
            }
          />
        ) : (
          <ol className="relative space-y-6 before:absolute before:bottom-3 before:left-4 before:top-3 before:w-px before:bg-border">
            {movements.map((item) => {
              const Icon = getMovementIcon(item.movement_type)
              const typeLabel = t(`movements.types.${item.movement_type}`)
              const formattedDate = formatDate(item.effective_date)

              return (
                <li key={item.id} className="relative pl-11">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute left-0 top-1 flex h-8 w-8 items-center justify-center rounded-full border',
                      getMovementDotStyle(item.movement_type),
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>

                  <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={getMovementBadgeVariant(item.movement_type)}>
                          {typeLabel}
                        </Badge>
                        <span className="text-xs font-medium text-muted-foreground">
                          {t('movements.effectivePrefix', { date: formattedDate })}
                        </span>
                        {item.document_url ? (
                          <Badge variant="outline" className="gap-1">
                            <FileText className="h-3 w-3" aria-hidden="true" />
                            {t('movements.skAttached')}
                          </Badge>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1 self-end sm:self-auto">
                        {item.document_url ? (
                          <>
                            <IconButton
                              label={t('movements.viewSk')}
                              icon={<Eye className="h-4 w-4" aria-hidden="true" />}
                              variant="ghost"
                              onClick={() => setPreviewTarget(item)}
                            />
                            <IconButton
                              label={t('movements.downloadSk')}
                              icon={<Download className="h-4 w-4" aria-hidden="true" />}
                              variant="ghost"
                              onClick={() => openExternalUrl(item.document_url!)}
                            />
                          </>
                        ) : null}
                        {canManage ? (
                          <>
                            <IconButton
                              label={t('movements.editAction')}
                              icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                              variant="ghost"
                              onClick={() => openEditDialog(item)}
                            />
                            <IconButton
                              label={t('movements.deleteAction')}
                              icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                              variant="ghost"
                              destructive
                              onClick={() => {
                                setDeleteError(null)
                                setDeleteTarget(item)
                              }}
                            />
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                      <span className="rounded-md bg-muted/60 px-2.5 py-1 font-medium text-muted-foreground">
                        {item.from_label}
                      </span>
                      <ArrowRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <span className="rounded-md bg-primary/10 px-2.5 py-1 font-semibold text-foreground">
                        {item.to_label}
                      </span>
                    </div>

                    {item.notes ? (
                      <p className="mt-2.5 whitespace-pre-line text-sm text-muted-foreground">
                        {item.notes}
                      </p>
                    ) : null}

                    {item.created_by_name ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {t('movements.recordedBy', { name: item.created_by_name })}
                      </p>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ol>
        )}
      </CardContent>

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          setFormOpen(open)
          if (!open) {
            setEditingMovement(null)
            setSelectedFile(null)
            setFileError(null)
            form.clearErrors()
          }
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingMovement ? t('movements.dialog.editTitle') : t('movements.dialog.createTitle')}
            </DialogTitle>
            <DialogDescription>{t('movements.dialog.description')}</DialogDescription>
          </DialogHeader>

          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            {form.formState.errors.root?.message ? (
              <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="movement-type">{t('movements.dialog.typeLabel')}</Label>
                <Select
                  id="movement-type"
                  {...form.register('movement_type', {
                    onChange: () => form.clearErrors('root'),
                  })}
                >
                  {EMPLOYEE_MOVEMENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`movements.types.${type}`)}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="movement-effective-date">
                  {t('movements.dialog.effectiveDateLabel')}
                </Label>
                <Input
                  id="movement-effective-date"
                  type="date"
                  {...form.register('effective_date', {
                    onChange: () => form.clearErrors('root'),
                  })}
                />
                {form.formState.errors.effective_date ? (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.effective_date.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="movement-from">{t('movements.dialog.fromLabel')}</Label>
              <Input
                id="movement-from"
                placeholder={t('movements.dialog.fromPlaceholder')}
                {...form.register('from_label', {
                  onChange: () => form.clearErrors('root'),
                })}
              />
              {form.formState.errors.from_label ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.from_label.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="movement-to">{t('movements.dialog.toLabel')}</Label>
              <Input
                id="movement-to"
                placeholder={t('movements.dialog.toPlaceholder')}
                {...form.register('to_label', {
                  onChange: () => form.clearErrors('root'),
                })}
              />
              {form.formState.errors.to_label ? (
                <p className="text-xs text-destructive">{form.formState.errors.to_label.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="movement-notes">{t('movements.dialog.notesLabel')}</Label>
              <textarea
                id="movement-notes"
                rows={3}
                placeholder={t('movements.dialog.notesPlaceholder')}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                {...form.register('notes', {
                  onChange: () => form.clearErrors('root'),
                })}
              />
              {form.formState.errors.notes ? (
                <p className="text-xs text-destructive">{form.formState.errors.notes.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="movement-file">{t('movements.dialog.fileLabel')}</Label>
              <Input
                ref={fileInputRef}
                id="movement-file"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => {
                  form.clearErrors('root')
                  handleFileChange(e.target.files?.[0] ?? null)
                }}
              />
              {editingMovement?.document_url && !selectedFile ? (
                <p className="text-xs text-muted-foreground">
                  {t('movements.dialog.fileKeepExisting')}
                </p>
              ) : null}
              {selectedFile ? (
                <p className="text-xs text-muted-foreground">
                  {t('movements.dialog.fileSelected', {
                    name: selectedFile.name,
                    size: Math.max(1, Math.round(selectedFile.size / 1024)),
                  })}
                </p>
              ) : null}
              {fileError ? <p className="text-xs text-destructive">{fileError}</p> : null}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
                disabled={isSaving}
              >
                {tCommon('actions.cancel')}
              </Button>
              <Button type="submit" disabled={isSaving || Boolean(fileError)}>
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    {t('movements.dialog.saving')}
                  </>
                ) : editingMovement ? (
                  t('movements.dialog.submitSave')
                ) : (
                  t('movements.dialog.submitCreate')
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
            setDeleteError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('movements.deleteDialog.title')}</DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? t('movements.deleteDialog.description', {
                    type: t(`movements.types.${deleteTarget.movement_type}`),
                    from: deleteTarget.from_label,
                    to: deleteTarget.to_label,
                  })
                : ''}
            </DialogDescription>
          </DialogHeader>
          {deleteError ? <InlineAlert>{deleteError}</InlineAlert> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={handleConfirmDelete}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('movements.deleteDialog.deleting')}
                </>
              ) : (
                t('movements.deleteDialog.confirm')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <FilePreviewDialog
        open={Boolean(previewTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setPreviewTarget(null)
          }
        }}
        url={previewTarget?.document_url ?? null}
        title={
          previewTarget
            ? t('movements.previewTitle', {
                type: t(`movements.types.${previewTarget.movement_type}`),
                date: formatDate(previewTarget.effective_date),
              })
            : ''
        }
      />
    </Card>
  )
}
