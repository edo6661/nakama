import { zodResolver } from '@hookform/resolvers/zod'
import { Download, Eye, FileText, FolderOpen, Loader2, Plus, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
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
} from '@/features/employees/components/employeeUtils'
import {
  useDeleteEmployeeDocumentMutation,
  useDeleteMyDocumentMutation,
  useEmployeeDocumentsQuery,
  useMyDocumentsQuery,
  useUploadEmployeeDocumentMutation,
  useUploadMyDocumentMutation,
} from '@/features/employees/hooks/useEmployees'
import {
  EMPLOYEE_DOC_TYPES,
  type EmployeeDocument,
  type EmployeeDocumentType,
} from '@/features/employees/types/employee.types'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'
import { formatPreviewFileSize } from '@/lib/filePreview'
import { formatDate } from '@/lib/format'
import { openExternalUrl } from '@/lib/utils'

const MAX_DOC_BYTES = 5 * 1024 * 1024
const ACCEPTED_DOC_MIME_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png'])

const uploadDocumentSchema = z.object({
  doc_type: z.enum(EMPLOYEE_DOC_TYPES),
  title: z
    .string()
    .trim()
    .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.docTitle') }))
    .max(
      150,
      zodMessage('fieldMaxLength', {
        field: employeeFieldName('fieldNames.docTitle'),
        max: 150,
      }),
    ),
})

type UploadDocumentFormValues = z.infer<typeof uploadDocumentSchema>

interface EmployeeDocumentsPanelProps {
  mode: 'employee' | 'me'
  employeeId?: string
  canManage?: boolean
}

export function EmployeeDocumentsPanel({
  mode,
  employeeId,
  canManage = true,
}: EmployeeDocumentsPanelProps) {
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')

  const isMe = mode === 'me'
  const employeeDocsQuery = useEmployeeDocumentsQuery(employeeId, !isMe)
  const myDocsQuery = useMyDocumentsQuery(isMe)
  const activeQuery = isMe ? myDocsQuery : employeeDocsQuery

  const uploadEmployeeDocMutation = useUploadEmployeeDocumentMutation(employeeId ?? '')
  const uploadMyDocMutation = useUploadMyDocumentMutation()
  const deleteEmployeeDocMutation = useDeleteEmployeeDocumentMutation(employeeId ?? '')
  const deleteMyDocMutation = useDeleteMyDocumentMutation()

  const isUploading = isMe ? uploadMyDocMutation.isPending : uploadEmployeeDocMutation.isPending
  const isDeleting = isMe ? deleteMyDocMutation.isPending : deleteEmployeeDocMutation.isPending

  const [uploadOpen, setUploadOpen] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [previewDoc, setPreviewDoc] = useState<EmployeeDocument | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<EmployeeDocument | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const form = useForm<UploadDocumentFormValues>({
    resolver: zodResolver(uploadDocumentSchema),
    defaultValues: {
      doc_type: 'KTP',
      title: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  const openUploadDialog = () => {
    form.reset({ doc_type: 'KTP', title: '' })
    form.clearErrors()
    setSelectedFile(null)
    setFileError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
    setUploadOpen(true)
  }

  const handleFileChange = (fileList: FileList | null) => {
    form.clearErrors('root')
    const file = fileList?.[0] ?? null
    if (!file) {
      setSelectedFile(null)
      setFileError(null)
      return
    }
    if (!ACCEPTED_DOC_MIME_TYPES.has(file.type)) {
      setSelectedFile(null)
      setFileError(t('documents.validation.invalidType'))
      return
    }
    if (file.size <= 0 || file.size > MAX_DOC_BYTES) {
      setSelectedFile(null)
      setFileError(t('documents.validation.maxSize'))
      return
    }
    setSelectedFile(file)
    setFileError(null)
  }

  const onSubmitUpload = form.handleSubmit(async (values) => {
    if (!selectedFile) {
      setFileError(t('documents.validation.fileRequired'))
      return
    }
    form.clearErrors('root')
    try {
      const payload = {
        doc_type: values.doc_type as EmployeeDocumentType,
        title: values.title.trim(),
        file: selectedFile,
      }
      if (isMe) {
        await uploadMyDocMutation.mutateAsync(payload)
      } else {
        await uploadEmployeeDocMutation.mutateAsync(payload)
      }
      setUploadOpen(false)
    } catch (err) {
      applyEmployeeServerErrors(
        err,
        form.setError,
        ['doc_type', 'title'],
        t('toast.documents.uploadFailedFallback'),
      )
    }
  })

  const handleUploadSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (!selectedFile && !fileError) {
      setFileError(t('documents.validation.fileRequired'))
    }
    void onSubmitUpload(e)
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setDeleteError(null)
    try {
      if (isMe) {
        await deleteMyDocMutation.mutateAsync(deleteTarget.id)
      } else {
        await deleteEmployeeDocMutation.mutateAsync(deleteTarget.id)
      }
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, t('toast.documents.deleteFailedFallback')))
    }
  }

  const docs = activeQuery.data ?? []

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('documents.title')}
            </CardTitle>
            <CardDescription className="mt-1">{t('documents.subtitle')}</CardDescription>
          </div>

          {canManage ? (
            <Button onClick={openUploadDialog}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('documents.uploadButton')}
            </Button>
          ) : null}
        </CardHeader>

        <CardContent>
          {activeQuery.isLoading ? (
            <div className="flex flex-col gap-2.5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : activeQuery.isError ? (
            <ErrorState
              title={t('documents.loadErrorTitle')}
              message={getApiErrorMessage(activeQuery.error, t('documents.loadErrorFallback'))}
              onRetry={() => {
                void activeQuery.refetch()
              }}
            />
          ) : docs.length === 0 ? (
            <EmptyState
              icon={<FolderOpen className="h-6 w-6" aria-hidden="true" />}
              title={t('documents.emptyTitle')}
              description={t('documents.emptyDescription')}
              actionLabel={canManage ? t('documents.uploadButton') : undefined}
              actionIcon={canManage ? <Upload className="h-4 w-4" aria-hidden="true" /> : undefined}
              actionVariant="outline"
              onAction={canManage ? openUploadDialog : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('documents.columns.title')}</TableHead>
                    <TableHead>{t('documents.columns.type')}</TableHead>
                    <TableHead>{t('documents.columns.size')}</TableHead>
                    <TableHead>{t('documents.columns.uploadedAt')}</TableHead>
                    <TableHead className="text-right">{tCommon('labels.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {docs.map((doc) => (
                    <TableRow key={doc.id}>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-medium text-foreground">{doc.title}</span>
                          {doc.uploaded_by_name ? (
                            <span className="text-xs text-muted-foreground">
                              {t('documents.uploadedBy', { name: doc.uploaded_by_name })}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{t(`documents.types.${doc.doc_type}`)}</Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatPreviewFileSize(doc.file_size) ?? '-'}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(doc.created_at)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <IconButton
                            label={
                              doc.file_url
                                ? t('documents.actions.preview')
                                : t('documents.actions.fileUnavailable')
                            }
                            aria-label={`${t('documents.actions.preview')} ${doc.title}`}
                            disabled={!doc.file_url}
                            icon={<Eye className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => setPreviewDoc(doc)}
                          />

                          <IconButton
                            label={
                              doc.file_url
                                ? t('documents.actions.download')
                                : t('documents.actions.fileUnavailable')
                            }
                            aria-label={`${t('documents.actions.download')} ${doc.title}`}
                            disabled={!doc.file_url}
                            icon={<Download className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => {
                              if (doc.file_url) {
                                openExternalUrl(doc.file_url)
                              }
                            }}
                          />

                          {canManage ? (
                            <IconButton
                              label={t('documents.actions.delete')}
                              aria-label={`${t('documents.actions.delete')} ${doc.title}`}
                              destructive
                              icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                              onClick={() => {
                                setDeleteError(null)
                                setDeleteTarget(doc)
                              }}
                            />
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('documents.uploadDialog.title')}</DialogTitle>
            <DialogDescription>{t('documents.uploadDialog.description')}</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUploadSubmit} className="flex flex-col gap-4">
            {form.formState.errors.root?.message ? (
              <InlineAlert variant="destructive">{form.formState.errors.root.message}</InlineAlert>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="doc-type-select">{t('documents.fields.docType')}</Label>
              <Select
                id="doc-type-select"
                {...form.register('doc_type', {
                  onChange: () => form.clearErrors('root'),
                })}
              >
                {EMPLOYEE_DOC_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(`documents.types.${type}`)}
                  </option>
                ))}
              </Select>
              {form.formState.errors.doc_type ? (
                <p className="text-xs text-destructive">{form.formState.errors.doc_type.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="doc-title-input">{t('documents.fields.title')}</Label>
              <Input
                id="doc-title-input"
                placeholder={t('documents.uploadDialog.titlePlaceholder')}
                {...form.register('title', {
                  onChange: () => form.clearErrors('root'),
                })}
              />
              {form.formState.errors.title ? (
                <p className="text-xs text-destructive">{form.formState.errors.title.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="doc-file-input">{t('documents.fields.file')}</Label>
              <Input
                ref={fileInputRef}
                id="doc-file-input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                onChange={(e) => handleFileChange(e.target.files)}
              />
              <p className="text-xs text-muted-foreground">{t('documents.uploadDialog.fileHint')}</p>
              {fileError ? <p className="text-xs text-destructive">{fileError}</p> : null}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setUploadOpen(false)}
                disabled={isUploading}
              >
                {tCommon('actions.cancel')}
              </Button>
              <Button type="submit" disabled={isUploading}>
                {isUploading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    {t('documents.uploadDialog.uploading')}
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {t('documents.uploadDialog.submit')}
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <FilePreviewDialog
        open={Boolean(previewDoc)}
        onOpenChange={(open) => {
          if (!open) setPreviewDoc(null)
        }}
        title={previewDoc?.title ?? t('documents.title')}
        description={
          previewDoc
            ? `${t(`documents.types.${previewDoc.doc_type}`)} · ${formatPreviewFileSize(previewDoc.file_size) ?? ''}`
            : undefined
        }
        url={previewDoc?.file_url ?? null}
        fileName={previewDoc?.title ?? null}
        mimeType={previewDoc?.mime_type ?? null}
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
            <DialogTitle>{t('documents.deleteDialog.title')}</DialogTitle>
            <DialogDescription>
              {t('documents.deleteDialog.description', { title: deleteTarget?.title ?? '' })}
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
              onClick={handleConfirmDelete}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('documents.deleteDialog.deleting')}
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
