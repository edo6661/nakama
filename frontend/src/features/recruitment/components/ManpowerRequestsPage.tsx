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
  Plus,
  RefreshCw,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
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
import { useMyProfileQuery } from '@/features/employees/hooks/useEmployees'
import { usePositionsQuery } from '@/features/master-data/hooks/useMasterData'
import {
  formatRecruitmentDate,
  getManpowerStatusBadgeVariant,
  getManpowerStatusLabel,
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
import { ApiRequestError, getApiFieldError, isApiErrorDetail } from '@/lib/api'
import { cn } from '@/lib/utils'

const createManpowerSchema = z.object({
  position_id: z.string().min(1, 'Position is required'),
  headcount: z.coerce
    .number()
    .int('Headcount must be a whole number')
    .min(1, 'Minimum headcount is 1')
    .max(100, 'Maximum headcount is 100'),
  job_title: z.string().trim().max(150, 'Job title must be at most 150 characters'),
  job_description: z.string().trim().max(5000, 'Description must be at most 5000 characters'),
  reason: z
    .string()
    .trim()
    .min(1, 'Justification reason is required')
    .max(1000, 'Reason must be at most 1000 characters'),
})

type CreateManpowerValues = z.infer<typeof createManpowerSchema>
type CreateManpowerFormInput = z.input<typeof createManpowerSchema>

const publishVacancySchema = z.object({
  job_title: z
    .string()
    .trim()
    .min(1, 'Public job title is required')
    .max(150, 'Job title must be at most 150 characters'),
  job_description: z
    .string()
    .trim()
    .max(5000, 'Description must be at most 5000 characters'),
})

type PublishVacancyValues = z.infer<typeof publishVacancySchema>

function CreateManpowerDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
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
            form.setError(field, { message })
          }
        }
      }
      form.setError('root', {
        message: getRecruitmentErrorMessage(err, 'Unable to submit manpower request.'),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New Manpower Request</DialogTitle>
          <DialogDescription>
            Request additional headcount for your team. Approved requests can be published by HC to
            the Public Careers portal.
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
          {form.formState.errors.root?.message ? (
            <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="mr-position">Position *</Label>
              <Select
                id="mr-position"
                aria-invalid={Boolean(form.formState.errors.position_id)}
                disabled={positionsQuery.isLoading}
                {...form.register('position_id')}
              >
                <option value="">
                  {positionsQuery.isLoading ? 'Loading positions...' : 'Select a position'}
                </option>
                {positions.map((pos) => (
                  <option key={pos.id} value={pos.id}>
                    {pos.name}
                    {pos.department_name ? ` — ${pos.department_name}` : ''}
                  </option>
                ))}
              </Select>
              {form.formState.errors.position_id?.message ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.position_id.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="mr-headcount">Headcount *</Label>
              <Input
                id="mr-headcount"
                type="number"
                min={1}
                max={100}
                aria-invalid={Boolean(form.formState.errors.headcount)}
                {...form.register('headcount')}
              />
              {form.formState.errors.headcount?.message ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.headcount.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mr-job-title">Public Vacancy Title (Optional)</Label>
            <Input
              id="mr-job-title"
              placeholder="e.g. Senior Backend Engineer (Go & PostgreSQL)"
              aria-invalid={Boolean(form.formState.errors.job_title)}
              {...form.register('job_title')}
            />
            {form.formState.errors.job_title?.message ? (
              <p className="text-xs text-destructive">{form.formState.errors.job_title.message}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mr-job-desc">Job Description (Optional)</Label>
            <textarea
              id="mr-job-desc"
              rows={3}
              placeholder="Outline key responsibilities, required stack, and qualifications..."
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
              {...form.register('job_description')}
            />
            {form.formState.errors.job_description?.message ? (
              <p className="text-xs text-destructive">
                {form.formState.errors.job_description.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="mr-reason">Business Justification / Reason *</Label>
            <textarea
              id="mr-reason"
              rows={2}
              placeholder="Explain why this headcount is needed (e.g. Q3 product roadmap expansion)..."
              aria-invalid={Boolean(form.formState.errors.reason)}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
              {...form.register('reason')}
            />
            {form.formState.errors.reason?.message ? (
              <p className="text-xs text-destructive">{form.formState.errors.reason.message}</p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={createMutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? (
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
  const publishMutation = usePublishManpowerRequestMutation()

  const form = useForm<PublishVacancyValues>({
    resolver: zodResolver(publishVacancySchema),
    defaultValues: {
      job_title: '',
      job_description: '',
    },
  })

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
        message: getRecruitmentErrorMessage(err, 'Unable to update vacancy publication.'),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Publish Vacancy to Public Careers</DialogTitle>
          <DialogDescription>
            Confirm the public job title and description shown to external candidates for{' '}
            {request?.position_name}.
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
            <Label htmlFor="pub-job-title">Public Job Title *</Label>
            <Input
              id="pub-job-title"
              aria-invalid={Boolean(form.formState.errors.job_title)}
              {...form.register('job_title')}
            />
            {form.formState.errors.job_title?.message ? (
              <p className="text-xs text-destructive">{form.formState.errors.job_title.message}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pub-job-desc">Job Description</Label>
            <textarea
              id="pub-job-desc"
              rows={4}
              placeholder="Responsibilities, requirements, and perks..."
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
              {...form.register('job_description')}
            />
            {form.formState.errors.job_description?.message ? (
              <p className="text-xs text-destructive">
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
              Cancel
            </Button>
            <Button type="submit" disabled={publishMutation.isPending}>
              {publishMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Publishing...
                </>
              ) : (
                <>
                  <Globe className="h-4 w-4" aria-hidden="true" />
                  Publish Vacancy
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
  const { user } = useAuth()
  const isHC = user?.active_role === 'HC'
  const [statusFilter, setStatusFilter] = useState<ManpowerRequestStatus | ''>('')
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [publishTarget, setPublishTarget] = useState<ManpowerRequest | null>(null)
  const [actionId, setActionId] = useState<string | null>(null)
  const [rejectTarget, setRejectTarget] = useState<ManpowerRequest | null>(null)
  const [rejectError, setRejectError] = useState<string | null>(null)
  const [rejectFieldError, setRejectFieldError] = useState<string | null>(null)

  const myProfileQuery = useMyProfileQuery(Boolean(user))
  const myEmployeeId = myProfileQuery.data?.id ?? null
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

  const handleApprove = async (id: string) => {
    setActionId(id)
    try {
      await reviewMutation.mutateAsync({ id, payload: { decision: 'APPROVED' } })
    } catch {
      // toast handled by mutation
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
        fieldError ? null : getRecruitmentErrorMessage(err, 'Unable to review manpower request.'),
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
      toast.success('Public careers link copied', { description: url })
    } catch {
      toast.error('Failed to copy link', { description: url })
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Manpower Requests</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Submit headcount requisitions, approve staffing requests, and publish open vacancies to
            your public career portal.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {companyCode ? (
            <>
              <Button variant="outline" size="sm" onClick={() => void handleCopyCareersLink()}>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy Careers Link
              </Button>
              <a
                href={`/careers/${encodeURIComponent(companyCode)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Open Public Careers Page
              </a>
            </>
          ) : null}

          {isHC ? (
            <Link
              to="/recruitment/pipeline"
              className={buttonVariants({ variant: 'secondary', size: 'sm' })}
            >
              <Kanban className="h-4 w-4" aria-hidden="true" />
              Applicant Pipeline
            </Link>
          ) : null}

          <Button size="sm" onClick={() => setIsCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Request
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Total Requests
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{summary.total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Pending Approval
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{summary.pending}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Approved Requisitions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold text-foreground">{summary.approved}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Published Vacancies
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
            <CardTitle>Requisition Queue</CardTitle>
            <CardDescription>
              Review pending requests and control public job board visibility.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2">
            <div className="w-44">
              <Select
                aria-label="Filter by request status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as ManpowerRequestStatus | '')}
              >
                <option value="">All Statuses</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
              </Select>
            </div>
            <Button
              variant="outline"
              size="icon"
              aria-label="Refresh manpower requests"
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
              <AlertCircle className="h-6 w-6 text-destructive" aria-hidden="true" />
              <p className="text-sm text-destructive">
                {getRecruitmentErrorMessage(
                  requestsQuery.error,
                  'Failed to load manpower requests.',
                )}
              </p>
              <Button variant="outline" size="sm" onClick={() => void requestsQuery.refetch()}>
                Retry
              </Button>
            </div>
          ) : requests.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <BriefcaseBusiness className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium text-foreground">No manpower requests found</p>
                <p className="text-xs text-muted-foreground">
                  Submit a new manpower request to begin hiring for an open position.
                </p>
              </div>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Position &amp; Vacancy</TableHead>
                  <TableHead>Requester</TableHead>
                  <TableHead>Quota</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Visibility</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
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
                            {item.job_title || item.position_name || 'Untitled Position'}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {item.position_name}
                            {item.department_name ? ` · ${item.department_name}` : ''}
                          </span>
                          <p
                            className="line-clamp-1 max-w-xs text-xs text-muted-foreground"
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
                            {item.hired_count} / {item.headcount} hired
                          </span>
                          <span className="text-muted-foreground">
                            {item.applicant_count} applicant{item.applicant_count === 1 ? '' : 's'}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          <Badge variant={getManpowerStatusBadgeVariant(item.status)}>
                            {getManpowerStatusLabel(item.status)}
                          </Badge>
                          {item.approved_by_name ? (
                            <span className="text-[11px] text-muted-foreground">
                              by {item.approved_by_name}
                            </span>
                          ) : null}
                          {item.status === 'REJECTED' ? (
                            <ReasonText text={item.review_note} />
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={item.is_published ? 'default' : 'secondary'}>
                          {item.is_published ? (
                            <>
                              <Globe className="h-3 w-3" aria-hidden="true" />
                              Published
                            </>
                          ) : (
                            <>
                              <GlobeLock className="h-3 w-3" aria-hidden="true" />
                              Draft
                            </>
                          )}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          {item.status === 'PENDING' && item.requested_by !== myEmployeeId ? (
                            <>
                              <Button
                                size="sm"
                                variant="default"
                                disabled={isBusy}
                                onClick={() => void handleApprove(item.id)}
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => openRejectDialog(item)}
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                Reject
                              </Button>
                            </>
                          ) : item.status === 'PENDING' ? (
                            <span className="text-xs text-muted-foreground">Awaiting reviewer</span>
                          ) : null}

                          {isHC && item.status === 'APPROVED' ? (
                            item.is_published ? (
                              <>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={isBusy}
                                  onClick={() => setPublishTarget(item)}
                                >
                                  Edit Listing
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isBusy}
                                  onClick={() => void handleUnpublish(item)}
                                >
                                  <GlobeLock className="h-3.5 w-3.5" aria-hidden="true" />
                                  Unpublish
                                </Button>
                              </>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={isBusy}
                                onClick={() => setPublishTarget(item)}
                              >
                                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                                Publish
                              </Button>
                            )
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <ReasonDialog
        open={rejectTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            closeRejectDialog()
          }
        }}
        title="Reject Manpower Request"
        description="The requester will see your reason in the request history."
        label="Rejection reason"
        placeholder="Explain why this manpower request is rejected..."
        confirmLabel="Confirm Rejection"
        isPending={reviewMutation.isPending}
        error={rejectError}
        fieldError={rejectFieldError}
        onReasonChange={clearRejectErrors}
        onConfirm={handleConfirmReject}
      >
        {rejectTarget ? (
          <div className="space-y-1 rounded-md border border-border bg-muted/50 p-3 text-sm">
            <p className="font-semibold text-foreground">
              {rejectTarget.job_title || rejectTarget.position_name || 'Untitled Position'} ·{' '}
              {rejectTarget.headcount} headcount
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
