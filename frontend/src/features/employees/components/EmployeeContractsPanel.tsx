import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertTriangle,
  Download,
  Eye,
  FileText,
  Loader2,
  Pencil,
  Plus,
  ScrollText,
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  applyEmployeeServerErrors,
  employeeFieldName,
  employeesZodMessage,
} from '@/features/employees/components/employeeUtils'
import {
  useCreateEmployeeContractMutation,
  useDeleteContractDocumentMutation,
  useDeleteEmployeeContractMutation,
  useEmployeeContractsQuery,
  useMyContractsQuery,
  useUpdateEmployeeContractMutation,
} from '@/features/employees/hooks/useEmployees'
import {
  EMPLOYEE_CONTRACT_STATUSES,
  EMPLOYEE_CONTRACT_TYPES,
  type EmployeeContract,
  type EmployeeContractStatus,
} from '@/features/employees/types/employee.types'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { openExternalUrl } from '@/lib/utils'

const MAX_CONTRACT_PDF_BYTES = 5 * 1024 * 1024

const contractFormSchema = z
  .object({
    contract_type: z.enum(EMPLOYEE_CONTRACT_TYPES),
    contract_number: z
      .string()
      .trim()
      .min(
        1,
        zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.contractNumber') }),
      )
      .max(
        100,
        zodMessage('fieldMaxLength', {
          field: employeeFieldName('fieldNames.contractNumber'),
          max: 100,
        }),
      ),
    start_date: z
      .string()
      .trim()
      .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.startDate') }))
      .regex(/^\d{4}-\d{2}-\d{2}$/, employeesZodMessage('validation.joinDateFormat')),
    end_date: z
      .string()
      .trim()
      .refine(
        (v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v),
        employeesZodMessage('validation.joinDateFormat'),
      ),
    status: z.enum(EMPLOYEE_CONTRACT_STATUSES),
    notes: z
      .string()
      .trim()
      .max(
        2000,
        zodMessage('fieldMaxLength', {
          field: employeeFieldName('fieldNames.contractNotes'),
          max: 2000,
        }),
      ),
  })
  .superRefine((data, ctx) => {
    if (data.contract_type !== 'PKWTT' && !data.end_date) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_date'],
        message: i18n.t('contracts.validation.endDateRequired', { ns: 'employees' }),
      })
    }
    if (
      data.end_date &&
      /^\d{4}-\d{2}-\d{2}$/.test(data.start_date) &&
      /^\d{4}-\d{2}-\d{2}$/.test(data.end_date) &&
      data.end_date < data.start_date
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['end_date'],
        message: i18n.t('contracts.validation.endDateAfterStart', { ns: 'employees' }),
      })
    }
  })

type ContractFormValues = z.infer<typeof contractFormSchema>

function getContractStatusBadgeVariant(
  status: EmployeeContractStatus,
): NonNullable<BadgeProps['variant']> {
  switch (status) {
    case 'ACTIVE':
      return 'success'
    case 'EXPIRED':
      return 'destructive'
    case 'RENEWED':
      return 'secondary'
    case 'TERMINATED':
      return 'outline'
    default:
      return 'outline'
  }
}

function isExpiringSoon(contract: EmployeeContract): boolean {
  return (
    contract.status === 'ACTIVE' &&
    contract.days_remaining !== null &&
    contract.days_remaining !== undefined &&
    contract.days_remaining <= 30
  )
}

interface EmployeeContractsPanelProps {
  mode: 'employee' | 'me'
  employeeId?: string
  canManage?: boolean
}

export function EmployeeContractsPanel({
  mode,
  employeeId,
  canManage = false,
}: EmployeeContractsPanelProps) {
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')

  const isMe = mode === 'me'
  const employeeContractsQuery = useEmployeeContractsQuery(employeeId, !isMe)
  const myContractsQuery = useMyContractsQuery(isMe)
  const activeQuery = isMe ? myContractsQuery : employeeContractsQuery

  const createMutation = useCreateEmployeeContractMutation(employeeId ?? '')
  const updateMutation = useUpdateEmployeeContractMutation(employeeId ?? '')
  const deleteDocMutation = useDeleteContractDocumentMutation(employeeId ?? '')
  const deleteMutation = useDeleteEmployeeContractMutation(employeeId ?? '')

  const isSaving = createMutation.isPending || updateMutation.isPending
  const isDeleting = deleteMutation.isPending

  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingContract, setEditingContract] = useState<EmployeeContract | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [previewContract, setPreviewContract] = useState<EmployeeContract | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<EmployeeContract | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const form = useForm<ContractFormValues>({
    resolver: zodResolver(contractFormSchema),
    defaultValues: {
      contract_type: 'PKWT',
      contract_number: '',
      start_date: '',
      end_date: '',
      status: 'ACTIVE',
      notes: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)
  const watchedType = form.watch('contract_type')

  const resetFileInput = () => {
    setSelectedFile(null)
    setFileError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const openCreateDialog = () => {
    setEditingContract(null)
    form.reset({
      contract_type: 'PKWT',
      contract_number: '',
      start_date: '',
      end_date: '',
      status: 'ACTIVE',
      notes: '',
    })
    form.clearErrors()
    resetFileInput()
    setDialogOpen(true)
  }

  const openEditDialog = (contract: EmployeeContract) => {
    setEditingContract(contract)
    form.reset({
      contract_type: contract.contract_type,
      contract_number: contract.contract_number,
      start_date: contract.start_date,
      end_date: contract.end_date ?? '',
      status: contract.status,
      notes: contract.notes ?? '',
    })
    form.clearErrors()
    resetFileInput()
    setDialogOpen(true)
  }

  const handleFileChange = (fileList: FileList | null) => {
    form.clearErrors('root')
    const file = fileList?.[0] ?? null
    if (!file) {
      setSelectedFile(null)
      setFileError(null)
      return
    }
    const isPdfMime =
      file.type === 'application/pdf' ||
      (file.type === '' && file.name.toLowerCase().endsWith('.pdf'))
    if (!isPdfMime) {
      setSelectedFile(null)
      setFileError(t('contracts.validation.invalidPdfType'))
      return
    }
    if (file.size <= 0 || file.size > MAX_CONTRACT_PDF_BYTES) {
      setSelectedFile(null)
      setFileError(t('contracts.validation.maxSize'))
      return
    }
    setSelectedFile(file)
    setFileError(null)
  }

  const onSubmitContract = form.handleSubmit(async (values) => {
    const payload = {
      contract_type: values.contract_type,
      contract_number: values.contract_number.trim(),
      start_date: values.start_date,
      end_date: values.end_date ? values.end_date : null,
      status: values.status,
      notes: values.notes ? values.notes.trim() : null,
      file: selectedFile,
    }

    try {
      if (editingContract) {
        await updateMutation.mutateAsync({
          contractId: editingContract.id,
          payload,
        })
      } else {
        await createMutation.mutateAsync(payload)
      }
      setDialogOpen(false)
      setEditingContract(null)
      resetFileInput()
    } catch (err) {
      applyEmployeeServerErrors(
        err,
        form.setError,
        ['contract_type', 'contract_number', 'start_date', 'end_date', 'status', 'notes'],
        t(
          editingContract
            ? 'toast.contracts.updateFailedFallback'
            : 'toast.contracts.createFailedFallback',
        ),
      )
    }
  })

  const handleSubmitForm = (e: React.FormEvent<HTMLFormElement>) => {
    void onSubmitContract(e)
  }

  const handleRemoveExistingDocument = async () => {
    if (!editingContract) return
    form.clearErrors('root')
    try {
      const updated = await deleteDocMutation.mutateAsync(editingContract.id)
      setEditingContract(updated)
    } catch (err) {
      form.setError('root', {
        message: getApiErrorMessage(err, t('toast.contracts.documentDeleteFailedFallback')),
      })
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleteError(null)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, t('toast.contracts.deleteFailedFallback')))
    }
  }

  const contracts = activeQuery.data ?? []

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle as="h2" className="flex items-center gap-2 text-lg">
              <ScrollText className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('contracts.title')}
            </CardTitle>
            <CardDescription className="mt-1">{t('contracts.subtitle')}</CardDescription>
          </div>
          {canManage ? (
            <Button size="sm" onClick={openCreateDialog}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('contracts.addButton')}
            </Button>
          ) : null}
        </CardHeader>

        <CardContent>
          {activeQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : activeQuery.isError ? (
            <ErrorState
              title={t('contracts.loadErrorTitle')}
              message={getApiErrorMessage(activeQuery.error, t('contracts.loadErrorFallback'))}
              onRetry={() => {
                void activeQuery.refetch()
              }}
            />
          ) : contracts.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" aria-hidden="true" />}
              title={t('contracts.emptyTitle')}
              description={t('contracts.emptyDescription')}
              actionLabel={canManage ? t('contracts.addButton') : undefined}
              actionIcon={canManage ? <Plus className="h-4 w-4" aria-hidden="true" /> : undefined}
              actionVariant="outline"
              onAction={canManage ? openCreateDialog : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('contracts.columns.number')}</TableHead>
                    <TableHead>{t('contracts.columns.type')}</TableHead>
                    <TableHead>{t('contracts.columns.period')}</TableHead>
                    <TableHead>{t('contracts.columns.status')}</TableHead>
                    <TableHead>{t('contracts.columns.document')}</TableHead>
                    {canManage ? (
                      <TableHead className="text-right">{tCommon('labels.actions')}</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contracts.map((contract) => {
                    const expiring = isExpiringSoon(contract)
                    const daysRemaining = contract.days_remaining ?? null
                    const startFormatted = formatDate(contract.start_date, {
                      fallback: contract.start_date,
                      day: 'numeric',
                      englishLocale: 'en-US',
                    })
                    const endFormatted = contract.end_date
                      ? formatDate(contract.end_date, {
                          fallback: contract.end_date,
                          day: 'numeric',
                          englishLocale: 'en-US',
                        })
                      : t('contracts.indefinite')

                    return (
                      <TableRow key={contract.id}>
                        <TableCell className="max-w-[240px]">
                          <p className="truncate font-mono text-sm font-medium text-foreground">
                            {contract.contract_number}
                          </p>
                          {contract.notes ? (
                            <p className="truncate text-xs text-muted-foreground" title={contract.notes}>
                              {contract.notes}
                            </p>
                          ) : null}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {t(`contracts.types.${contract.contract_type}`)}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                          {startFormatted} &ndash; {endFormatted}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={getContractStatusBadgeVariant(contract.status)}>
                              {t(`contracts.statuses.${contract.status}`)}
                            </Badge>
                            {expiring ? (
                              <Badge
                                variant={
                                  daysRemaining !== null && daysRemaining <= 7
                                    ? 'destructive'
                                    : 'warning'
                                }
                              >
                                <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                {daysRemaining !== null && daysRemaining < 0
                                  ? t('contracts.overdueBadge')
                                  : t('contracts.expiringBadge', { count: daysRemaining ?? 0 })}
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell>
                          {contract.document_url ? (
                            <div className="flex items-center gap-1">
                              <IconButton
                                label={t('contracts.actions.previewPdf')}
                                aria-label={`${t('contracts.actions.previewPdf')} ${contract.contract_number}`}
                                icon={<Eye className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setPreviewContract(contract)}
                              />
                              <IconButton
                                label={t('contracts.actions.downloadPdf')}
                                aria-label={`${t('contracts.actions.downloadPdf')} ${contract.contract_number}`}
                                icon={<Download className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => {
                                  if (contract.document_url) {
                                    openExternalUrl(contract.document_url)
                                  }
                                }}
                              />
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              {t('contracts.noPdf')}
                            </span>
                          )}
                        </TableCell>
                        {canManage ? (
                          <TableCell className="text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              <IconButton
                                label={t('contracts.actions.edit')}
                                aria-label={`${t('contracts.actions.edit')} ${contract.contract_number}`}
                                icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => openEditDialog(contract)}
                              />
                              <IconButton
                                label={t('contracts.actions.delete')}
                                aria-label={`${t('contracts.actions.delete')} ${contract.contract_number}`}
                                destructive
                                icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => {
                                  setDeleteError(null)
                                  setDeleteTarget(contract)
                                }}
                              />
                            </div>
                          </TableCell>
                        ) : null}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingContract ? t('contracts.dialog.editTitle') : t('contracts.dialog.createTitle')}
            </DialogTitle>
            <DialogDescription>
              {editingContract
                ? t('contracts.dialog.editDescription')
                : t('contracts.dialog.createDescription')}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitForm} className="flex flex-col gap-4">
            {form.formState.errors.root?.message ? (
              <InlineAlert variant="destructive">{form.formState.errors.root.message}</InlineAlert>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="contract-type-select">{t('contracts.fields.type')}</Label>
                <Select
                  id="contract-type-select"
                  {...form.register('contract_type', {
                    onChange: () => form.clearErrors('root'),
                  })}
                >
                  {EMPLOYEE_CONTRACT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`contracts.types.${type}`)}
                    </option>
                  ))}
                </Select>
                {form.formState.errors.contract_type ? (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.contract_type.message}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="contract-status-select">{t('contracts.fields.status')}</Label>
                <Select
                  id="contract-status-select"
                  {...form.register('status', {
                    onChange: () => form.clearErrors('root'),
                  })}
                >
                  {EMPLOYEE_CONTRACT_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {t(`contracts.statuses.${status}`)}
                    </option>
                  ))}
                </Select>
                {form.formState.errors.status ? (
                  <p className="text-xs text-destructive">{form.formState.errors.status.message}</p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="contract-number-input">{t('contracts.fields.number')}</Label>
              <Input
                id="contract-number-input"
                placeholder={t('contracts.dialog.numberPlaceholder')}
                {...form.register('contract_number', {
                  onChange: () => form.clearErrors('root'),
                })}
              />
              {form.formState.errors.contract_number ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.contract_number.message}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="contract-start-date">{t('contracts.fields.startDate')}</Label>
                <Input
                  id="contract-start-date"
                  type="date"
                  {...form.register('start_date', {
                    onChange: () => form.clearErrors('root'),
                  })}
                />
                {form.formState.errors.start_date ? (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.start_date.message}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="contract-end-date">
                  {watchedType === 'PKWTT'
                    ? t('contracts.fields.endDateOptional')
                    : t('contracts.fields.endDate')}
                </Label>
                <Input
                  id="contract-end-date"
                  type="date"
                  {...form.register('end_date', {
                    onChange: () => form.clearErrors('root'),
                  })}
                />
                {form.formState.errors.end_date ? (
                  <p className="text-xs text-destructive">
                    {form.formState.errors.end_date.message}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="contract-notes-input">{t('contracts.fields.notes')}</Label>
              <textarea
                id="contract-notes-input"
                rows={2}
                placeholder={t('contracts.dialog.notesPlaceholder')}
                className="flex min-h-[72px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                {...form.register('notes', {
                  onChange: () => form.clearErrors('root'),
                })}
              />
              {form.formState.errors.notes ? (
                <p className="text-xs text-destructive">{form.formState.errors.notes.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="contract-pdf-input">{t('contracts.fields.pdfFile')}</Label>
              {editingContract?.document_url ? (
                <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
                  <span className="truncate text-foreground">
                    {t('contracts.dialog.existingPdf')}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      void handleRemoveExistingDocument()
                    }}
                    disabled={deleteDocMutation.isPending || isSaving}
                    className="h-7 px-2 text-destructive hover:text-destructive"
                  >
                    {deleteDocMutation.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {t('contracts.dialog.removePdf')}
                  </Button>
                </div>
              ) : null}
              <Input
                ref={fileInputRef}
                id="contract-pdf-input"
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => handleFileChange(e.target.files)}
              />
              <p className="text-xs text-muted-foreground">{t('contracts.dialog.pdfHint')}</p>
              {fileError ? <p className="text-xs text-destructive">{fileError}</p> : null}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isSaving}
              >
                {tCommon('actions.cancel')}
              </Button>
              <Button type="submit" disabled={isSaving || Boolean(fileError)}>
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    {t('contracts.dialog.saving')}
                  </>
                ) : editingContract ? (
                  t('contracts.dialog.saveSubmit')
                ) : (
                  t('contracts.dialog.createSubmit')
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <FilePreviewDialog
        open={Boolean(previewContract)}
        onOpenChange={(open) => {
          if (!open) setPreviewContract(null)
        }}
        title={previewContract?.contract_number ?? t('contracts.title')}
        description={
          previewContract
            ? `${t(`contracts.types.${previewContract.contract_type}`)} · ${t(`contracts.statuses.${previewContract.status}`)}`
            : undefined
        }
        url={previewContract?.document_url ?? null}
        fileName={previewContract ? `${previewContract.contract_number}.pdf` : null}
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
            <DialogTitle>{t('contracts.deleteDialog.title')}</DialogTitle>
            <DialogDescription>
              {t('contracts.deleteDialog.description', {
                number: deleteTarget?.contract_number ?? '',
              })}
            </DialogDescription>
          </DialogHeader>

          {deleteError ? <InlineAlert variant="destructive">{deleteError}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeleting}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                void handleConfirmDelete()
              }}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('contracts.deleteDialog.deleting')}
                </>
              ) : (
                tCommon('actions.delete')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
