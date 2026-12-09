import { zodResolver } from '@hookform/resolvers/zod'
import {
  Download,
  Eye,
  FileText,
  Loader2,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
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
  useCreateEmployeeDisciplinaryMutation,
  useDeleteDisciplinaryDocumentMutation,
  useDeleteEmployeeDisciplinaryMutation,
  useEmployeeDisciplinaryQuery,
  useMyDisciplinaryQuery,
  useUpdateEmployeeDisciplinaryMutation,
} from '@/features/employees/hooks/useEmployees'
import {
  DISCIPLINARY_LEVELS,
  type DisciplinaryLevel,
  type DisciplinaryRecord,
} from '@/features/employees/types/employee.types'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import i18n from '@/i18n'
import { getApiErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { openExternalUrl } from '@/lib/utils'

const MAX_DISCIPLINARY_FILE_BYTES = 5 * 1024 * 1024

const disciplinaryFormSchema = z
  .object({
    level: z.enum(DISCIPLINARY_LEVELS),
    issued_date: z
      .string()
      .trim()
      .min(
        1,
        zodMessage('fieldRequired', {
          field: employeeFieldName('fieldNames.disciplinaryIssuedDate'),
        }),
      )
      .regex(/^\d{4}-\d{2}-\d{2}$/, employeesZodMessage('validation.joinDateFormat')),
    valid_until: z
      .string()
      .trim()
      .refine(
        (v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v),
        employeesZodMessage('validation.joinDateFormat'),
      ),
    reason: z
      .string()
      .trim()
      .min(
        1,
        zodMessage('fieldRequired', {
          field: employeeFieldName('fieldNames.disciplinaryReason'),
        }),
      )
      .max(
        2000,
        zodMessage('fieldMaxLength', {
          field: employeeFieldName('fieldNames.disciplinaryReason'),
          max: 2000,
        }),
      ),
  })
  .superRefine((data, ctx) => {
    if (data.valid_until && data.issued_date && data.valid_until < data.issued_date) {
      ctx.addIssue({
        code: 'custom',
        path: ['valid_until'],
        message: i18n.t('disciplinary.validation.validUntilAfterIssued', { ns: 'employees' }),
      })
    }
  })

type DisciplinaryFormValues = z.infer<typeof disciplinaryFormSchema>

interface EmployeeDisciplinaryPanelProps {
  mode: 'employee' | 'me'
  employeeId?: string
  canManage: boolean
}

function getLevelBadgeVariant(level: DisciplinaryLevel): BadgeProps['variant'] {
  switch (level) {
    case 'VERBAL':
      return 'secondary'
    case 'SP1':
      return 'warning'
    case 'SP2':
    case 'SP3':
      return 'destructive'
    default:
      return 'secondary'
  }
}

function getTodayWIB(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function isDisciplinaryRecordActive(validUntil: string | null): boolean {
  if (!validUntil) return true
  return validUntil >= getTodayWIB()
}

export function EmployeeDisciplinaryPanel({
  mode,
  employeeId,
  canManage,
}: EmployeeDisciplinaryPanelProps) {
  const { t } = useTranslation('employees')

  const employeeQuery = useEmployeeDisciplinaryQuery(
    employeeId,
    mode === 'employee' && Boolean(employeeId),
  )
  const myQuery = useMyDisciplinaryQuery(mode === 'me')
  const query = mode === 'me' ? myQuery : employeeQuery
  const records = query.data ?? []

  const createMutation = useCreateEmployeeDisciplinaryMutation(employeeId ?? '')
  const updateMutation = useUpdateEmployeeDisciplinaryMutation(employeeId ?? '')
  const deleteDocMutation = useDeleteDisciplinaryDocumentMutation(employeeId ?? '')
  const deleteMutation = useDeleteEmployeeDisciplinaryMutation(employeeId ?? '')

  const [formOpen, setFormOpen] = useState(false)
  const [editingRecord, setEditingRecord] = useState<DisciplinaryRecord | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [previewRecord, setPreviewRecord] = useState<DisciplinaryRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<DisciplinaryRecord | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const form = useForm<DisciplinaryFormValues>({
    resolver: zodResolver(disciplinaryFormSchema),
    defaultValues: {
      level: 'SP1',
      issued_date: '',
      valid_until: '',
      reason: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  const openCreateDialog = () => {
    setEditingRecord(null)
    setSelectedFile(null)
    setFileError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    form.reset({
      level: 'SP1',
      issued_date: getTodayWIB(),
      valid_until: '',
      reason: '',
    })
    form.clearErrors()
    setFormOpen(true)
  }

  const openEditDialog = (rec: DisciplinaryRecord) => {
    setEditingRecord(rec)
    setSelectedFile(null)
    setFileError(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
    form.reset({
      level: rec.level,
      issued_date: rec.issued_date,
      valid_until: rec.valid_until ?? '',
      reason: rec.reason,
    })
    form.clearErrors()
    setFormOpen(true)
  }

  const handleFileChange = (fileList: FileList | null) => {
    setFileError(null)
    const file = fileList?.[0] ?? null
    if (!file) {
      setSelectedFile(null)
      return
    }
    if (file.type !== 'application/pdf') {
      setSelectedFile(null)
      setFileError(t('disciplinary.dialog.fileTypeInvalid'))
      return
    }
    if (file.size > MAX_DISCIPLINARY_FILE_BYTES) {
      setSelectedFile(null)
      setFileError(t('disciplinary.dialog.fileTooLarge'))
      return
    }
    setSelectedFile(file)
  }

  const onSubmit = async (values: DisciplinaryFormValues) => {
    if (!employeeId) return
    form.clearErrors('root')

    try {
      const payload = {
        level: values.level,
        issued_date: values.issued_date,
        valid_until: values.valid_until || null,
        reason: values.reason,
        file: selectedFile,
      }
      if (editingRecord) {
        await updateMutation.mutateAsync({ recordId: editingRecord.id, payload })
      } else {
        await createMutation.mutateAsync(payload)
      }
      setFormOpen(false)
      setEditingRecord(null)
      setSelectedFile(null)
    } catch (err) {
      applyEmployeeServerErrors(
        err,
        form.setError,
        ['level', 'issued_date', 'valid_until', 'reason'],
        getApiErrorMessage(err, t('disciplinary.dialog.saveFallback')),
      )
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !employeeId) return
    setDeleteError(null)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, t('disciplinary.deleteDialog.failedFallback')))
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle as="h2" className="flex items-center gap-2 text-lg">
              <ShieldAlert className="h-5 w-5 text-warning" aria-hidden="true" />
              {t('disciplinary.title')}
            </CardTitle>
            <CardDescription className="mt-1">
              {canManage ? t('disciplinary.subtitleHC') : t('disciplinary.subtitleMe')}
            </CardDescription>
          </div>
          {canManage && employeeId ? (
            <Button type="button" size="sm" onClick={openCreateDialog} className="shrink-0">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('disciplinary.addButton')}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {query.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, idx) => (
                <Skeleton key={idx} className="h-24 w-full rounded-lg" />
              ))}
            </div>
          ) : query.isError ? (
            <ErrorState
              title={t('disciplinary.loadErrorTitle')}
              message={getApiErrorMessage(query.error, t('disciplinary.loadErrorFallback'))}
              onRetry={() => {
                void query.refetch()
              }}
            />
          ) : records.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
              title={t('disciplinary.emptyTitle')}
              description={
                canManage ? t('disciplinary.emptyDescriptionHC') : t('disciplinary.emptyDescriptionMe')
              }
            />
          ) : (
            <div className="space-y-3">
              {records.map((rec) => {
                const isActive = isDisciplinaryRecordActive(rec.valid_until)
                return (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-border/80 bg-card p-4 shadow-xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={getLevelBadgeVariant(rec.level)}>
                          {t(`disciplinary.levels.${rec.level}`)}
                        </Badge>
                        <Badge variant={isActive ? 'default' : 'secondary'}>
                          {isActive ? t('disciplinary.status.active') : t('disciplinary.status.expired')}
                        </Badge>
                        <span className="text-xs font-medium text-muted-foreground">
                          {t('disciplinary.issuedOn', { date: formatDate(rec.issued_date) })}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          ·{' '}
                          {rec.valid_until
                            ? t('disciplinary.validUntil', { date: formatDate(rec.valid_until) })
                            : t('disciplinary.noExpiry')}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {rec.document_url ? (
                          <>
                            <IconButton
                              label={t('disciplinary.actions.previewPdf')}
                              icon={<Eye className="h-4 w-4" aria-hidden="true" />}
                              variant="ghost"
                              onClick={() => setPreviewRecord(rec)}
                            />
                            <IconButton
                              label={t('disciplinary.actions.downloadPdf')}
                              icon={<Download className="h-4 w-4" aria-hidden="true" />}
                              variant="ghost"
                              onClick={() => openExternalUrl(rec.document_url!)}
                            />
                          </>
                        ) : null}
                        {canManage ? (
                          <>
                            <IconButton
                              label={t('disciplinary.actions.edit')}
                              icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                              variant="ghost"
                              onClick={() => openEditDialog(rec)}
                            />
                            <IconButton
                              label={t('disciplinary.actions.delete')}
                              icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                              variant="ghost"
                              destructive
                              onClick={() => {
                                setDeleteError(null)
                                setDeleteTarget(rec)
                              }}
                            />
                          </>
                        ) : null}
                      </div>
                    </div>

                    <p className="mt-2.5 text-sm whitespace-pre-line text-foreground">
                      {rec.reason}
                    </p>

                    {rec.issued_by_name ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {t('disciplinary.issuedBy', { name: rec.issued_by_name })}
                      </p>
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingRecord
                ? t('disciplinary.dialog.editTitle')
                : t('disciplinary.dialog.createTitle')}
            </DialogTitle>
            <DialogDescription>{t('disciplinary.dialog.description')}</DialogDescription>
          </DialogHeader>

          <form
            onSubmit={form.handleSubmit(onSubmit)}
            onChange={() => form.clearErrors('root')}
            className="space-y-4"
            noValidate
          >
            {form.formState.errors.root?.message ? (
              <InlineAlert variant="destructive">{form.formState.errors.root.message}</InlineAlert>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="disciplinary-level">{t('disciplinary.dialog.levelLabel')}</Label>
              <Select id="disciplinary-level" {...form.register('level')}>
                {DISCIPLINARY_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {t(`disciplinary.levels.${lvl}`)}
                  </option>
                ))}
              </Select>
              {form.formState.errors.level?.message ? (
                <p className="text-xs text-destructive">{form.formState.errors.level.message}</p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="disciplinary-issued-date">
                  {t('disciplinary.dialog.issuedDateLabel')}
                </Label>
                <Input
                  id="disciplinary-issued-date"
                  type="date"
                  {...form.register('issued_date')}
                />
                {form.formState.errors.issued_date?.message ? (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.issued_date.message}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="disciplinary-valid-until">
                  {t('disciplinary.dialog.validUntilLabel')}
                </Label>
                <Input
                  id="disciplinary-valid-until"
                  type="date"
                  {...form.register('valid_until')}
                />
                {form.formState.errors.valid_until?.message ? (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.valid_until.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="disciplinary-reason">{t('disciplinary.dialog.reasonLabel')}</Label>
              <textarea
                id="disciplinary-reason"
                rows={4}
                placeholder={t('disciplinary.dialog.reasonPlaceholder')}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                {...form.register('reason')}
              />
              {form.formState.errors.reason?.message ? (
                <p className="text-xs text-destructive">{form.formState.errors.reason.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="disciplinary-file">{t('disciplinary.dialog.fileLabel')}</Label>
              <Input
                ref={fileInputRef}
                id="disciplinary-file"
                type="file"
                accept="application/pdf"
                onChange={(e) => handleFileChange(e.target.files)}
              />
              {editingRecord?.document_url && !selectedFile ? (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>{t('disciplinary.dialog.fileKeepExisting')}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-auto px-2 py-1 text-xs text-destructive hover:text-destructive"
                    disabled={deleteDocMutation.isPending || isSaving}
                    onClick={async () => {
                      if (!editingRecord) return
                      const updated = await deleteDocMutation.mutateAsync(editingRecord.id)
                      setEditingRecord(updated)
                    }}
                  >
                    {t('disciplinary.dialog.removePdf')}
                  </Button>
                </div>
              ) : null}
              {selectedFile ? (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('disciplinary.dialog.fileSelected', {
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
                {t('actions.cancel', { ns: 'common' })}
              </Button>
              <Button type="submit" disabled={isSaving || Boolean(fileError)}>
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    {t('disciplinary.dialog.saving')}
                  </>
                ) : editingRecord ? (
                  t('disciplinary.dialog.submitSave')
                ) : (
                  t('disciplinary.dialog.submitCreate')
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <FilePreviewDialog
        open={Boolean(previewRecord)}
        onOpenChange={(open) => {
          if (!open) setPreviewRecord(null)
        }}
        title={
          previewRecord
            ? `${t(`disciplinary.levels.${previewRecord.level}`)} — ${formatDate(previewRecord.issued_date)}`
            : t('disciplinary.title')
        }
        description={previewRecord?.reason ?? undefined}
        url={previewRecord?.document_url ?? null}
        fileName={previewRecord ? `${previewRecord.level}_${previewRecord.issued_date}.pdf` : null}
        mimeType="application/pdf"
      />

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
            <DialogTitle>{t('disciplinary.deleteDialog.title')}</DialogTitle>
            <DialogDescription>
              {deleteTarget
                ? t('disciplinary.deleteDialog.description', {
                    level: t(`disciplinary.levels.${deleteTarget.level}`),
                    date: formatDate(deleteTarget.issued_date),
                  })
                : ''}
            </DialogDescription>
          </DialogHeader>
          {deleteError ? <InlineAlert variant="destructive">{deleteError}</InlineAlert> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              {t('actions.cancel', { ns: 'common' })}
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
                  {t('disciplinary.deleteDialog.deleting')}
                </>
              ) : (
                t('disciplinary.deleteDialog.confirm')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
