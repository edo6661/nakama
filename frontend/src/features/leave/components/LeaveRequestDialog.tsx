import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  Eye,
  FileUp,
  Info,
  Loader2,
  Paperclip,
  X,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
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
import { FilePreviewDialog } from '@/components/ui/file-preview-dialog'
import { IconButton } from '@/components/ui/icon-button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { useMyProfileQuery } from '@/features/employees/hooks/useEmployees'
import {
  ALLOWED_LEAVE_ATTACHMENT_TYPES,
  formatFileSize,
  getTodayWibDateInput,
  MAX_LEAVE_ATTACHMENT_BYTES,
} from '@/features/leave/components/leaveUtils'
import {
  getLeaveErrorMessage,
  useMyLeaveBalancesQuery,
  useSubmitLeaveMutation,
  useWorkingDaysPreviewQuery,
} from '@/features/leave/hooks/useLeave'
import type { LeaveBalance } from '@/features/leave/types/leave.types'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'

// messages are lazy so they follow the active language at validation time
const leaveRequestSchema = z
  .object({
    leave_type_id: z
      .string()
      .trim()
      .min(1, { error: () => i18n.t('leave:request.validation.leaveTypeRequired') }),
    start_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, {
        error: () => i18n.t('leave:request.validation.startDateInvalid'),
      }),
    end_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, {
        error: () => i18n.t('leave:request.validation.endDateInvalid'),
      }),
    reason: z
      .string()
      .trim()
      .min(1, { error: () => i18n.t('leave:request.validation.reasonRequired') })
      .max(
        1000,
        zodMessage('fieldMaxLength', {
          field: () => i18n.t('validation:fields.reason'),
          max: 1000,
        }),
      ),
  })
  .superRefine((values, ctx) => {
    if (values.start_date && values.end_date && values.end_date < values.start_date) {
      ctx.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: i18n.t('leave:request.validation.endBeforeStart'),
      })
    }
  })

type AttachmentErrorKey = 'empty' | 'tooLarge' | 'unsupported'

type LeaveRequestFormValues = z.infer<typeof leaveRequestSchema>

interface LeaveRequestDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  balances: LeaveBalance[]
  pendingDaysByType?: Record<string, number>
}

export function LeaveRequestDialog({
  open,
  onOpenChange,
  balances,
  pendingDaysByType = {},
}: LeaveRequestDialogProps) {
  const { t } = useTranslation('leave')
  const [previewFile, setPreviewFile] = useState<File | null>(null)

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setPreviewFile(null)
    }
    onOpenChange(nextOpen)
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('request.title')}</DialogTitle>
            <DialogDescription>{t('request.description')}</DialogDescription>
          </DialogHeader>

          {open ? (
            <LeaveRequestFormBody
              onClose={() => handleOpenChange(false)}
              onPreviewAttachment={setPreviewFile}
              balances={balances}
              pendingDaysByType={pendingDaysByType}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <FilePreviewDialog
        open={previewFile !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setPreviewFile(null)
          }
        }}
        title={t('attachment.preview')}
        file={previewFile}
      />
    </>
  )
}

function LeaveRequestFormBody({
  onClose,
  onPreviewAttachment,
  balances,
  pendingDaysByType,
}: {
  onClose: () => void
  onPreviewAttachment: (file: File) => void
  balances: LeaveBalance[]
  pendingDaysByType: Record<string, number>
}) {
  const { t } = useTranslation('leave')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const profileQuery = useMyProfileQuery()
  const submitMutation = useSubmitLeaveMutation()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null)
  // store the key so the message follows a live language switch
  const [attachmentError, setAttachmentError] = useState<AttachmentErrorKey | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const defaultLeaveTypeId = balances[0]?.leave_type_id ?? ''
  const todayStr = useMemo(() => getTodayWibDateInput(), [])

  const {
    register,
    control,
    handleSubmit,
    trigger,
    formState: { errors },
  } = useForm<LeaveRequestFormValues>({
    resolver: zodResolver(leaveRequestSchema),
    defaultValues: {
      leave_type_id: defaultLeaveTypeId,
      start_date: todayStr,
      end_date: todayStr,
      reason: '',
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  const selectedLeaveTypeId = useWatch({ control, name: 'leave_type_id' })
  const watchedStartDate = useWatch({ control, name: 'start_date' })
  const watchedEndDate = useWatch({ control, name: 'end_date' })
  const watchedReason = useWatch({ control, name: 'reason' }) ?? ''

  const parsedStartYear = /^\d{4}-\d{2}-\d{2}$/.test(watchedStartDate ?? '')
    ? Number(watchedStartDate.slice(0, 4))
    : undefined
  const yearBalancesQuery = useMyLeaveBalancesQuery(
    parsedStartYear,
    Boolean(parsedStartYear && parsedStartYear >= 2000 && parsedStartYear <= 2100),
  )
  const activeBalances = yearBalancesQuery.data ?? balances

  const workingDaysQuery = useWorkingDaysPreviewQuery(watchedStartDate, watchedEndDate)

  const selectedBalance = useMemo(
    () => activeBalances.find((b) => b.leave_type_id === selectedLeaveTypeId) ?? null,
    [activeBalances, selectedLeaveTypeId],
  )

  const pendingForSelected =
    selectedBalance && parsedStartYear === selectedBalance.period_year
      ? (pendingDaysByType[selectedBalance.leave_type_id] ?? 0)
      : 0
  const availableAfterPending = selectedBalance
    ? Math.max(0, selectedBalance.remaining - pendingForSelected)
    : 0

  const effectiveDays = workingDaysQuery.data?.effective_working_days ?? null
  const hasInsufficientBalance =
    selectedBalance !== null && effectiveDays !== null && effectiveDays > availableAfterPending

  const handleFileChange = (fileList: FileList | null) => {
    const file = fileList?.[0] ?? null
    if (!file) {
      setAttachmentFile(null)
      setAttachmentError(null)
      return
    }
    if (file.size === 0) {
      setAttachmentFile(null)
      setAttachmentError('empty')
      return
    }
    if (file.size > MAX_LEAVE_ATTACHMENT_BYTES) {
      setAttachmentFile(null)
      setAttachmentError('tooLarge')
      return
    }
    const lowerName = file.name.toLowerCase()
    const hasAllowedExt = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'].some((ext) =>
      lowerName.endsWith(ext),
    )
    const hasAllowedMime = file.type ? ALLOWED_LEAVE_ATTACHMENT_TYPES.includes(file.type) : hasAllowedExt
    if (!hasAllowedMime) {
      setAttachmentFile(null)
      setAttachmentError('unsupported')
      return
    }
    setAttachmentFile(file)
    setAttachmentError(null)
  }

  const clearAttachment = () => {
    setAttachmentFile(null)
    setAttachmentError(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const onSubmit = async (values: LeaveRequestFormValues) => {
    if (attachmentError || hasInsufficientBalance || workingDaysQuery.isError) {
      return
    }
    setSubmitError(null)
    try {
      await submitMutation.mutateAsync({
        leave_type_id: values.leave_type_id,
        start_date: values.start_date,
        end_date: values.end_date,
        reason: values.reason,
        attachment: attachmentFile,
      })
      onClose()
    } catch (err) {
      // toast alone is hidden behind the native dialog top layer, so surface it inline
      setSubmitError(getLeaveErrorMessage(err, t('request.submitFailed'), user?.active_role))
    }
  }

  const isDateRangeValid = Boolean(
    watchedStartDate && watchedEndDate && watchedEndDate >= watchedStartDate,
  )
  const hasNoWorkingDays =
    isDateRangeValid &&
    !workingDaysQuery.isFetching &&
    !workingDaysQuery.isError &&
    effectiveDays !== null &&
    effectiveDays <= 0
  const reviewerName =
    profileQuery.data?.reports_to_id && profileQuery.data.reports_to_name
      ? profileQuery.data.reports_to_name
      : null
  const isHC = user?.active_role === 'HC'

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      onChange={() => setSubmitError(null)}
      className="space-y-3"
    >
          <div className="space-y-1.5">
            <Label htmlFor="leave-type-select">
              {t('request.fields.leaveType')}{' '}
              <span className="text-destructive-text" aria-hidden="true">
                *
              </span>
            </Label>
            <Select
              id="leave-type-select"
              aria-invalid={Boolean(errors.leave_type_id)}
              aria-describedby={errors.leave_type_id ? 'leave-type-error' : undefined}
              disabled={activeBalances.length === 0 || submitMutation.isPending}
              {...register('leave_type_id')}
            >
              {activeBalances.length === 0 ? (
                <option value="">{t('request.noLeaveTypes')}</option>
              ) : (
                activeBalances.map((bal) => {
                  const pending =
                    parsedStartYear === bal.period_year
                      ? (pendingDaysByType[bal.leave_type_id] ?? 0)
                      : 0
                  const avail = Math.max(0, bal.remaining - pending)
                  const optionParams = {
                    name: bal.leave_type_name || t('fallback.leaveQuota'),
                    available: t('units.dayAvailableCount', { count: avail }),
                  }
                  return (
                    <option key={bal.leave_type_id} value={bal.leave_type_id}>
                      {pending > 0
                        ? t('request.typeOptionPending', {
                            ...optionParams,
                            pending: t('balances.pendingBadge', { count: pending }),
                          })
                        : t('request.typeOption', optionParams)}
                    </option>
                  )
                })
              )}
            </Select>
            {errors.leave_type_id ? (
              <p id="leave-type-error" role="alert" className="text-xs text-destructive-text">
                {errors.leave_type_id.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="leave-start-date">
                {t('request.fields.startDate')}{' '}
                <span className="text-destructive-text" aria-hidden="true">
                  *
                </span>
              </Label>
              <Input
                id="leave-start-date"
                type="date"
                aria-invalid={Boolean(errors.start_date)}
                aria-describedby={errors.start_date ? 'leave-start-error' : undefined}
                disabled={submitMutation.isPending}
                {...register('start_date')}
              />
              {errors.start_date ? (
                <p id="leave-start-error" role="alert" className="text-xs text-destructive-text">
                  {errors.start_date.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="leave-end-date">
                {t('request.fields.endDate')}{' '}
                <span className="text-destructive-text" aria-hidden="true">
                  *
                </span>
              </Label>
              <Input
                id="leave-end-date"
                type="date"
                min={watchedStartDate || undefined}
                aria-invalid={Boolean(errors.end_date)}
                aria-describedby={errors.end_date ? 'leave-end-error' : undefined}
                disabled={submitMutation.isPending}
                {...register('end_date')}
              />
              {errors.end_date ? (
                <p id="leave-end-error" role="alert" className="text-xs text-destructive-text">
                  {errors.end_date.message}
                </p>
              ) : null}
            </div>
          </div>

          {isDateRangeValid ? (
            <div className="rounded-md border border-border bg-muted/50 p-3 text-sm">
              {workingDaysQuery.isFetching ? (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
                  <span>{t('request.calculating')}</span>
                </div>
              ) : workingDaysQuery.isError ? (
                <div className="flex items-start gap-2 text-destructive-text">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {getLeaveErrorMessage(workingDaysQuery.error, t('request.noWorkingDays'))}
                  </span>
                </div>
              ) : hasNoWorkingDays ? (
                <div className="flex items-start gap-2 text-destructive-text">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{t('request.noWorkingDays')}</span>
                </div>
              ) : workingDaysQuery.data ? (
                <div className="space-y-1">
                  <div className="flex items-start gap-2 text-foreground">
                    <CalendarDays
                      className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <p className="text-sm leading-snug">
                      <Trans
                        t={t}
                        i18nKey="request.calculated"
                        values={{
                          duration: t('units.effectiveWorkingDayCount', {
                            count: workingDaysQuery.data.effective_working_days,
                          }),
                        }}
                        components={{ b: <span className="font-semibold" /> }}
                      />
                    </p>
                  </div>
                  <p className="pl-6 text-xs text-muted-foreground">
                    {t('request.policy', { days: workingDaysQuery.data.work_days_per_week })}
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          {hasInsufficientBalance && selectedBalance ? (
            <div className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive-text">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">{t('request.insufficient.title')}</p>
                <p className="mt-0.5">
                  {t(
                    pendingForSelected > 0
                      ? 'request.insufficient.messageWithPending'
                      : 'request.insufficient.message',
                    {
                      required: t('units.workingDayCount', { count: effectiveDays ?? 0 }),
                      available: t('units.dayCount', { count: availableAfterPending }),
                      remaining: selectedBalance.remaining,
                      pending: pendingForSelected,
                    },
                  )}
                </p>
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="leave-reason">
                {t('request.fields.reason')}{' '}
                <span className="text-destructive-text" aria-hidden="true">
                  *
                </span>
              </Label>
              <span className="text-xs text-muted-foreground tabular-nums">
                {t('request.fields.reasonCharCount', { count: watchedReason.length })}
              </span>
            </div>
            <textarea
              id="leave-reason"
              rows={2}
              placeholder={t('request.fields.reasonPlaceholder')}
              aria-invalid={Boolean(errors.reason)}
              aria-describedby={errors.reason ? 'leave-reason-error' : undefined}
              disabled={submitMutation.isPending}
              className="flex min-h-16 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/30"
              {...register('reason')}
            />
            {errors.reason ? (
              <p id="leave-reason-error" role="alert" className="text-xs text-destructive-text">
                {errors.reason.message}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="leave-attachment">{t('request.fields.attachment')}</Label>
              <span className="text-xs text-muted-foreground">
                {t('request.fields.attachmentHint')}
              </span>
            </div>

            <input
              ref={fileInputRef}
              id="leave-attachment"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              aria-describedby={attachmentError ? 'leave-attachment-error' : undefined}
              disabled={submitMutation.isPending}
              onChange={(e) => handleFileChange(e.target.files)}
              className="peer sr-only"
            />

            {attachmentFile ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
                <div className="flex min-w-0 items-center gap-2">
                  <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate font-medium text-foreground">
                    {attachmentFile.name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    ({formatFileSize(attachmentFile.size)})
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <IconButton
                    showTooltip={false}
                    label={t('request.fields.previewFile')}
                    onClick={() => onPreviewAttachment(attachmentFile)}
                    disabled={submitMutation.isPending}
                    icon={<Eye aria-hidden="true" />}
                  />
                  <IconButton
                    showTooltip={false}
                    label={t('request.fields.removeFile')}
                    destructive
                    onClick={clearAttachment}
                    disabled={submitMutation.isPending}
                    icon={<X aria-hidden="true" />}
                  />
                </div>
              </div>
            ) : (
              <label
                htmlFor="leave-attachment"
                className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-input bg-background px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:border-ring hover:bg-accent/40 hover:text-foreground peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-1 peer-focus-visible:ring-offset-background"
              >
                <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t('request.fields.uploadPrompt')}</span>
              </label>
            )}

            {attachmentError ? (
              <p id="leave-attachment-error" role="alert" className="text-xs text-destructive-text">
                {t(`request.attachmentErrors.${attachmentError}`)}
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('request.fields.privacyNote')}
              </p>
            )}
          </div>

          {reviewerName ? (
            <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                <Trans
                  t={t}
                  i18nKey={isHC ? 'request.reviewer.namedHc' : 'request.reviewer.named'}
                  values={{ name: reviewerName }}
                  components={{ name: <span className="font-medium text-foreground" /> }}
                />
              </span>
            </div>
          ) : null}

          {submitError ? <InlineAlert>{submitError}</InlineAlert> : null}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={
                submitMutation.isPending ||
                activeBalances.length === 0 ||
                workingDaysQuery.isFetching ||
                workingDaysQuery.isError ||
                hasNoWorkingDays ||
                hasInsufficientBalance ||
                Boolean(attachmentError)
              }
            >
              {submitMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {tCommon('actions.submitting')}
                </>
              ) : (
                t('request.submit')
              )}
            </Button>
          </DialogFooter>
        </form>
  )
}
