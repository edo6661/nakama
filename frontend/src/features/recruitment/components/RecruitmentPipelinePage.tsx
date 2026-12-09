import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  ArrowUpRight,
  ClipboardList,
  Copy,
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
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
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
import { ApplicantProfileDialog } from '@/features/recruitment/components/ApplicantProfileDialog'
import { ConvertEmployeeDialog } from '@/features/recruitment/components/ConvertEmployeeDialog'
import { GenerateOfferingDialog } from '@/features/recruitment/components/GenerateOfferingDialog'
import {
  formatOnboardedRelativeDate,
  formatRecruitmentDate,
  getApplicantStageBadgeVariant,
  getApplicantStageLabel,
  recruitmentZodMessage,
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
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { getFileExtension } from '@/lib/filePreview'
import { formatIDR } from '@/lib/money'
import { notify } from '@/lib/notify'
import { parseEnumParam, useSearchParamState } from '@/lib/searchParams'
import { usePresignedFilePreview } from '@/lib/usePresignedFilePreview'
import { cn } from '@/lib/utils'

type PipelineFilePreviewTarget =
  | { kind: 'resume'; applicant: Applicant }
  | { kind: 'offer'; applicant: Applicant }

const parseFocusedStage = parseEnumParam<ApplicantStage | ''>(APPLICANT_STAGES)

function canTransitionStage(from: ApplicantStage, to: ApplicantStage): boolean {
  if (from === to) return false
  if (from === 'HIRED' || from === 'REJECTED') return false
  if ((from === 'APPLIED' || from === 'SCREENING') && to === 'HIRED') return false
  return true
}

const notesSchema = z.object({
  notes: z
    .string()
    .trim()
    .max(2000, recruitmentZodMessage('validation.notesMax', { max: 2000 })),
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
  const { t } = useTranslation('recruitment')
  const { t: tCommon } = useTranslation('common')
  const updateStageMutation = useUpdateApplicantStageMutation()
  const form = useForm<NotesFormValues>({
    resolver: zodResolver(notesSchema),
    defaultValues: { notes: '' },
  })
  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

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
        message: getRecruitmentErrorMessage(err, t('error.updateStage')),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('pipeline.notes.title')}</DialogTitle>
          <DialogDescription>
            <Trans
              t={t}
              i18nKey="pipeline.notes.description"
              values={{ name: applicant?.full_name ?? '' }}
              components={{ name: <span className="font-medium text-foreground" /> }}
            />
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
            <Label htmlFor="candidate-notes">{t('pipeline.notes.label')}</Label>
            <textarea
              id="candidate-notes"
              rows={4}
              placeholder={t('pipeline.notes.placeholder')}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
              {...form.register('notes')}
            />
            {form.formState.errors.notes?.message ? (
              <p className="text-xs text-destructive-text">{form.formState.errors.notes.message}</p>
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
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={updateStageMutation.isPending}>
              {updateStageMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('pipeline.notes.saving')}
                </>
              ) : (
                t('pipeline.notes.save')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function RecruitmentPipelinePage() {
  const { t } = useTranslation('recruitment')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const [selectedVacancyId, setSelectedVacancyId] = useState<string>('')
  const [searchTerm, setSearchTerm] = useState<string>('')
  const [showAllOnboarded, setShowAllOnboarded] = useState<boolean>(false)
  const [offeringTarget, setOfferingTarget] = useState<Applicant | null>(null)
  const [convertTarget, setConvertTarget] = useState<Applicant | null>(null)
  const [notesTarget, setNotesTarget] = useState<Applicant | null>(null)
  const [profileTarget, setProfileTarget] = useState<Applicant | null>(null)
  const [updatingStageId, setUpdatingStageId] = useState<string | null>(null)
  const [draggedApplicantId, setDraggedApplicantId] = useState<string | null>(null)
  const [dragOverStage, setDragOverStage] = useState<ApplicantStage | null>(null)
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
        target.kind === 'resume' ? t('error.resumePreview') : t('error.offerPreview'),
      ),
    [t],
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
      return t('pipeline.preview.offerFileName', { name: filePreview.target.applicant.full_name })
    }
    const ext =
      getFileExtension(filePreview.target.applicant.resume_url) ||
      getFileExtension(filePreview.url)
    return t('pipeline.preview.cvFileName', {
      name: filePreview.target.applicant.full_name,
      ext,
    })
  }, [filePreview.target, filePreview.url, t])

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
            {t('pipeline.page.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('pipeline.page.description')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeCompany?.company_code ? (
            <>
              <a
                href={`/careers/${encodeURIComponent(activeCompany.company_code)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                {t('pipeline.page.openCareers')}
              </a>
              <IconButton
                label={t('pipeline.page.copyCareersLink')}
                variant="outline"
                icon={<Copy className="h-4 w-4" aria-hidden="true" />}
                onClick={() => {
                  const url = `${window.location.origin}/careers/${encodeURIComponent(activeCompany.company_code)}`
                  void navigator.clipboard.writeText(url).then(() => {
                    notify.success(t('pipeline.page.careersLinkCopied'))
                  })
                }}
              />
            </>
          ) : null}

          <Link
            to="/recruitment/manpower"
            className={buttonVariants({ variant: 'secondary', size: 'sm' })}
          >
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            {t('pipeline.page.manpower')}
          </Link>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 pt-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <div className="w-full sm:w-72">
                <Select
                  aria-label={t('pipeline.filters.vacancyLabel')}
                  value={selectedVacancyId}
                  onChange={(e) => setSelectedVacancyId(e.target.value)}
                >
                  <option value="">{t('pipeline.filters.allVacancies')}</option>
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
                  placeholder={t('pipeline.filters.searchPlaceholder')}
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
                  aria-label={t('pipeline.filters.clearStage', {
                    stage: getApplicantStageLabel(t, focusedStage),
                  })}
                  onClick={() => setFocusedStage('')}
                >
                  {t('pipeline.filters.stageHighlight', {
                    stage: getApplicantStageLabel(t, focusedStage),
                  })}
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              ) : null}
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                {t('pipeline.filters.candidateCount', { count: applicants.length })}
              </span>
              <Button
                variant="outline"
                size="icon"
                aria-label={t('pipeline.filters.refresh')}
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
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs font-medium text-foreground sm:min-h-0">
              <input
                type="checkbox"
                checked={showAllOnboarded}
                onChange={(e) => setShowAllOnboarded(e.target.checked)}
                className="h-4 w-4 rounded border-input accent-primary"
              />
              <span>
                {showAllOnboarded
                  ? t('pipeline.filters.showAllOnboarded')
                  : t('pipeline.filters.showAllOnboardedHidden', { count: hiddenOnboardedCount })}
              </span>
            </label>
            <p className="text-xs text-muted-foreground">
              {t('pipeline.filters.graceHint', { days: ONBOARDED_GRACE_DAYS })}
              {trimmedSearch ? ` ${t('pipeline.filters.searchHint')}` : ''}
            </p>
          </div>
        </CardContent>
      </Card>

      {applicantsQuery.isLoading ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {APPLICANT_STAGES.map((stage) => (
            <div
              key={stage}
              className="w-66 shrink-0 rounded-lg border border-border bg-muted/30 p-3 space-y-3"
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
            <CardTitle as="h2" className="flex items-center gap-2 text-destructive-text">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
              {t('pipeline.error.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground">
              {getRecruitmentErrorMessage(applicantsQuery.error, t('error.loadApplicants'))}
            </p>
            <Button variant="outline" size="sm" onClick={() => void applicantsQuery.refetch()}>
              {tCommon('actions.retry')}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {APPLICANT_STAGES.map((stage) => {
            const stageItems = groupedByStage[stage]
            const isFocused = focusedStage === stage
            const draggedApplicant = draggedApplicantId
              ? applicants.find((a) => a.id === draggedApplicantId) ?? null
              : null
            const isValidDropTarget =
              Boolean(draggedApplicant) &&
              !draggedApplicant?.converted_employee_id &&
              canTransitionStage(draggedApplicant!.stage, stage)
            const isDragOver = dragOverStage === stage && isValidDropTarget
            return (
              <section
                key={stage}
                ref={(node) => {
                  stageColumnRefs.current[stage] = node
                }}
                aria-label={t('pipeline.column.ariaLabel', {
                  stage: getApplicantStageLabel(t, stage),
                })}
                aria-current={isFocused ? 'true' : undefined}
                onDragOver={(e) => {
                  if (!isValidDropTarget) return
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (dragOverStage !== stage) setDragOverStage(stage)
                }}
                onDragLeave={(e) => {
                  if (
                    dragOverStage === stage &&
                    !e.currentTarget.contains(e.relatedTarget as Node | null)
                  ) {
                    setDragOverStage(null)
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOverStage(null)
                  setDraggedApplicantId(null)
                  if (draggedApplicant && isValidDropTarget) {
                    void handleStageChange(draggedApplicant, stage)
                  }
                }}
                className={cn(
                  'flex w-66 shrink-0 flex-col rounded-xl border bg-muted/35 transition-colors',
                  // inset ring: the board's overflow-x container would clip an outer ring
                  isDragOver
                    ? 'border-primary bg-primary/5 ring-2 ring-inset ring-primary/40'
                    : isFocused
                      ? 'border-primary ring-2 ring-inset ring-primary/30'
                      : 'border-border',
                )}
              >
                <div className="flex items-center justify-between border-b border-border px-3.5 py-3">
                  <div className="flex items-center gap-2">
                    <Badge variant={getApplicantStageBadgeVariant(stage)}>
                      {getApplicantStageLabel(t, stage)}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {stage === 'HIRED' && hiddenOnboardedCount > 0 ? (
                      <span className="text-xs font-medium text-muted-foreground">
                        {t('pipeline.column.hiddenCount', { count: hiddenOnboardedCount })}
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
                      {t('pipeline.column.empty', { stage: getApplicantStageLabel(t, stage) })}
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
                      const isDraggable =
                        !isConverted &&
                        !isStageUpdating &&
                        candidate.stage !== 'HIRED' &&
                        candidate.stage !== 'REJECTED'

                      return (
                        <Card
                          key={candidate.id}
                          draggable={isDraggable}
                          onDragStart={(e) => {
                            if (!isDraggable) return
                            e.dataTransfer.effectAllowed = 'move'
                            e.dataTransfer.setData('text/plain', candidate.id)
                            setDraggedApplicantId(candidate.id)
                          }}
                          onDragEnd={() => {
                            setDraggedApplicantId(null)
                            setDragOverStage(null)
                          }}
                          className={cn(
                            isDraggable && 'cursor-grab active:cursor-grabbing',
                            draggedApplicantId === candidate.id && 'opacity-60',
                          )}
                        >
                          <CardContent className="flex flex-col gap-3 p-3.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <h3 className="truncate text-sm font-semibold text-foreground">
                                  {candidate.full_name}
                                </h3>
                                <p className="truncate text-xs text-muted-foreground">
                                  {candidate.job_title ||
                                    candidate.position_name ||
                                    t('fallback.openVacancy')}
                                </p>
                              </div>
                              {isConverted ? (
                                <div className="flex shrink-0 flex-col items-end gap-0.5">
                                  <Badge variant="success" className="gap-1">
                                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                                    {t('pipeline.card.onboarded')}
                                  </Badge>
                                  {candidate.converted_at ? (
                                    <span
                                      className="text-xs text-muted-foreground"
                                      title={formatRecruitmentDate(candidate.converted_at)}
                                    >
                                      {t('pipeline.card.onboardedWhen', {
                                        when: formatOnboardedRelativeDate(candidate.converted_at),
                                      })}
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
                              <p className="text-xs text-muted-foreground">
                                {t('pipeline.card.applied', {
                                  date: formatRecruitmentDate(candidate.created_at),
                                })}
                              </p>
                              {candidate.offer ? (
                                <p className="truncate text-xs font-medium text-foreground">
                                  {candidate.offer.fixed_allowance > 0
                                    ? t('pipeline.card.offerWithAllowance', {
                                        salary: formatIDR(candidate.offer.basic_salary),
                                        allowance: formatIDR(candidate.offer.fixed_allowance),
                                        start: formatRecruitmentDate(candidate.offer.start_date),
                                      })
                                    : t('pipeline.card.offerNoAllowance', {
                                        salary: formatIDR(candidate.offer.basic_salary),
                                        start: formatRecruitmentDate(candidate.offer.start_date),
                                      })}
                                </p>
                              ) : null}
                              {candidate.stage === 'OFFERING' ? (
                                <p className="text-xs text-muted-foreground">
                                  {candidate.offering_letter_url
                                    ? t('pipeline.card.offerStatusGenerated')
                                    : t('pipeline.card.offerStatusPending')}
                                </p>
                              ) : null}
                            </div>

                            {candidate.notes ? (
                              <div className="rounded-md bg-muted/60 px-2.5 py-1.5">
                                <p className="line-clamp-2 text-xs text-muted-foreground">
                                  {candidate.notes}
                                </p>
                              </div>
                            ) : null}

                            <div className="flex flex-wrap gap-1">
                              <IconButton
                                type="button"
                                label={t('pipeline.card.openCv')}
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

                              <IconButton
                                type="button"
                                label={t('pipeline.card.viewProfile')}
                                variant="outline"
                                icon={<UserRound className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setProfileTarget(candidate)}
                              />

                              {candidate.offering_letter_url ? (
                                <IconButton
                                  type="button"
                                  label={t('pipeline.card.viewOffer')}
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
                                  label={
                                    candidate.notes
                                      ? t('pipeline.card.editNotes')
                                      : t('pipeline.card.addNotes')
                                  }
                                  icon={<MessageSquareText className="h-4 w-4" aria-hidden="true" />}
                                  onClick={() => setNotesTarget(candidate)}
                                />
                              ) : null}
                            </div>

                            <div className="space-y-2 border-t border-border pt-2.5">
                              <div className="flex flex-col gap-1">
                                <label
                                  htmlFor={`stage-${candidate.id}`}
                                  className="text-xs font-medium text-muted-foreground"
                                >
                                  {t('pipeline.card.moveStage')}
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
                                      !canTransitionStage(candidate.stage, option)
                                    return (
                                      <option key={option} value={option} disabled={isOptionDisabled}>
                                        {getApplicantStageLabel(t, option)}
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
                                  {candidate.offering_letter_url
                                    ? t('pipeline.card.regenerateOffering')
                                    : t('pipeline.card.offeringLetter')}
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
                                  {t('pipeline.card.convert')}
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
                                  <span>{t('pipeline.card.viewEmployee')}</span>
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
                  <div className="flex items-center justify-between gap-2 border-t border-border px-3.5 py-2 text-xs text-muted-foreground">
                    <span>
                      {showAllOnboarded
                        ? t('pipeline.column.showingAllOnboarded')
                        : t('pipeline.column.hiddenAfterDays', {
                            count: hiddenOnboardedCount,
                            days: ONBOARDED_GRACE_DAYS,
                          })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllOnboarded((prev) => !prev)}
                      className="-my-1 rounded px-1.5 py-1 font-medium text-primary hover:underline"
                    >
                      {showAllOnboarded
                        ? t('pipeline.column.hideAfterDays', { days: ONBOARDED_GRACE_DAYS })
                        : t('pipeline.column.showAll')}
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

      <ApplicantProfileDialog
        applicant={profileTarget}
        open={Boolean(profileTarget)}
        onOpenChange={(open) => {
          if (!open) setProfileTarget(null)
        }}
        onOpenResume={handleOpenResume}
      />

      <FilePreviewDialog
        open={filePreview.open}
        onOpenChange={filePreview.onOpenChange}
        title={
          filePreview.target
            ? filePreview.target.kind === 'resume'
              ? t('pipeline.preview.candidateCv', { name: filePreview.target.applicant.full_name })
              : t('pipeline.preview.offeringLetter', {
                  name: filePreview.target.applicant.full_name,
                })
            : t('pipeline.preview.fallbackTitle')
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
