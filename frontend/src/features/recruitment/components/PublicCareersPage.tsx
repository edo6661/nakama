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
import { useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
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
import { formatRecruitmentDate } from '@/features/recruitment/components/recruitmentUtils'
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
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'
import { formatPreviewFileSize } from '@/lib/filePreview'
import { cn } from '@/lib/utils'

const applyFormSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(1, 'Full name is required')
    .max(150, 'Full name must be at most 150 characters'),
  email: z
    .string()
    .trim()
    .min(1, 'Email address is required')
    .email('Enter a valid email address')
    .max(150, 'Email must be at most 150 characters'),
  phone: z
    .string()
    .trim()
    .min(1, 'Phone number is required')
    .max(30, 'Phone number must be at most 30 characters'),
  notes: z.string().trim().max(1000, 'Cover note must be at most 1000 characters'),
  resume: z
    .custom<File | null>((value) => value instanceof File, {
      message: 'Please attach your CV in PDF or DOCX format (max 5 MB)',
    })
    .refine(
      (file) =>
        file !== null &&
        (file.type === 'application/pdf' ||
          file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
          file.name.toLowerCase().endsWith('.pdf') ||
          file.name.toLowerCase().endsWith('.docx')),
      { message: 'Only PDF or DOCX files are accepted' },
    )
    .refine((file) => file !== null && file.size > 0, {
      message: 'Selected resume file is empty',
    })
    .refine((file) => file !== null && file.size <= MAX_RESUME_BYTES, {
      message: 'Resume file size must not exceed 5 MB',
    }),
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
            form.setError(field, { message })
          }
        }
      }
      form.setError('root', {
        message: getRecruitmentErrorMessage(err, 'Unable to submit your application.'),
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
              <DialogTitle className="text-xl">Application Received</DialogTitle>
              <DialogDescription className="text-sm">
                Thank you, <span className="font-medium text-foreground">{submittedApplicant.full_name}</span>.
                Your application for{' '}
                <span className="font-medium text-foreground">
                  {vacancy?.job_title ?? vacancy?.position_name}
                </span>{' '}
                at <span className="font-medium text-foreground">{companyName}</span> has been submitted.
              </DialogDescription>
            </div>

            <div className="w-full rounded-lg border border-border bg-muted/40 p-4 text-left text-xs">
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-muted-foreground">Applicant Email</span>
                <span className="font-medium text-foreground">{submittedApplicant.email}</span>
              </div>
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-muted-foreground">Current Stage</span>
                <Badge variant="secondary">Applied</Badge>
              </div>
              <div className="flex items-center justify-between gap-2 py-1">
                <span className="text-muted-foreground">Reference ID</span>
                <code className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                  {submittedApplicant.id.slice(0, 8).toUpperCase()}
                </code>
              </div>
            </div>

            <DialogFooter className="w-full sm:justify-center">
              <Button type="button" onClick={() => handleDialogOpenChange(false)}>
                Back to Open Positions
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Apply for {vacancy?.job_title ?? vacancy?.position_name}</DialogTitle>
              <DialogDescription>
                {vacancy?.department_name} &middot; {companyName}. Complete your details and upload
                your CV in PDF or DOCX format (max 5 MB).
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
                <Label htmlFor="apply-full-name">Full Name *</Label>
                <Input
                  id="apply-full-name"
                  placeholder="e.g. Nadia Kusuma"
                  aria-invalid={Boolean(form.formState.errors.full_name)}
                  {...form.register('full_name')}
                />
                {form.formState.errors.full_name?.message ? (
                  <p className="text-xs text-destructive">{form.formState.errors.full_name.message}</p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="apply-email">Email Address *</Label>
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
                  <Label htmlFor="apply-phone">Phone / WhatsApp *</Label>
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
                <Label htmlFor="apply-resume">Resume / CV (PDF or DOCX, max 5 MB) *</Label>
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
                        aria-label="Preview file"
                        title="Preview file"
                        onClick={() => setIsPreviewOpen(true)}
                        disabled={applyMutation.isPending}
                      >
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remove file"
                        title="Remove file"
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
                        Click to select PDF or DOCX resume
                      </p>
                      <p className="text-xs text-muted-foreground">
                        PDF or DOCX document up to 5 MB
                      </p>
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
                <Label htmlFor="apply-notes">Cover Note / Portfolio Link (Optional)</Label>
                <textarea
                  id="apply-notes"
                  rows={3}
                  placeholder="Share a brief summary of your experience, LinkedIn/portfolio URL, or notice period..."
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
                  Cancel
                </Button>
                <Button type="submit" disabled={applyMutation.isPending}>
                  {applyMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" aria-hidden="true" />
                      Submit Application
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
      title="CV Preview"
      file={selectedFile instanceof File ? selectedFile : null}
    />
    </>
  )
}

export function PublicCareersPage() {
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
                  {company?.name ?? 'Nakama Careers'}
                </span>
                {company?.code ? (
                  <Badge variant="secondary" className="hidden sm:inline-flex">
                    {company.code}
                  </Badge>
                ) : null}
              </div>
              <span className="text-xs text-muted-foreground">Public Careers Portal</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <LanguageSwitcher />
            <ThemeToggle />
            <Link to="/login" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Employee Sign In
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
              <CardTitle>Company Careers Not Found</CardTitle>
              <CardDescription>
                No organization matches the career code{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">
                  {companyCode}
                </code>
                . Please verify the career link with the hiring team.
              </CardDescription>
            </CardHeader>
            <CardFooter className="justify-center">
              <Link to="/login" className={buttonVariants({ variant: 'outline' })}>
                Go to Workspace Login
              </Link>
            </CardFooter>
          </Card>
        ) : careersQuery.isError ? (
          <Card className="mx-auto max-w-lg">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-destructive">
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
                Unable to Load Open Positions
              </CardTitle>
              <CardDescription>
                {getRecruitmentErrorMessage(
                  careersQuery.error,
                  'Could not reach the careers service.',
                )}
              </CardDescription>
            </CardHeader>
            <CardFooter>
              <Button variant="outline" onClick={() => void careersQuery.refetch()}>
                Try Again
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
                    We&apos;re Hiring
                  </Badge>
                  <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    Join {company?.name}
                  </h1>
                  <p className="max-w-2xl text-sm text-muted-foreground">
                    Explore open roles across our teams. Submit your application directly with your
                    PDF or DOCX resume—no account registration required.
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 rounded-lg border border-border bg-muted/40 px-4 py-3">
                  <BriefcaseBusiness className="h-5 w-5 text-primary" aria-hidden="true" />
                  <div>
                    <p className="text-lg font-bold leading-none text-foreground">
                      {vacancies.length}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Open {vacancies.length === 1 ? 'Position' : 'Positions'}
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
                  <h2 className="text-lg font-semibold text-foreground">No Open Positions Right Now</h2>
                  <p className="max-w-md text-sm text-muted-foreground">
                    {company?.name} does not have any published vacancies at the moment. Please
                    check back soon for upcoming opportunities.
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
                              Role: {vacancy.position_name} &middot; Posted{' '}
                              {formatRecruitmentDate(vacancy.created_at)}
                            </CardDescription>
                          </div>
                          <Badge variant={hasQuota ? 'success' : 'secondary'}>
                            {hasQuota
                              ? `${vacancy.remaining_quota} slot${vacancy.remaining_quota === 1 ? '' : 's'} left`
                              : 'Quota filled'}
                          </Badge>
                        </div>
                      </CardHeader>

                      <CardContent className="space-y-4">
                        <p className="line-clamp-4 whitespace-pre-line text-sm text-muted-foreground">
                          {vacancy.job_description ||
                            `We are looking for a dedicated ${vacancy.position_name} to join our ${vacancy.department_name} team.`}
                        </p>

                        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5" aria-hidden="true" />
                            Quota: {vacancy.headcount}
                          </span>
                          <span>
                            {vacancy.applicant_count} applicant
                            {vacancy.applicant_count === 1 ? '' : 's'}
                          </span>
                        </div>
                      </CardContent>

                      <CardFooter className="border-t border-border pt-4">
                        <Button
                          className="w-full"
                          disabled={!hasQuota}
                          onClick={() => handleOpenApply(vacancy)}
                        >
                          {hasQuota ? 'Apply for This Role' : 'Position Filled'}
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
