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

const leaveRequestSchema = z
  .object({
    leave_type_id: z.string().trim().min(1, 'Please select a leave type'),
    start_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid start date (YYYY-MM-DD)'),
    end_date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid end date (YYYY-MM-DD)'),
    reason: z
      .string()
      .trim()
      .min(1, 'Please provide a reason for this leave request')
      .max(1000, 'Reason must be at most 1,000 characters'),
  })
  .superRefine((values, ctx) => {
    if (values.start_date && values.end_date && values.end_date < values.start_date) {
      ctx.addIssue({
        code: 'custom',
        path: ['end_date'],
        message: 'End date must be on or after start date',
      })
    }
  })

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
            <DialogTitle>Request Leave</DialogTitle>
            <DialogDescription>
              Submit a leave or time-off request. Weekends and configured company holidays are
              excluded automatically from your balance calculation.
            </DialogDescription>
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
        title="Attachment Preview"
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
  const { user } = useAuth()
  const profileQuery = useMyProfileQuery()
  const submitMutation = useSubmitLeaveMutation()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [attachmentFile, setAttachmentFile] = useState<File | null>(null)
  const [attachmentError, setAttachmentError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const defaultLeaveTypeId = balances[0]?.leave_type_id ?? ''
  const todayStr = useMemo(() => getTodayWibDateInput(), [])

  const {
    register,
    control,
    handleSubmit,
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

  const selectedLeaveTypeId = useWatch({ control, name: 'leave_type_id' })
  const watchedStartDate = useWatch({ control, name: 'start_date' })
  const watchedEndDate = useWatch({ control, name: 'end_date' })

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

  const pendingForSelected = selectedBalance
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
      setAttachmentError('The selected file is empty.')
      return
    }
    if (file.size > MAX_LEAVE_ATTACHMENT_BYTES) {
      setAttachmentFile(null)
      setAttachmentError('Attachment must not exceed 5 MB.')
      return
    }
    const lowerName = file.name.toLowerCase()
    const hasAllowedExt = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'].some((ext) =>
      lowerName.endsWith(ext),
    )
    const hasAllowedMime = file.type ? ALLOWED_LEAVE_ATTACHMENT_TYPES.includes(file.type) : hasAllowedExt
    if (!hasAllowedMime) {
      setAttachmentFile(null)
      setAttachmentError('Only PDF, JPG, PNG, or WEBP files are supported.')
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
      setSubmitError(getLeaveErrorMessage(err, 'Unable to submit leave request.', user?.active_role))
    }
  }

  const isDateRangeValid = Boolean(
    watchedStartDate && watchedEndDate && watchedEndDate >= watchedStartDate,
  )
  const reviewerName =
    profileQuery.data?.reports_to_id && profileQuery.data.reports_to_name
      ? profileQuery.data.reports_to_name
      : null
  const isHC = user?.active_role === 'HC'

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      onChange={() => setSubmitError(null)}
      className="space-y-4"
    >
          <div className="space-y-2">
            <Label htmlFor="leave-type-select">Leave Type</Label>
            <Select
              id="leave-type-select"
              aria-invalid={Boolean(errors.leave_type_id)}
              disabled={activeBalances.length === 0 || submitMutation.isPending}
              {...register('leave_type_id')}
            >
              {activeBalances.length === 0 ? (
                <option value="">No leave types available</option>
              ) : (
                activeBalances.map((bal) => {
                  const pending =
                    parsedStartYear === bal.period_year
                      ? (pendingDaysByType[bal.leave_type_id] ?? 0)
                      : 0
                  const avail = Math.max(0, bal.remaining - pending)
                  return (
                    <option key={bal.leave_type_id} value={bal.leave_type_id}>
                      {bal.leave_type_name || 'Leave Quota'} — {avail} day(s) available
                      {pending > 0 ? ` (${pending} pending)` : ''}
                    </option>
                  )
                })
              )}
            </Select>
            {errors.leave_type_id ? (
              <p className="text-xs text-destructive">{errors.leave_type_id.message}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="leave-start-date">Start Date</Label>
              <Input
                id="leave-start-date"
                type="date"
                aria-invalid={Boolean(errors.start_date)}
                disabled={submitMutation.isPending}
                {...register('start_date')}
              />
              {errors.start_date ? (
                <p className="text-xs text-destructive">{errors.start_date.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="leave-end-date">End Date</Label>
              <Input
                id="leave-end-date"
                type="date"
                min={watchedStartDate || undefined}
                aria-invalid={Boolean(errors.end_date)}
                disabled={submitMutation.isPending}
                {...register('end_date')}
              />
              {errors.end_date ? (
                <p className="text-xs text-destructive">{errors.end_date.message}</p>
              ) : null}
            </div>
          </div>

          {isDateRangeValid ? (
            <div className="rounded-md border border-border bg-muted/50 p-3 text-sm">
              {workingDaysQuery.isFetching ? (
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                  <span>Calculating effective working days...</span>
                </div>
              ) : workingDaysQuery.isError ? (
                <div className="flex items-start gap-2 text-destructive">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {getLeaveErrorMessage(
                      workingDaysQuery.error,
                      'Selected date range has no effective working days.',
                    )}
                  </span>
                </div>
              ) : workingDaysQuery.data ? (
                <div className="space-y-1">
                  <div className="flex items-start gap-2 text-foreground">
                    <CalendarDays
                      className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                    <p className="text-sm leading-snug">
                      Calculated duration:{' '}
                      <span className="font-semibold">
                        {workingDaysQuery.data.effective_working_days} effective working{' '}
                        {workingDaysQuery.data.effective_working_days === 1 ? 'day' : 'days'}
                      </span>{' '}
                      — weekends &amp; company holidays are automatically excluded.
                    </p>
                  </div>
                  <p className="pl-6 text-xs text-muted-foreground">
                    Company policy: {workingDaysQuery.data.work_days_per_week}-day workweek schedule.
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          {hasInsufficientBalance && selectedBalance ? (
            <div className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Insufficient leave balance</p>
                <p className="mt-0.5">
                  This request requires {effectiveDays} working day(s), but you only have{' '}
                  {availableAfterPending} day(s) available
                  {pendingForSelected > 0
                    ? ` (${selectedBalance.remaining} remaining minus ${pendingForSelected} pending)`
                    : ''}
                  .
                </p>
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="leave-reason">Reason</Label>
            <textarea
              id="leave-reason"
              rows={3}
              placeholder="Explain the purpose of your leave (e.g., medical checkup, family matter, annual vacation)..."
              aria-invalid={Boolean(errors.reason)}
              disabled={submitMutation.isPending}
              className="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/30"
              {...register('reason')}
            />
            {errors.reason ? (
              <p className="text-xs text-destructive">{errors.reason.message}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="leave-attachment">Supporting Attachment (Optional)</Label>
              <span className="text-xs text-muted-foreground">PDF, JPG, PNG · Max 5 MB</span>
            </div>

            {attachmentFile ? (
              <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
                <div className="flex min-w-0 items-center gap-2">
                  <Paperclip className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate font-medium text-foreground">
                    {attachmentFile.name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    ({formatFileSize(attachmentFile.size)})
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Preview file"
                    title="Preview file"
                    onClick={() => onPreviewAttachment(attachmentFile)}
                    disabled={submitMutation.isPending}
                  >
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Remove attachment"
                    title="Remove attachment"
                    onClick={clearAttachment}
                    disabled={submitMutation.isPending}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ) : (
              <label
                htmlFor="leave-attachment"
                className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-input bg-background px-4 py-3 text-sm text-muted-foreground transition-colors hover:border-ring hover:bg-accent/40 hover:text-foreground"
              >
                <FileUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Upload doctor&apos;s note or supporting document</span>
              </label>
            )}

            <input
              ref={fileInputRef}
              id="leave-attachment"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
              disabled={submitMutation.isPending}
              onChange={(e) => handleFileChange(e.target.files)}
              className="sr-only"
            />

            {attachmentError ? (
              <p className="text-xs text-destructive">{attachmentError}</p>
            ) : (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Files are stored privately in Cloudflare R2 and accessible only to you, your direct
                manager, and HC.
              </p>
            )}
          </div>

          {reviewerName ? (
            <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>
                Will be reviewed by{' '}
                <span className="font-medium text-foreground">{reviewerName}</span>.{' '}
                {isHC ? 'Another HC reviewer can also review.' : 'HC can also review.'}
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
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                submitMutation.isPending ||
                activeBalances.length === 0 ||
                workingDaysQuery.isFetching ||
                workingDaysQuery.isError ||
                hasInsufficientBalance ||
                Boolean(attachmentError)
              }
            >
              {submitMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Submitting...
                </>
              ) : (
                'Submit Request'
              )}
            </Button>
          </DialogFooter>
        </form>
  )
}
