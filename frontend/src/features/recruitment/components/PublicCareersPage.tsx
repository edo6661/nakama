import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  Send,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { z } from 'zod'

import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
import { FilePreviewDialog } from '@/components/ui/file-preview-dialog'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  formatRecruitmentDate,
  getApplicantStageLabel,
} from '@/features/recruitment/components/recruitmentUtils'
import {
  getRecruitmentErrorMessage,
  useApplyPublicJobMutation,
  usePublicCareersQuery,
} from '@/features/recruitment/hooks/useRecruitment'
import {
  MAX_RESUME_BYTES,
  type Applicant,
  type PublicVacancy,
} from '@/features/recruitment/types/recruitment.types'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'
import { formatPreviewFileSize } from '@/lib/filePreview'
import { cn } from '@/lib/utils'

type CareersValidationKey = Extract<ParseKeys<'careers'>, `validation.${string}`>

// lazy zod message so the public form follows the active language at validation time
function careersMessage(
  key: CareersValidationKey,
  params?: Record<string, string | number>,
): { error: () => string } {
  return { error: () => i18n.t(key, { ns: 'careers', ...params }) }
}

const applyFormSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, careersMessage('validation.fullNameRequired'))
    .max(150, careersMessage('validation.fullNameMax', { max: 150 })),
  email: z
    .string()
    .trim()
    .min(1, careersMessage('validation.emailRequired'))
    .email(careersMessage('validation.emailInvalid'))
    .max(150, careersMessage('validation.emailMax', { max: 150 })),
  phone: z
    .string()
    .trim()
    .min(1, careersMessage('validation.phoneRequired'))
    .max(30, careersMessage('validation.phoneMax', { max: 30 })),
  notes: z
    .string()
    .trim()
    .max(1000, careersMessage('validation.notesMax', { max: 1000 })),
  resume: z
    .custom<File | null>(
      (value) => value instanceof File,
      careersMessage('validation.resumeRequired'),
    )
    .refine(
      (file) =>
        file !== null &&
        (file.type === 'application/pdf' ||
          file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
          file.name.toLowerCase().endsWith('.pdf') ||
          file.name.toLowerCase().endsWith('.docx')),
      careersMessage('validation.resumeType'),
    )
    .refine((file) => file !== null && file.size > 0, careersMessage('validation.resumeEmpty'))
    .refine(
      (file) => file !== null && file.size <= MAX_RESUME_BYTES,
      careersMessage('validation.resumeTooLarge'),
    ),
})

type ApplyFormValues = z.infer<typeof applyFormSchema>

interface ApplyJobDialogProps {
  companyCode: string
  companyName: string
  vacancy: PublicVacancy | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

function ApplyJobDialog({
  companyCode,
  companyName,
  vacancy,
  open,
  onOpenChange,
}: ApplyJobDialogProps) {
  const { t } = useTranslation('careers')
  const { t: tCommon } = useTranslation('common')
  const { t: tRecruitment } = useTranslation('recruitment')
  const applyMutation = useApplyPublicJobMutation(companyCode)
  const resumeInputRef = useRef<HTMLInputElement>(null)
  const [submittedApplicant, setSubmittedApplicant] = useState<Applicant | null>(null)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)

  const form = useForm<ApplyFormValues>({
    resolver: zodResolver(applyFormSchema),
    defaultValues: {
      full_name: '',
      email: '',
      phone: '',
      notes: '',
      resume: null as unknown as File,
    },
  })
  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  const selectedFile = useWatch({ control: form.control, name: 'resume' }) as File | null

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setIsPreviewOpen(false)
      setSubmittedApplicant(null)
      applyMutation.reset()
      form.reset({
        full_name: '',
        email: '',
        phone: '',
        notes: '',
        resume: null as unknown as File,
      })
      if (resumeInputRef.current) {
        resumeInputRef.current.value = ''
      }
    }
    onOpenChange(nextOpen)
  }

  const clearResume = () => {
    setIsPreviewOpen(false)
    form.setValue('resume', null as unknown as File, {
      shouldValidate: form.formState.isSubmitted,
    })
    if (!form.formState.isSubmitted) {
      form.clearErrors('resume')
    }
    if (resumeInputRef.current) {
      resumeInputRef.current.value = ''
    }
  }

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!vacancy || !values.resume) {
      return
    }
    try {
      const created = await applyMutation.mutateAsync({
        manpower_request_id: vacancy.id,
        full_name: values.full_name,
        email: values.email,
        phone: values.phone,
        notes: values.notes || null,
        resume: values.resume,
      })
      setSubmittedApplicant(created)
    } catch (err) {
      if (err instanceof ApiRequestError && isApiErrorDetail(err.error) && err.error.fields) {
        for (const [field, message] of Object.entries(err.error.fields)) {
          if (
            field === 'full_name' ||
            field === 'email' ||
            field === 'phone' ||
            field === 'notes' ||
            field === 'resume'
          ) {
            form.setError(field, { type: 'server', message })
          }
        }
      }
      form.setError('root', {
        message: getRecruitmentErrorMessage(err, t('error.submit')),
      })
    }
  })

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        {submittedApplicant ? (
          <div className="flex flex-col items-center gap-4 py-4 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success/15 text-success">
              <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <DialogTitle className="text-xl">{t('success.title')}</DialogTitle>
              <DialogDescription className="text-sm">
                <Trans
                  t={t}
                  i18nKey="success.description"
                  values={{
                    name: submittedApplicant.full_name,
                    job: vacancy?.job_title ?? vacancy?.position_name ?? '',
                    company: companyName,
                  }}
                  components={{ strong: <span className="font-medium text-foreground" /> }}
                />
              </DialogDescription>
            </div>

            <div className="w-full rounded-lg border border-border bg-muted/40 p-4 text-left text-xs">
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-muted-foreground">{t('success.email')}</span>
                <span className="font-medium text-foreground">{submittedApplicant.email}</span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-muted-foreground">{t('success.stage')}</span>
                <Badge variant="secondary">
                  {getApplicantStageLabel(tRecruitment, 'APPLIED')}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-muted-foreground">{t('success.reference')}</span>
                <code className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                  {submittedApplicant.id.slice(0, 8).toUpperCase()}
                </code>
              </div>
            </div>

            <DialogFooter className="w-full sm:justify-center">
              <Button type="button" onClick={() => handleDialogOpenChange(false)}>
                {t('success.back')}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                {t('apply.title', { title: vacancy?.job_title ?? vacancy?.position_name ?? '' })}
              </DialogTitle>
              <DialogDescription>
                {t('apply.description', {
                  department: vacancy?.department_name ?? '',
                  company: companyName,
                })}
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

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="apply-full-name">{t('apply.fullName')}</Label>
                <Input
                  id="apply-full-name"
                  placeholder={t('apply.fullNamePlaceholder')}
                  aria-invalid={Boolean(form.formState.errors.full_name)}
                  {...form.register('full_name')}
                />
                {form.formState.errors.full_name?.message ? (
                  <p className="text-xs text-destructive">{form.formState.errors.full_name.message}</p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="apply-email">{t('apply.email')}</Label>
                  <Input
                    id="apply-email"
                    type="email"
                    placeholder="nadia@example.com"
                    aria-invalid={Boolean(form.formState.errors.email)}
                    {...form.register('email')}
                  />
                  {form.formState.errors.email?.message ? (
                    <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="apply-phone">{t('apply.phone')}</Label>
                  <Input
                    id="apply-phone"
                    type="tel"
                    placeholder="081234567890"
                    aria-invalid={Boolean(form.formState.errors.phone)}
                    {...form.register('phone')}
                  />
                  {form.formState.errors.phone?.message ? (
                    <p className="text-xs text-destructive">{form.formState.errors.phone.message}</p>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="apply-resume">{t('apply.resume')}</Label>
                {selectedFile instanceof File ? (
                  <div
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg border border-input bg-muted/30 px-3 py-2.5 text-sm',
                      form.formState.errors.resume && 'border-destructive bg-destructive/5',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="truncate font-medium text-foreground">
                        {selectedFile.name}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        ({formatPreviewFileSize(selectedFile.size) ?? '0 B'})
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('apply.previewFile')}
                        title={t('apply.previewFile')}
                        onClick={() => setIsPreviewOpen(true)}
                        disabled={applyMutation.isPending}
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={t('apply.removeFile')}
                        title={t('apply.removeFile')}
                        onClick={clearResume}
                        disabled={applyMutation.isPending}
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                ) : (
                  <label
                    htmlFor="apply-resume"
                    className={cn(
                      'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-muted/30 px-4 py-5 text-center transition-colors hover:bg-accent/40',
                      form.formState.errors.resume && 'border-destructive bg-destructive/5',
                    )}
                  >
                    <Upload className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-foreground">
                        {t('apply.resumeSelect')}
                      </p>
                      <p className="text-xs text-muted-foreground">{t('apply.resumeHint')}</p>
                    </div>
                  </label>
                )}
                <input
                  ref={resumeInputRef}
                  id="apply-resume"
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  disabled={applyMutation.isPending}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null
                    form.setValue('resume', file as File, { shouldValidate: true })
                  }}
                />
                {form.formState.errors.resume?.message ? (
                  <p className="text-xs text-destructive">{form.formState.errors.resume.message}</p>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="apply-notes">{t('apply.notes')}</Label>
                <textarea
                  id="apply-notes"
                  rows={3}
                  placeholder={t('apply.notesPlaceholder')}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                  {...form.register('notes')}
                />
                {form.formState.errors.notes?.message ? (
                  <p className="text-xs text-destructive">{form.formState.errors.notes.message}</p>
                ) : null}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleDialogOpenChange(false)}
                  disabled={applyMutation.isPending}
                >
                  {tCommon('actions.cancel')}
                </Button>
                <Button type="submit" disabled={applyMutation.isPending}>
                  {applyMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      {t('apply.submitting')}
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      {t('apply.submit')}
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
    <FilePreviewDialog
      open={isPreviewOpen && selectedFile instanceof File}
      onOpenChange={setIsPreviewOpen}
      title={t('apply.cvPreview')}
      file={selectedFile instanceof File ? selectedFile : null}
    />
    </>
  )
}

export function PublicCareersPage() {
  const { t } = useTranslation('careers')
  const { companyCode = '' } = useParams<{ companyCode: string }>()
  const careersQuery = usePublicCareersQuery(companyCode)
  const [selectedVacancy, setSelectedVacancy] = useState<PublicVacancy | null>(null)
  const [isApplyOpen, setIsApplyOpen] = useState(false)

  const company = careersQuery.data?.company
  const vacancies = careersQuery.data?.vacancies ?? []
  const isNotFound =
    careersQuery.error instanceof ApiRequestError && careersQuery.error.status === 404

  const handleOpenApply = (vacancy: PublicVacancy) => {
    setSelectedVacancy(vacancy)
    setIsApplyOpen(true)
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-card/85 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {company?.logo_url ? (
              <img
                src={company.logo_url}
                alt={company.name}
                className="h-9 w-9 rounded-lg border border-border object-cover"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="flex min-w-0 flex-col">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold text-foreground">
                  {company?.name ?? t('header.fallbackName')}
                </span>
                {company?.code ? (
                  <Badge variant="secondary" className="hidden sm:inline-flex">
                    {company.code}
                  </Badge>
                ) : null}
              </div>
              <span className="text-xs text-muted-foreground">{t('header.subtitle')}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <LanguageSwitcher />
            <ThemeToggle />
            <Link to="/login" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              {t('header.employeeSignIn')}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        {careersQuery.isLoading ? (
          <div className="space-y-6">
            <Skeleton className="h-36 w-full rounded-xl" />
            <div className="grid gap-4 md:grid-cols-2">
              <Skeleton className="h-52 rounded-xl" />
              <Skeleton className="h-52 rounded-xl" />
            </div>
          </div>
        ) : isNotFound ? (
          <Card className="mx-auto max-w-lg text-center">
            <CardHeader>
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
                <AlertCircle className="h-6 w-6" aria-hidden="true" />
              </div>
              <CardTitle>{t('notFound.title')}</CardTitle>
              <CardDescription>
                <Trans
                  t={t}
                  i18nKey="notFound.description"
                  values={{ code: companyCode }}
                  components={{
                    code: (
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground" />
                    ),
                  }}
                />
              </CardDescription>
            </CardHeader>
            <CardFooter className="justify-center">
              <Link to="/login" className={buttonVariants({ variant: 'outline' })}>
                {t('notFound.login')}
              </Link>
            </CardFooter>
          </Card>
        ) : careersQuery.isError ? (
          <Card className="mx-auto max-w-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
                {t('loadFailed.title')}
              </CardTitle>
              <CardDescription>
                {getRecruitmentErrorMessage(careersQuery.error, t('loadFailed.fallback'))}
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Button variant="outline" onClick={() => void careersQuery.refetch()}>
                {t('loadFailed.retry')}
              </Button>
            </CardFooter>
          </Card>
        ) : (
          <div className="flex flex-col gap-8">
            <section className="rounded-xl border border-border bg-card p-6 shadow-xs sm:p-8">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="space-y-2">
                  <Badge variant="secondary" className="w-fit gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('hero.badge')}
                  </Badge>
                  <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    {t('hero.title', { company: company?.name ?? '' })}
                  </h1>
                  <p className="max-w-2xl text-sm text-muted-foreground">
                    {t('hero.description')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
                  <BriefcaseBusiness className="h-5 w-5 text-primary" aria-hidden="true" />
                  <div>
                    <p className="text-lg font-bold leading-none text-foreground">
                      {vacancies.length}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t('hero.openPositions', { count: vacancies.length })}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {vacancies.length === 0 ? (
              <Card className="py-12 text-center">
                <CardContent className="flex flex-col items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <BriefcaseBusiness className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h2 className="text-lg font-semibold text-foreground">{t('empty.title')}</h2>
                  <p className="max-w-md text-sm text-muted-foreground">
                    {t('empty.description', { company: company?.name ?? '' })}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <section className="grid gap-4 md:grid-cols-2">
                {vacancies.map((vacancy) => {
                  const hasQuota = vacancy.remaining_quota > 0
                  return (
                    <Card key={vacancy.id} className="flex flex-col justify-between">
                      <CardHeader>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <Badge variant="outline">{vacancy.department_name}</Badge>
                            <CardTitle className="pt-1 text-lg">{vacancy.job_title}</CardTitle>
                            <CardDescription className="text-xs">
                              {t('card.roleAndPosted', {
                                position: vacancy.position_name,
                                date: formatRecruitmentDate(vacancy.created_at),
                              })}
                            </CardDescription>
                          </div>
                          <Badge variant={hasQuota ? 'success' : 'secondary'}>
                            {hasQuota
                              ? t('card.slotsLeft', { count: vacancy.remaining_quota })
                              : t('card.quotaFilled')}
                          </Badge>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        <p className="line-clamp-4 whitespace-pre-line text-sm text-muted-foreground">
                          {vacancy.job_description ||
                            t('card.defaultDescription', {
                              position: vacancy.position_name,
                              department: vacancy.department_name,
                            })}
                        </p>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('card.quota', { count: vacancy.headcount })}
                          </span>
                          <span>{t('card.applicants', { count: vacancy.applicant_count })}</span>
                        </div>
                      </CardContent>

                      <CardFooter className="border-t border-border pt-4">
                        <Button
                          className="w-full"
                          disabled={!hasQuota}
                          onClick={() => handleOpenApply(vacancy)}
                        >
                          {hasQuota ? t('card.apply') : t('card.filled')}
                        </Button>
                      </CardFooter>
                    </Card>
                  )
                })}
              </section>
            )}
          </div>
        )}
      </main>

      {company ? (
        <ApplyJobDialog
          companyCode={company.code}
          companyName={company.name}
          vacancy={selectedVacancy}
          open={isApplyOpen}
          onOpenChange={setIsApplyOpen}
        />
      ) : null}
    </div>
  )
}
