import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  BriefcaseBusiness,
  Check,
  Copy,
  ExternalLink,
  Globe,
  GlobeLock,
  Kanban,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { IconButton } from '@/components/ui/icon-button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ReasonDialog } from '@/components/ui/reason-dialog'
import { ReasonText } from '@/components/ui/reason-text'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { usePositionsQuery } from '@/features/master-data/hooks/useMasterData'
import {
  formatRecruitmentDate,
  getManpowerPendingReviewerLabel,
  getManpowerStatusBadgeVariant,
  getManpowerStatusLabel,
  recruitmentZodMessage,
} from '@/features/recruitment/components/recruitmentUtils'
import {
  getRecruitmentErrorMessage,
  useCreateManpowerRequestMutation,
  useManpowerRequestsQuery,
  usePublishManpowerRequestMutation,
  useReviewManpowerRequestMutation,
} from '@/features/recruitment/hooks/useRecruitment'
import type {
  ManpowerRequest,
  ManpowerRequestStatus,
} from '@/features/recruitment/types/recruitment.types'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { ApiRequestError, getApiFieldError, isApiErrorDetail } from '@/lib/api'
import { notify } from '@/lib/notify'
import { parseEnumParam, useSearchParamState } from '@/lib/searchParams'
import { cn } from '@/lib/utils'

const MANPOWER_STATUSES: ReadonlyArray<ManpowerRequestStatus> = ['PENDING', 'APPROVED', 'REJECTED']

const parseManpowerStatus = parseEnumParam<ManpowerRequestStatus | ''>(MANPOWER_STATUSES)

const createManpowerSchema = z.object({
  position_id: z.string().min(1, recruitmentZodMessage('validation.positionRequired')),
  headcount: z.coerce
    .number()
    .int(recruitmentZodMessage('validation.headcountInteger'))
    .min(1, recruitmentZodMessage('validation.headcountMin'))
    .max(100, recruitmentZodMessage('validation.headcountMax')),
  job_title: z
    .string()
    .trim()
    .max(150, recruitmentZodMessage('validation.jobTitleMax', { max: 150 })),
  job_description: z
    .string()
    .trim()
    .max(5000, recruitmentZodMessage('validation.jobDescriptionMax', { max: 5000 })),
  reason: z
    .string()
    .trim()
    .min(1, recruitmentZodMessage('validation.reasonRequired'))
    .max(1000, recruitmentZodMessage('validation.reasonMax', { max: 1000 })),
})

type CreateManpowerValues = z.infer<typeof createManpowerSchema>
type CreateManpowerFormInput = z.input<typeof createManpowerSchema>

const publishVacancySchema = z.object({
  job_title: z
    .string()
    .trim()
    .min(1, recruitmentZodMessage('validation.publicTitleRequired'))
    .max(150, recruitmentZodMessage('validation.jobTitleMax', { max: 150 })),
  job_description: z
    .string()
    .trim()
    .max(5000, recruitmentZodMessage('validation.jobDescriptionMax', { max: 5000 })),
})

type PublishVacancyValues = z.infer<typeof publishVacancySchema>

function CreateManpowerDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('recruitment')
  const { t: tCommon } = useTranslation('common')
  const positionsQuery = usePositionsQuery()
  const createMutation = useCreateManpowerRequestMutation()
  const positions = useMemo(() => positionsQuery.data ?? [], [positionsQuery.data])

  const form = useForm<CreateManpowerFormInput, unknown, CreateManpowerValues>({
    resolver: zodResolver(createManpowerSchema),
    defaultValues: {
      position_id: '',
      headcount: 1,
      job_title: '',
      job_description: '',
      reason: '',
    },
  })
  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (open) {
      form.reset({
        position_id: '',
        headcount: 1,
        job_title: '',
        job_description: '',
        reason: '',
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const handleSubmit = form.handleSubmit(async (values) => {
    try {
      await createMutation.mutateAsync({
        position_id: values.position_id,
        headcount: values.headcount,
        job_title: values.job_title || null,
        job_description: values.job_description || null,
        reason: values.reason,
      })
      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiRequestError && isApiErrorDetail(err.error) && err.error.fields) {
        for (const [field, message] of Object.entries(err.error.fields)) {
          if (
            field === 'position_id' ||
            field === 'headcount' ||
            field === 'job_title' ||
            field === 'job_description' ||
            field === 'reason'
          ) {
            form.setError(field, { type: 'server', message })
          }
        }
      }
      form.setError('root', {
        message: getRecruitmentErrorMessage(err, t('error.submitManpower')),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('manpower.create.title')}</DialogTitle>
          <DialogDescription>{t('manpower.create.description')}</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          onChange={() => {
            if (form.formState.errors.root) form.clearErrors('root')
          }}
          className="flex flex-col gap-4"
          noValidate
        >
          {form.formState.errors.root?.message ? (
            <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="mr-position">{t('manpower.create.position')}</Label>
              <Select
                id="mr-position"
                aria-invalid={Boolean(form.formState.errors.position_id)}
                disabled={positionsQuery.isLoading}
                {...form.register('position_id')}
              >
                <option value="">
                  {positionsQuery.isLoading
                    ? t('manpower.create.positionLoading')
                    : t('manpower.create.positionPlaceholder')}
                </option>
                {positions.map((pos) => (
                  <option key={pos.id} value={pos.id}>
                    {pos.name}
                    {pos.department_name ? ` — ${pos.department_name}` : ''}
                  </option>
                ))}
              </Select>
              {form.formState.errors.position_id?.message ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.position_id.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="mr-headcount">{t('manpower.create.headcount')}</Label>
              <Input
                id="mr-headcount"
                type="number"
                min={1}
                max={100}
                aria-invalid={Boolean(form.formState.errors.headcount)}
                {...form.register('headcount')}
              />
              {form.formState.errors.headcount?.message ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.headcount.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mr-job-title">{t('manpower.create.jobTitle')}</Label>
            <Input
              id="mr-job-title"
              placeholder={t('manpower.create.jobTitlePlaceholder')}
              aria-invalid={Boolean(form.formState.errors.job_title)}
              {...form.register('job_title')}
            />
            {form.formState.errors.job_title?.message ? (
              <p className="text-xs text-destructive-text">
                {form.formState.errors.job_title.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mr-job-desc">{t('manpower.create.jobDescription')}</Label>
            <textarea
              id="mr-job-desc"
              rows={3}
              placeholder={t('manpower.create.jobDescriptionPlaceholder')}
              aria-invalid={Boolean(form.formState.errors.job_description)}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background aria-invalid:border-destructive"
              {...form.register('job_description')}
            />
            {form.formState.errors.job_description?.message ? (
              <p className="text-xs text-destructive-text">
                {form.formState.errors.job_description.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mr-reason">{t('manpower.create.reason')}</Label>
            <textarea
              id="mr-reason"
              rows={2}
              placeholder={t('manpower.create.reasonPlaceholder')}
              aria-invalid={Boolean(form.formState.errors.reason)}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background aria-invalid:border-destructive"
              {...form.register('reason')}
            />
            {form.formState.errors.reason?.message ? (
              <p className="text-xs text-destructive-text">{form.formState.errors.reason.message}</p>
            ) : null}
          </div>

          <p className="text-xs text-muted-foreground">{t('manpower.create.policyHint')}</p>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={createMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('manpower.create.submitting')}
                </>
              ) : (
                t('manpower.create.submit')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PublishVacancyDialog({
  request,
  open,
  onOpenChange,
}: {
  request: ManpowerRequest | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('recruitment')
  const { t: tCommon } = useTranslation('common')
  const publishMutation = usePublishManpowerRequestMutation()

  const form = useForm<PublishVacancyValues>({
    resolver: zodResolver(publishVacancySchema),
    defaultValues: {
      job_title: '',
      job_description: '',
    },
  })
  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (open && request) {
      form.reset({
        job_title: request.job_title || request.position_name || '',
        job_description: request.job_description ?? '',
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, request?.id])

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!request) {
      return
    }
    try {
      await publishMutation.mutateAsync({
        id: request.id,
        payload: {
          is_published: true,
          job_title: values.job_title,
          job_description: values.job_description || null,
        },
      })
      onOpenChange(false)
    } catch (err) {
      // toast alone is hidden behind the native dialog top layer
      form.setError('root', {
        message: getRecruitmentErrorMessage(err, t('error.publishVacancy')),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('manpower.publish.title')}</DialogTitle>
          <DialogDescription>
            {t('manpower.publish.description', { position: request?.position_name ?? '' })}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          onChange={() => {
            if (form.formState.errors.root) form.clearErrors('root')
          }}
          className="flex flex-col gap-4"
          noValidate
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pub-job-title">{t('manpower.publish.jobTitle')}</Label>
            <Input
              id="pub-job-title"
              aria-invalid={Boolean(form.formState.errors.job_title)}
              {...form.register('job_title')}
            />
            {form.formState.errors.job_title?.message ? (
              <p className="text-xs text-destructive-text">
                {form.formState.errors.job_title.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pub-job-desc">{t('manpower.publish.jobDescription')}</Label>
            <textarea
              id="pub-job-desc"
              rows={4}
              placeholder={t('manpower.publish.jobDescriptionPlaceholder')}
              aria-invalid={Boolean(form.formState.errors.job_description)}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background aria-invalid:border-destructive"
              {...form.register('job_description')}
            />
            {form.formState.errors.job_description?.message ? (
              <p className="text-xs text-destructive-text">
                {form.formState.errors.job_description.message}
              </p>
            ) : null}
          </div>

          {form.formState.errors.root?.message ? (
            <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={publishMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={publishMutation.isPending}>
              {publishMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('manpower.publish.submitting')}
                </>
              ) : (
                <>
                  <Globe className="h-4 w-4" aria-hidden="true" />
                  {t('manpower.publish.submit')}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ManpowerRequestsPage() {
  const { t } = useTranslation('recruitment')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const isHC = user?.active_role === 'HC'
  const [statusFilter, setStatusFilter] = useSearchParamState(
    'status',
    parseManpowerStatus,
    '',
  )
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [publishTarget, setPublishTarget] = useState<ManpowerRequest | null>(null)
  const [approveTarget, setApproveTarget] = useState<ManpowerRequest | null>(null)
  const [approveError, setApproveError] = useState<string | null>(null)
  const [actionId, setActionId] = useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = useState<ManpowerRequest | null>(null)
  const [rejectError, setRejectError] = useState<string | null>(null)
  const [rejectFieldError, setRejectFieldError] = useState<string | null>(null)

  const requestsQuery = useManpowerRequestsQuery({ status: statusFilter })
  const reviewMutation = useReviewManpowerRequestMutation()
  const publishMutation = usePublishManpowerRequestMutation()

  const activeCompany = useMemo(
    () => user?.companies.find((c) => c.company_id === user.active_company_id) ?? null,
    [user],
  )
  const companyCode = activeCompany?.company_code ?? ''
  const requests = useMemo(() => requestsQuery.data ?? [], [requestsQuery.data])

  const summary = useMemo(() => {
    let pending = 0
    let approved = 0
    let published = 0
    for (const item of requests) {
      if (item.status === 'PENDING') pending += 1
      if (item.status === 'APPROVED') approved += 1
      if (item.is_published) published += 1
    }
    return { total: requests.length, pending, approved, published }
  }, [requests])

  const handleConfirmApprove = async () => {
    if (!approveTarget) {
      return
    }
    setApproveError(null)
    setActionId(approveTarget.id)
    try {
      await reviewMutation.mutateAsync({ id: approveTarget.id, payload: { decision: 'APPROVED' } })
      setApproveTarget(null)
    } catch (err) {
      setApproveError(getRecruitmentErrorMessage(err, t('error.reviewManpower')))
    } finally {
      setActionId(null)
    }
  }

  const clearRejectErrors = () => {
    setRejectError(null)
    setRejectFieldError(null)
  }

  const openRejectDialog = (item: ManpowerRequest) => {
    clearRejectErrors()
    setRejectTarget(item)
  }

  const closeRejectDialog = () => {
    setRejectTarget(null)
    clearRejectErrors()
  }

  const handleConfirmReject = async (reason: string) => {
    if (!rejectTarget) {
      return
    }
    clearRejectErrors()
    try {
      await reviewMutation.mutateAsync({
        id: rejectTarget.id,
        payload: { decision: 'REJECTED', review_note: reason },
      })
      closeRejectDialog()
    } catch (err) {
      // toast alone is hidden behind the native dialog top layer
      const fieldError = getApiFieldError(err, 'review_note')
      setRejectFieldError(fieldError)
      setRejectError(
        fieldError ? null : getRecruitmentErrorMessage(err, t('error.reviewManpower')),
      )
    }
  }

  const handleUnpublish = async (item: ManpowerRequest) => {
    setActionId(item.id)
    try {
      await publishMutation.mutateAsync({
        id: item.id,
        payload: {
          is_published: false,
          job_title: item.job_title,
          job_description: item.job_description,
        },
      })
    } finally {
      setActionId(null)
    }
  }

  const handleCopyCareersLink = async () => {
    if (!companyCode) {
      return
    }
    const url = `${window.location.origin}/careers/${companyCode}`
    try {
      await navigator.clipboard.writeText(url)
      notify.success('recruitment:toast.careersLinkCopied', { description: url })
    } catch {
      notify.error('recruitment:toast.careersLinkCopyFailed', { description: url })
    }
  }

  const renderStatusDetails = (item: ManpowerRequest) => (
    <div className="flex flex-col items-start gap-1">
      <Badge variant={getManpowerStatusBadgeVariant(item.status)}>
        {getManpowerStatusLabel(t, item.status)}
      </Badge>
      {item.status === 'PENDING' ? (
        <span className="text-xs text-muted-foreground">
          {getManpowerPendingReviewerLabel(t, item)}
        </span>
      ) : null}
      {item.approved_by_name ? (
        <span className="text-xs text-muted-foreground">
          {t('manpower.row.approvedBy', { name: item.approved_by_name })}
        </span>
      ) : null}
      {item.status === 'REJECTED' ? <ReasonText text={item.review_note} /> : null}
    </div>
  )

  const renderVisibilityBadge = (item: ManpowerRequest) => (
    <Badge variant={item.is_published ? 'default' : 'secondary'}>
      {item.is_published ? (
        <>
          <Globe className="h-3 w-3" aria-hidden="true" />
          {t('visibility.published')}
        </>
      ) : (
        <>
          <GlobeLock className="h-3 w-3" aria-hidden="true" />
          {t('visibility.draft')}
        </>
      )}
    </Badge>
  )

  const renderRowActions = (item: ManpowerRequest, isBusy: boolean) => (
    <div className="flex flex-wrap items-center justify-end gap-1">
      {item.status === 'PENDING' && item.can_review ? (
        <>
          <IconButton
            label={t('manpower.actions.approve')}
            icon={<Check className="h-4 w-4" aria-hidden="true" />}
            disabled={isBusy}
            onClick={() => {
              setApproveError(null)
              setApproveTarget(item)
            }}
          />
          <IconButton
            label={t('manpower.actions.reject')}
            destructive
            icon={<X className="h-4 w-4" aria-hidden="true" />}
            disabled={isBusy}
            onClick={() => openRejectDialog(item)}
          />
        </>
      ) : null}

      {isHC && item.status === 'APPROVED' ? (
        item.is_published ? (
          <>
            <IconButton
              label={t('manpower.actions.editListing')}
              icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
              disabled={isBusy}
              onClick={() => setPublishTarget(item)}
            />
            <IconButton
              label={t('manpower.actions.unpublish')}
              icon={<GlobeLock className="h-4 w-4" aria-hidden="true" />}
              disabled={isBusy}
              onClick={() => void handleUnpublish(item)}
            />
          </>
        ) : (
          <IconButton
            label={t('manpower.actions.publish')}
            icon={<Globe className="h-4 w-4" aria-hidden="true" />}
            disabled={isBusy}
            onClick={() => setPublishTarget(item)}
          />
        )
      ) : null}
    </div>
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('manpower.page.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('manpower.page.description')}</p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            {companyCode ? (
              <>
                <Button variant="outline" size="sm" onClick={() => void handleCopyCareersLink()}>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  {t('manpower.page.copyLink')}
                </Button>
                <a
                  href={`/careers/${encodeURIComponent(companyCode)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  {t('manpower.page.openCareers')}
                </a>
              </>
            ) : null}

            {isHC ? (
              <Link
                to="/recruitment/pipeline"
                className={buttonVariants({ variant: 'secondary', size: 'sm' })}
              >
                <Kanban className="h-4 w-4" aria-hidden="true" />
                {t('manpower.page.pipeline')}
              </Link>
            ) : null}
          </div>

          <Button size="sm" className="w-full sm:w-auto" onClick={() => setIsCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('manpower.page.newRequest')}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle as="h2" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t('manpower.summary.total')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{summary.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle as="h2" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t('manpower.summary.pending')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{summary.pending}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle as="h2" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t('manpower.summary.approved')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{summary.approved}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle as="h2" className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t('manpower.summary.published')}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{summary.published}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <CardTitle as="h2">{t('manpower.queue.title')}</CardTitle>
            <CardDescription>{t('manpower.queue.description')}</CardDescription>
            <p className="mt-1 text-xs text-muted-foreground">{t('manpower.queue.policyHint')}</p>
          </div>

          <div className="flex items-center gap-2">
            <div className="w-44">
              <Select
                aria-label={t('manpower.queue.filterLabel')}
                value={statusFilter}
                onChange={(e) => setStatusFilter(parseManpowerStatus(e.target.value) ?? '')}
              >
                <option value="">{t('manpower.queue.allStatuses')}</option>
                {MANPOWER_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {getManpowerStatusLabel(t, status)}
                  </option>
                ))}
              </Select>
            </div>
            <Button
              variant="outline"
              size="icon"
              aria-label={t('manpower.queue.refresh')}
              onClick={() => void requestsQuery.refetch()}
              disabled={requestsQuery.isFetching}
            >
              <RefreshCw
                className={cn('h-4 w-4', requestsQuery.isFetching && 'animate-spin')}
                aria-hidden="true"
              />
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          {requestsQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : requestsQuery.isError ? (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center">
              <AlertCircle className="h-6 w-6 text-destructive-text" aria-hidden="true" />
              <p className="text-sm text-destructive-text">
                {getRecruitmentErrorMessage(requestsQuery.error, t('error.loadManpower'))}
              </p>
              <Button variant="outline" size="sm" onClick={() => void requestsQuery.refetch()}>
                {tCommon('actions.retry')}
              </Button>
            </div>
          ) : requests.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <BriefcaseBusiness className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">
                  {t('manpower.queue.emptyTitle')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {statusFilter
                    ? t('manpower.queue.emptyFilteredDescription')
                    : t('manpower.queue.emptyDescription')}
                </p>
              </div>
              {statusFilter ? (
                <Button variant="outline" size="sm" onClick={() => setStatusFilter('')}>
                  {t('manpower.queue.clearFilter')}
                </Button>
              ) : (
                <Button size="sm" onClick={() => setIsCreateOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('manpower.page.newRequest')}
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="divide-y divide-border md:hidden">
                {requests.map((item) => {
                  const isBusy =
                    actionId === item.id &&
                    (reviewMutation.isPending || publishMutation.isPending)

                  return (
                    <div key={item.id} className="space-y-2.5 py-4 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-medium text-foreground">
                            {item.job_title ||
                              item.position_name ||
                              t('fallback.untitledPosition')}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {item.position_name}
                            {item.department_name ? ` · ${item.department_name}` : ''}
                          </p>
                        </div>
                        {renderVisibilityBadge(item)}
                      </div>

                      <p className="text-xs text-muted-foreground">{item.reason}</p>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>
                          {item.requested_by_name ?? '—'} · {formatRecruitmentDate(item.created_at)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <Users className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          {t('manpower.row.hiredOfQuota', {
                            hired: item.hired_count,
                            total: item.headcount,
                          })}
                          {' · '}
                          <span className="font-normal text-muted-foreground">
                            {t('manpower.row.applicants', { count: item.applicant_count })}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-end justify-between gap-3 pt-1">
                        {renderStatusDetails(item)}
                        {renderRowActions(item, isBusy)}
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('manpower.table.position')}</TableHead>
                      <TableHead>{t('manpower.table.requester')}</TableHead>
                      <TableHead>{t('manpower.table.quota')}</TableHead>
                      <TableHead>{t('manpower.table.status')}</TableHead>
                      <TableHead>{t('manpower.table.visibility')}</TableHead>
                      <TableHead className="text-right">{t('manpower.table.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {requests.map((item) => {
                      const isBusy =
                        actionId === item.id &&
                        (reviewMutation.isPending || publishMutation.isPending)

                      return (
                        <TableRow key={item.id}>
                          <TableCell>
                            <div className="flex flex-col gap-0.5">
                              <span className="font-medium text-foreground">
                                {item.job_title ||
                                  item.position_name ||
                                  t('fallback.untitledPosition')}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {item.position_name}
                                {item.department_name ? ` · ${item.department_name}` : ''}
                              </span>
                              <p
                                className="line-clamp-2 max-w-xs text-xs text-muted-foreground"
                                title={item.reason}
                              >
                                {item.reason}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col">
                              <span className="text-sm text-foreground">
                                {item.requested_by_name ?? '—'}
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {formatRecruitmentDate(item.created_at)}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col text-xs">
                              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                                <Users className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                                {t('manpower.row.hiredOfQuota', {
                                  hired: item.hired_count,
                                  total: item.headcount,
                                })}
                              </span>
                              <span className="text-muted-foreground">
                                {t('manpower.row.applicants', { count: item.applicant_count })}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>{renderStatusDetails(item)}</TableCell>
                          <TableCell>{renderVisibilityBadge(item)}</TableCell>
                          <TableCell className="text-right">
                            {renderRowActions(item, isBusy)}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={approveTarget !== null}
        onOpenChange={(open) => {
          if (!open && !reviewMutation.isPending) {
            setApproveTarget(null)
            setApproveError(null)
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('manpower.approve.title')}</DialogTitle>
            <DialogDescription>{t('manpower.approve.description')}</DialogDescription>
          </DialogHeader>

          {approveError ? <InlineAlert>{approveError}</InlineAlert> : null}

          {approveTarget ? (
            <div className="space-y-1 rounded-md border border-border bg-muted/50 p-3 text-sm">
              <p className="font-semibold text-foreground">
                {t('manpower.reject.summary', {
                  title:
                    approveTarget.job_title ||
                    approveTarget.position_name ||
                    t('fallback.untitledPosition'),
                  headcount: approveTarget.headcount,
                })}
              </p>
              <p className="text-xs text-muted-foreground">{approveTarget.reason}</p>
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setApproveTarget(null)
                setApproveError(null)
              }}
              disabled={reviewMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => void handleConfirmApprove()}
              disabled={reviewMutation.isPending}
            >
              {reviewMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('manpower.approve.submitting')}
                </>
              ) : (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  {t('manpower.approve.confirm')}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={rejectTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            closeRejectDialog()
          }
        }}
        title={t('manpower.reject.title')}
        description={t('manpower.reject.description')}
        label={t('manpower.reject.label')}
        placeholder={t('manpower.reject.placeholder')}
        confirmLabel={t('manpower.reject.confirm')}
        isPending={reviewMutation.isPending}
        error={rejectError}
        fieldError={rejectFieldError}
        onReasonChange={clearRejectErrors}
        onConfirm={handleConfirmReject}
      >
        {rejectTarget ? (
          <div className="space-y-1 rounded-md border border-border bg-muted/50 p-3 text-sm">
            <p className="font-semibold text-foreground">
              {t('manpower.reject.summary', {
                title:
                  rejectTarget.job_title ||
                  rejectTarget.position_name ||
                  t('fallback.untitledPosition'),
                headcount: rejectTarget.headcount,
              })}
            </p>
            <p className="text-xs text-muted-foreground">{rejectTarget.reason}</p>
          </div>
        ) : null}
      </ReasonDialog>

      <CreateManpowerDialog open={isCreateOpen} onOpenChange={setIsCreateOpen} />
      <PublishVacancyDialog
        request={publishTarget}
        open={Boolean(publishTarget)}
        onOpenChange={(open) => {
          if (!open) setPublishTarget(null)
        }}
      />
    </div>
  )
}
