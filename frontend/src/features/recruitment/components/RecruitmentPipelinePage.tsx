import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  ArrowUpRight,
  ClipboardList,
  ExternalLink,
  FileCheck2,
  FileSignature,
  FileText,
  Loader2,
  Mail,
  MessageSquareText,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import { useAuth } from '@/features/auth/hooks/useAuth'
import { ConvertEmployeeDialog } from '@/features/recruitment/components/ConvertEmployeeDialog'
import { GenerateOfferingDialog } from '@/features/recruitment/components/GenerateOfferingDialog'
import {
  formatOnboardedRelativeDate,
  formatRecruitmentDate,
  getApplicantStageBadgeVariant,
  getApplicantStageLabel,
} from '@/features/recruitment/components/recruitmentUtils'
import {
  getRecruitmentErrorMessage,
  useApplicantsQuery,
  useManpowerRequestsQuery,
  useOpenApplicantResumeMutation,
  useOpenOfferingLetterMutation,
  useUpdateApplicantStageMutation,
} from '@/features/recruitment/hooks/useRecruitment'
import {
  APPLICANT_STAGES,
  ONBOARDED_GRACE_DAYS,
  type Applicant,
  type ApplicantStage,
} from '@/features/recruitment/types/recruitment.types'
import { getFileExtension } from '@/lib/filePreview'
import { formatIDR } from '@/lib/money'
import { parseEnumParam, useSearchParamState } from '@/lib/searchParams'
import { usePresignedFilePreview } from '@/lib/usePresignedFilePreview'
import { cn } from '@/lib/utils'

type PipelineFilePreviewTarget =
  | { kind: 'resume'; applicant: Applicant }
  | { kind: 'offer'; applicant: Applicant }

const parseFocusedStage = parseEnumParam<ApplicantStage | ''>(APPLICANT_STAGES)

const notesSchema = z.object({
  notes: z.string().trim().max(2000, 'Notes must be at most 2000 characters'),
})

type NotesFormValues = z.infer<typeof notesSchema>

function ApplicantNotesDialog({
  applicant,
  open,
  onOpenChange,
}: {
  applicant: Applicant | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const updateStageMutation = useUpdateApplicantStageMutation()
  const form = useForm<NotesFormValues>({
    resolver: zodResolver(notesSchema),
    defaultValues: { notes: '' },
  })

  useEffect(() => {
    if (open && applicant) {
      form.reset({ notes: applicant.notes ?? '' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, applicant?.id])

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!applicant) {
      return
    }
    try {
      await updateStageMutation.mutateAsync({
        applicantId: applicant.id,
        payload: {
          stage: applicant.stage,
          notes: values.notes || null,
        },
      })
      onOpenChange(false)
    } catch (err) {
      // toast alone is hidden behind the native dialog top layer
      form.setError('root', {
        message: getRecruitmentErrorMessage(err, 'Unable to update candidate stage.'),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Recruitment Notes</DialogTitle>
          <DialogDescription>
            Record screening or interview feedback for{' '}
            <span className="font-medium text-foreground">{applicant?.full_name}</span>.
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
            <Label htmlFor="candidate-notes">HC / Interview Notes</Label>
            <textarea
              id="candidate-notes"
              rows={4}
              placeholder="Summarize screening call, technical interview feedback, or salary expectations..."
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
              {...form.register('notes')}
            />
            {form.formState.errors.notes?.message ? (
              <p className="text-xs text-destructive">{form.formState.errors.notes.message}</p>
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
              disabled={updateStageMutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={updateStageMutation.isPending}>
              {updateStageMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving...
                </>
              ) : (
                'Save Notes'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RecruitmentPipelinePage() {
  const { user } = useAuth()
  const [selectedVacancyId, setSelectedVacancyId] = useState<string>('')
  const [searchTerm, setSearchTerm] = useState<string>('')
  const [showAllOnboarded, setShowAllOnboarded] = useState<boolean>(false)
  const [offeringTarget, setOfferingTarget] = useState<Applicant | null>(null)
  const [convertTarget, setConvertTarget] = useState<Applicant | null>(null)
  const [notesTarget, setNotesTarget] = useState<Applicant | null>(null)
  const [updatingStageId, setUpdatingStageId] = useState<string | null>(null)
  const [focusedStage, setFocusedStage] = useSearchParamState('stage', parseFocusedStage, '')
  const stageColumnRefs = useRef<Partial<Record<ApplicantStage, HTMLElement | null>>>({})

  const trimmedSearch = searchTerm.trim()
  const manpowerQuery = useManpowerRequestsQuery()
  const applicantsQuery = useApplicantsQuery({
    manpower_request_id: selectedVacancyId || undefined,
    search: trimmedSearch || undefined,
    converted: showAllOnboarded ? 'all' : 'recent',
  })
  const isKanbanRendered = !applicantsQuery.isLoading && !applicantsQuery.isError

  useEffect(() => {
    if (!focusedStage || !isKanbanRendered) {
      return
    }
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // block "nearest" keeps the page from jumping vertically on mobile; only the board scrolls
    stageColumnRefs.current[focusedStage]?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'center',
    })
  }, [focusedStage, isKanbanRendered])
  const updateStageMutation = useUpdateApplicantStageMutation()
  const { mutateAsync: fetchResumeUrl } = useOpenApplicantResumeMutation()
  const { mutateAsync: fetchOfferingLetterUrl } = useOpenOfferingLetterMutation()

  const fetchPreviewUrl = useCallback(
    async (target: PipelineFilePreviewTarget) => {
      const res =
        target.kind === 'resume'
          ? await fetchResumeUrl(target.applicant.id)
          : await fetchOfferingLetterUrl(target.applicant.id)
      return res.url
    },
    [fetchOfferingLetterUrl, fetchResumeUrl],
  )

  const formatPreviewError = useCallback(
    (err: unknown, target: PipelineFilePreviewTarget) =>
      getRecruitmentErrorMessage(
        err,
        target.kind === 'resume'
          ? 'Failed to generate resume preview link.'
          : 'Failed to generate offering letter preview link.',
      ),
    [],
  )

  const filePreview = usePresignedFilePreview<PipelineFilePreviewTarget>({
    fetchUrl: fetchPreviewUrl,
    formatError: formatPreviewError,
  })

  const previewFileName = useMemo(() => {
    if (!filePreview.target) {
      return null
    }
    if (filePreview.target.kind === 'offer') {
      return `${filePreview.target.applicant.full_name} - Offering Letter.pdf`
    }
    const ext =
      getFileExtension(filePreview.target.applicant.resume_url) ||
      getFileExtension(filePreview.url)
    return `${filePreview.target.applicant.full_name} - CV${ext}`
  }, [filePreview.target, filePreview.url])

  const activeCompany = useMemo(
    () => user?.companies.find((c) => c.company_id === user.active_company_id) ?? null,
    [user],
  )
  const manpowerRequests = useMemo(() => manpowerQuery.data ?? [], [manpowerQuery.data])
  const applicants = useMemo(() => applicantsQuery.data?.items ?? [], [applicantsQuery.data])
  const hiddenOnboardedCount = applicantsQuery.data?.hidden_onboarded_count ?? 0

  const groupedByStage = useMemo(() => {
    const map: Record<ApplicantStage, Applicant[]> = {
      APPLIED: [],
      SCREENING: [],
      INTERVIEW: [],
      OFFERING: [],
      HIRED: [],
      REJECTED: [],
    }
    for (const applicant of applicants) {
      map[applicant.stage].push(applicant)
    }
    return map
  }, [applicants])

  const handleStageChange = async (applicant: Applicant, nextStage: ApplicantStage) => {
    if (applicant.stage === nextStage) {
      return
    }
    setUpdatingStageId(applicant.id)
    try {
      await updateStageMutation.mutateAsync({
        applicantId: applicant.id,
        payload: { stage: nextStage, notes: applicant.notes },
      })
    } finally {
      setUpdatingStageId(null)
    }
  }

  const handleOpenResume = (applicant: Applicant) => {
    void filePreview.openPreview({ kind: 'resume', applicant })
  }

  const handleOpenOfferingLetter = (applicant: Applicant) => {
    void filePreview.openPreview({ kind: 'offer', applicant })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Recruitment Pipeline
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track candidates across hiring stages, issue PDF offering letters, and onboard hired
            talent into active employees.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeCompany?.company_code ? (
            <a
              href={`/careers/${encodeURIComponent(activeCompany.company_code)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Open Public Careers
            </a>
          ) : null}

          <Link
            to="/recruitment/manpower"
            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
          >
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            Manpower Requests
          </Link>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <div className="w-full sm:w-72">
                <Select
                  aria-label="Filter by vacancy"
                  value={selectedVacancyId}
                  onChange={(e) => setSelectedVacancyId(e.target.value)}
                >
                  <option value="">All Job Vacancies</option>
                  {manpowerRequests.map((mr) => (
                    <option key={mr.id} value={mr.id}>
                      {mr.job_title || mr.position_name} ({mr.applicant_count})
                    </option>
                  ))}
                </Select>
              </div>

              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search candidate name, email, phone..."
                  className="pl-9"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {focusedStage ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  aria-label={`Clear ${getApplicantStageLabel(focusedStage)} stage highlight`}
                  onClick={() => setFocusedStage('')}
                >
                  Stage: {getApplicantStageLabel(focusedStage)}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              ) : null}
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {applicants.length} candidate{applicants.length === 1 ? '' : 's'}
              </span>
              <Button
                variant="outline"
                size="icon"
                aria-label="Refresh applicants pipeline"
                onClick={() => void applicantsQuery.refetch()}
                disabled={applicantsQuery.isFetching}
              >
                <RefreshCw
                  className={cn('h-4 w-4', applicantsQuery.isFetching && 'animate-spin')}
                  aria-hidden="true"
                />
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-border/60 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
              <input
                type="checkbox"
                checked={showAllOnboarded}
                onChange={(e) => setShowAllOnboarded(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              <span>
                {showAllOnboarded
                  ? 'Show all onboarded'
                  : `Show all onboarded (${hiddenOnboardedCount} hidden)`}
              </span>
            </label>
            <p className="text-xs text-muted-foreground">
              Onboarded candidates are hidden after {ONBOARDED_GRACE_DAYS} days.
              {trimmedSearch ? ' Search includes all onboarded candidates.' : ''}
            </p>
          </div>
        </CardContent>
      </Card>

      {applicantsQuery.isLoading ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {APPLICANT_STAGES.map((stage) => (
            <div
              key={stage}
              className="w-76 shrink-0 rounded-lg border border-border bg-muted/30 p-3 space-y-3"
            >
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-36 w-full" />
              <Skeleton className="h-36 w-full" />
            </div>
          ))}
        </div>
      ) : applicantsQuery.isError ? (
        <Card className="border-destructive/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
              Failed to Load Applicant Pipeline
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              {getRecruitmentErrorMessage(applicantsQuery.error, 'Could not fetch applicants.')}
            </p>
            <Button variant="outline" size="sm" onClick={() => void applicantsQuery.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {APPLICANT_STAGES.map((stage) => {
            const stageItems = groupedByStage[stage]
            const isFocused = focusedStage === stage
            return (
              <section
                key={stage}
                ref={(node) => {
                  stageColumnRefs.current[stage] = node
                }}
                aria-label={`${getApplicantStageLabel(stage)} stage`}
                aria-current={isFocused ? 'true' : undefined}
                className={cn(
                  'flex w-76 shrink-0 flex-col rounded-xl border bg-muted/35 transition-[border-color,box-shadow]',
                  // inset ring: the board's overflow-x container would clip an outer ring
                  isFocused ? 'border-primary ring-2 ring-inset ring-primary/30' : 'border-border',
                )}
              >
                <div className="flex items-center justify-between border-b border-border px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <Badge variant={getApplicantStageBadgeVariant(stage)}>
                      {getApplicantStageLabel(stage)}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {stage === 'HIRED' && hiddenOnboardedCount > 0 ? (
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {hiddenOnboardedCount} hidden
                      </span>
                    ) : null}
                    <span className="rounded-full bg-background px-2 py-0.5 text-xs font-semibold text-foreground border border-border">
                      {stageItems.length}
                    </span>
                  </div>
                </div>

                <div className="flex flex-1 flex-col gap-3 p-3">
                  {stageItems.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border/80 px-3 py-8 text-center text-xs text-muted-foreground">
                      No candidates in {getApplicantStageLabel(stage)}
                    </div>
                  ) : (
                    stageItems.map((candidate) => {
                      const isConverted = Boolean(candidate.converted_employee_id)
                      const isStageUpdating =
                        updatingStageId === candidate.id && updateStageMutation.isPending
                      const isOpeningResume =
                        filePreview.isLoading &&
                        filePreview.target?.kind === 'resume' &&
                        filePreview.target.applicant.id === candidate.id
                      const isOpeningOffer =
                        filePreview.isLoading &&
                        filePreview.target?.kind === 'offer' &&
                        filePreview.target.applicant.id === candidate.id
                      const canGenerateOffering =
                        !isConverted &&
                        (candidate.stage === 'INTERVIEW' || candidate.stage === 'OFFERING')
                      const canConvert = !isConverted && candidate.stage === 'HIRED'

                      return (
                        <Card key={candidate.id} className="shadow-xs">
                          <CardContent className="flex flex-col gap-3 p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="truncate text-sm font-semibold text-foreground">
                                  {candidate.full_name}
                                </h3>
                                <p className="truncate text-xs text-muted-foreground">
                                  {candidate.job_title || candidate.position_name || 'Open Vacancy'}
                                </p>
                              </div>
                              {isConverted ? (
                                <div className="flex shrink-0 flex-col items-end gap-0.5">
                                  <Badge variant="success" className="gap-1">
                                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                                    Onboarded
                                  </Badge>
                                  {candidate.converted_at ? (
                                    <span
                                      className="text-[11px] text-muted-foreground"
                                      title={formatRecruitmentDate(candidate.converted_at)}
                                    >
                                      Onboarded {formatOnboardedRelativeDate(candidate.converted_at)}
                                    </span>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>

                            <div className="space-y-1 text-xs text-muted-foreground">
                              <p className="flex items-center gap-1.5 truncate" title={candidate.email}>
                                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">{candidate.email}</span>
                              </p>
                              <p className="flex items-center gap-1.5 truncate">
                                <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>{candidate.phone}</span>
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                Applied {formatRecruitmentDate(candidate.created_at)}
                              </p>
                              {candidate.offer ? (
                                <p className="truncate text-[11px] font-medium text-foreground">
                                  Offer: {formatIDR(candidate.offer.basic_salary)}
                                  {candidate.offer.fixed_allowance > 0
                                    ? ` + ${formatIDR(candidate.offer.fixed_allowance)}`
                                    : ''}{' '}
                                  · Start {formatRecruitmentDate(candidate.offer.start_date)}
                                </p>
                              ) : null}
                            </div>

                            {candidate.notes ? (
                              <p className="line-clamp-2 rounded-md bg-muted/60 px-2.5 py-1.5 text-xs text-muted-foreground">
                                {candidate.notes}
                              </p>
                            ) : null}

                            <div className="flex flex-wrap gap-1">
                              <IconButton
                                type="button"
                                label="Open CV"
                                variant="outline"
                                icon={
                                  isOpeningResume ? (
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <FileText className="h-4 w-4" aria-hidden="true" />
                                  )
                                }
                                disabled={isOpeningResume}
                                onClick={() => handleOpenResume(candidate)}
                              />

                              {candidate.offering_letter_url ? (
                                <IconButton
                                  type="button"
                                  label="View offer"
                                  variant="outline"
                                  icon={
                                    isOpeningOffer ? (
                                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    ) : (
                                      <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                                    )
                                  }
                                  disabled={isOpeningOffer}
                                  onClick={() => handleOpenOfferingLetter(candidate)}
                                />
                              ) : null}

                              {!isConverted ? (
                                <IconButton
                                  type="button"
                                  label={candidate.notes ? 'Edit notes' : 'Add notes'}
                                  icon={<MessageSquareText className="h-4 w-4" aria-hidden="true" />}
                                  onClick={() => setNotesTarget(candidate)}
                                />
                              ) : null}
                            </div>

                            <div className="space-y-2 border-t border-border pt-2.5">
                              <div className="flex flex-col gap-1">
                                <label
                                  htmlFor={`stage-${candidate.id}`}
                                  className="text-[11px] font-medium text-muted-foreground"
                                >
                                  Move Stage
                                </label>
                                <Select
                                  id={`stage-${candidate.id}`}
                                  value={candidate.stage}
                                  disabled={isConverted || isStageUpdating}
                                  className="h-8 text-xs"
                                  onChange={(e) =>
                                    void handleStageChange(
                                      candidate,
                                      e.target.value as ApplicantStage,
                                    )
                                  }
                                >
                                  {APPLICANT_STAGES.map((option) => {
                                    const isOptionDisabled =
                                      option !== candidate.stage &&
                                      (candidate.stage === 'HIRED' ||
                                        candidate.stage === 'REJECTED' ||
                                        ((candidate.stage === 'APPLIED' ||
                                          candidate.stage === 'SCREENING') &&
                                          option === 'HIRED'))
                                    return (
                                      <option key={option} value={option} disabled={isOptionDisabled}>
                                        {getApplicantStageLabel(option)}
                                      </option>
                                    )
                                  })}
                                </Select>
                              </div>

                              {canGenerateOffering ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  className="w-full"
                                  onClick={() => setOfferingTarget(candidate)}
                                >
                                  <FileSignature className="h-3.5 w-3.5" aria-hidden="true" />
                                  Offering Letter
                                </Button>
                              ) : null}

                              {canConvert ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="default"
                                  className="w-full"
                                  onClick={() => setConvertTarget(candidate)}
                                >
                                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                                  Convert to Employee
                                </Button>
                              ) : null}

                              {isConverted && candidate.converted_employee_id ? (
                                <Link
                                  to={`/employees/${candidate.converted_employee_id}`}
                                  className={cn(
                                    buttonVariants({ variant: 'outline', size: 'sm' }),
                                    'w-full justify-between',
                                  )}
                                >
                                  <span>View Employee Profile</span>
                                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                              ) : null}
                            </div>
                          </CardContent>
                        </Card>
                      )
                    })
                  )}
                </div>
                {stage === 'HIRED' && !trimmedSearch && (hiddenOnboardedCount > 0 || showAllOnboarded) ? (
                  <div className="flex items-center justify-between gap-2 border-t border-border px-3.5 py-2 text-[11px] text-muted-foreground">
                    <span>
                      {showAllOnboarded
                        ? 'Showing all onboarded'
                        : `${hiddenOnboardedCount} onboarded >${ONBOARDED_GRACE_DAYS}d hidden`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllOnboarded((prev) => !prev)}
                      className="font-medium text-primary hover:underline"
                    >
                      {showAllOnboarded ? `Hide after ${ONBOARDED_GRACE_DAYS}d` : 'Show all'}
                    </button>
                  </div>
                ) : null}
              </section>
            )
          })}
        </div>
      )}

      <GenerateOfferingDialog
        applicant={offeringTarget}
        open={Boolean(offeringTarget)}
        onOpenChange={(open) => {
          if (!open) setOfferingTarget(null)
        }}
        onGenerated={(result) => {
          filePreview.openWithUrl(
            { kind: 'offer', applicant: result.applicant },
            result.offering_letter_url,
          )
        }}
      />

      <ConvertEmployeeDialog
        applicant={convertTarget}
        manpowerRequests={manpowerRequests}
        open={Boolean(convertTarget)}
        onOpenChange={(open) => {
          if (!open) setConvertTarget(null)
        }}
      />

      <ApplicantNotesDialog
        applicant={notesTarget}
        open={Boolean(notesTarget)}
        onOpenChange={(open) => {
          if (!open) setNotesTarget(null)
        }}
      />

      <FilePreviewDialog
        open={filePreview.open}
        onOpenChange={filePreview.onOpenChange}
        title={
          filePreview.target
            ? filePreview.target.kind === 'resume'
              ? `Candidate CV — ${filePreview.target.applicant.full_name}`
              : `Offering Letter — ${filePreview.target.applicant.full_name}`
            : 'File Preview'
        }
        url={filePreview.url}
        fileName={previewFileName}
        mimeType={filePreview.target?.kind === 'offer' ? 'application/pdf' : null}
        isLoading={filePreview.isLoading}
        errorMessage={filePreview.errorMessage}
        onRetry={filePreview.retry}
      />
    </div>
  )
}
