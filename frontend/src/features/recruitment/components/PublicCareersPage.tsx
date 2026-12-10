import axios from 'axios'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  FileText,
  Info,
  Loader2,
  Send,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import type { ParseKeys, TFunction } from 'i18next'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { z } from 'zod'

import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { useAIStatusQuery } from '@/features/ai/hooks/useAIStatus'
import {
  CareersProfileSection,
  CvSuggestionNotice,
  FieldLabelWithVerify,
  MAX_PROFILE_SKILLS,
  type ApplyFormValues,
  type PendingCvSuggestions,
  type ProfileFieldKey,
} from '@/features/recruitment/components/CareersProfileSection'
import {
  formatRecruitmentDate,
  getApplicantStageLabel,
  toSafeHttpUrl,
} from '@/features/recruitment/components/recruitmentUtils'
import {
  getRecruitmentErrorMessage,
  useApplyPublicJobMutation,
  useParsePublicCVMutation,
  usePublicCareersQuery,
} from '@/features/recruitment/hooks/useRecruitment'
import {
  MAX_RESUME_BYTES,
  type Applicant,
  type CVEducationItem,
  type CVExperienceItem,
  type CVProfile,
  type PublicVacancy,
} from '@/features/recruitment/types/recruitment.types'
import i18n, { getActiveLanguage } from '@/i18n'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { ApiRequestError, getApiErrorCode, isApiErrorDetail } from '@/lib/api'
import { getAccessibleContrastColor, normalizeHexColor } from '@/lib/brandColor'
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

const optionalHttpUrlSchema = z
  .string()
  .trim()
  .max(500, careersMessage('validation.urlMax', { max: 500 }))
  .refine((value) => !value || toSafeHttpUrl(value) !== null, careersMessage('validation.urlInvalid'))

const educationItemSchema = z
  .object({
    institution: z.string().nullable(),
    degree: z.string().nullable(),
    field: z.string().nullable(),
    start_year: z.string().nullable(),
    end_year: z.string().nullable(),
  })
  .refine(
    (item) => {
      const start = /^\d{4}$/.test(item.start_year ?? '') ? Number(item.start_year) : null
      const end = /^\d{4}$/.test(item.end_year ?? '') ? Number(item.end_year) : null
      // soft check: only compares when both years are well-formed
      return start === null || end === null || end >= start
    },
    { ...careersMessage('validation.educationYearOrder'), path: ['end_year'] },
  )

const experienceItemSchema = z.object({
  company: z.string().nullable(),
  title: z.string().nullable(),
  start: z.string().nullable(),
  end: z.string().nullable(),
  description: z.string().nullable(),
})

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
  headline: z
    .string()
    .trim()
    .max(150, careersMessage('validation.headlineMax', { max: 150 })),
  location: z
    .string()
    .trim()
    .max(150, careersMessage('validation.locationMax', { max: 150 })),
  linkedin_url: optionalHttpUrlSchema,
  github_url: optionalHttpUrlSchema,
  portfolio_url: optionalHttpUrlSchema,
  years_experience: z
    .string()
    .trim()
    .refine((value) => {
      if (!value) return true
      const parsed = Number(value)
      return Number.isFinite(parsed) && parsed >= 0 && parsed <= 70
    }, careersMessage('validation.yearsExperienceInvalid')),
  summary: z
    .string()
    .trim()
    .max(1000, careersMessage('validation.summaryMax', { max: 1000 })),
  skills: z
    .array(z.string().trim().min(1).max(80, careersMessage('validation.skillMaxLen', { max: 80 })))
    .max(MAX_PROFILE_SKILLS, careersMessage('validation.skillsMax', { max: MAX_PROFILE_SKILLS })),
  education: z
    .array(educationItemSchema)
    .max(5, careersMessage('validation.educationMax', { max: 5 })),
  experience: z
    .array(experienceItemSchema)
    .max(8, careersMessage('validation.experienceMax', { max: 8 })),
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

const EMPTY_APPLY_FORM_VALUES: Omit<ApplyFormValues, 'resume'> = {
  full_name: '',
  email: '',
  phone: '',
  notes: '',
  headline: '',
  location: '',
  linkedin_url: '',
  github_url: '',
  portfolio_url: '',
  years_experience: '',
  summary: '',
  skills: [],
  education: [],
  experience: [],
}

type AutofillStatus =
  | { kind: 'idle' }
  | { kind: 'success'; message: string }
  | { kind: 'empty'; message: string }
  | { kind: 'error'; message: string }

function getCvAutofillErrorMessage(err: unknown, t: TFunction<'careers'>): string {
  const code = getApiErrorCode(err)
  const status = err instanceof ApiRequestError ? err.status : null
  if (code === 'AI_BUDGET_EXCEEDED' || code === 'AI_UNAVAILABLE' || code === 'AI_DISABLED') {
    return t('autofill.errors.unavailable')
  }
  if (code === 'AI_RATE_LIMITED' || status === 429) {
    const retrySeconds = err instanceof ApiRequestError ? err.retryAfterSeconds : null
    const minutes = retrySeconds ? Math.max(1, Math.ceil(retrySeconds / 60)) : 5
    return t('autofill.errors.rateLimited', { count: minutes })
  }
  if (code === 'AI_INPUT_TOO_LARGE' || status === 413) {
    return t('autofill.errors.tooLarge')
  }
  if (code === 'INVALID_FILE_UPLOAD' || status === 415) {
    return t('autofill.errors.unsupported')
  }
  if (code === 'AI_BAD_OUTPUT') {
    return t('autofill.errors.badOutput')
  }
  return t('autofill.errors.unavailable')
}

function cleanEducationEntries(items: CVEducationItem[]): CVEducationItem[] {
  return items
    .map((item) => ({
      institution: item.institution?.trim() || null,
      degree: item.degree?.trim() || null,
      field: item.field?.trim() || null,
      start_year: item.start_year?.trim() || null,
      end_year: item.end_year?.trim() || null,
    }))
    .filter(
      (item) =>
        item.institution !== null ||
        item.degree !== null ||
        item.field !== null ||
        item.start_year !== null ||
        item.end_year !== null,
    )
}

function cleanExperienceEntries(items: CVExperienceItem[]): CVExperienceItem[] {
  return items
    .map((item) => ({
      company: item.company?.trim() || null,
      title: item.title?.trim() || null,
      start: item.start?.trim() || null,
      end: item.end?.trim() || null,
      description: item.description?.trim() || null,
    }))
    .filter((item) => item.company !== null || item.title !== null)
}

interface ApplyJobDialogProps {
  companyCode: string
  companyName: string
  vacancy: PublicVacancy | null
  open: boolean
  onOpenChange: (open: boolean) => void
  isCvAutofillEnabled: boolean
}

function ApplyJobDialog({
  companyCode,
  companyName,
  vacancy,
  open,
  onOpenChange,
  isCvAutofillEnabled,
}: ApplyJobDialogProps) {
  const { t } = useTranslation('careers')
  const { t: tCommon } = useTranslation('common')
  const { t: tRecruitment } = useTranslation('recruitment')
  const applyMutation = useApplyPublicJobMutation(companyCode)
  const parseMutation = useParsePublicCVMutation(companyCode)
  const resumeInputRef = useRef<HTMLInputElement>(null)
  const parseAbortRef = useRef<AbortController | null>(null)
  const [submittedApplicant, setSubmittedApplicant] = useState<Applicant | null>(null)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const [isMoreOpen, setIsMoreOpen] = useState(false)
  const [isJobSummaryOpen, setIsJobSummaryOpen] = useState(false)
  const [isDiscardOpen, setIsDiscardOpen] = useState(false)
  const [copiedRef, setCopiedRef] = useState(false)
  const [prefilledFields, setPrefilledFields] = useState<Set<ProfileFieldKey>>(() => new Set())
  const [pendingSuggestions, setPendingSuggestions] = useState<PendingCvSuggestions>({})
  const [usedCvAutofill, setUsedCvAutofill] = useState(false)
  const [autofillStatus, setAutofillStatus] = useState<AutofillStatus>({ kind: 'idle' })

  const form = useForm<ApplyFormValues>({
    resolver: zodResolver(applyFormSchema),
    defaultValues: {
      ...EMPTY_APPLY_FORM_VALUES,
      resume: null,
    },
  })
  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  const selectedFile = useWatch({ control: form.control, name: 'resume' }) as File | null
  const watchedValues = useWatch({ control: form.control })

  const abortInFlightParse = () => {
    if (parseAbortRef.current) {
      parseAbortRef.current.abort()
      parseAbortRef.current = null
    }
    parseMutation.reset()
  }

  const resetAutofillState = () => {
    abortInFlightParse()
    setIsMoreOpen(false)
    setIsJobSummaryOpen(false)
    setPrefilledFields(new Set())
    setPendingSuggestions({})
    setUsedCvAutofill(false)
    setAutofillStatus({ kind: 'idle' })
  }

  const jobSummaryText =
    vacancy?.job_description ||
    (vacancy
      ? t('card.defaultDescription', {
          position: vacancy.position_name,
          department: vacancy.department_name,
        })
      : '')

  const markFieldEdited = (field: ProfileFieldKey) => {
    setPrefilledFields((prev) => {
      if (!prev.has(field)) return prev
      const next = new Set(prev)
      next.delete(field)
      return next
    })
  }

  const handleAcceptSuggestion = (field: ProfileFieldKey) => {
    const value = pendingSuggestions[field]
    if (value === undefined) return
    form.setValue(field, value as ApplyFormValues[typeof field], {
      shouldValidate: form.formState.isSubmitted,
    })
    setPrefilledFields((prev) => {
      const next = new Set(prev)
      next.add(field)
      return next
    })
    setPendingSuggestions((prev) => {
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const handleDismissSuggestion = (field: ProfileFieldKey) => {
    setPendingSuggestions((prev) => {
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const applyExtractedProfile = (profile: CVProfile) => {
    const nextPrefilled = new Set(prefilledFields)
    const nextSuggestions: PendingCvSuggestions = { ...pendingSuggestions }
    let appliedAny = false
    let openedMoreSection = false

    const applyString = (
      field: Exclude<ProfileFieldKey, 'skills' | 'education' | 'experience'>,
      extracted: string | null | undefined,
      isMoreField: boolean,
    ) => {
      const clean = extracted?.trim() ?? ''
      if (!clean) return
      const current = String(form.getValues(field) ?? '').trim()
      if (!current) {
        form.setValue(field, clean, { shouldValidate: form.formState.isSubmitted })
        nextPrefilled.add(field)
        delete nextSuggestions[field]
        appliedAny = true
        if (isMoreField) openedMoreSection = true
      } else if (current !== clean) {
        nextSuggestions[field] = clean
        appliedAny = true
        if (isMoreField) openedMoreSection = true
      }
    }

    applyString('full_name', profile.full_name, false)
    applyString('email', profile.email, false)
    applyString('phone', profile.phone, false)
    applyString('headline', profile.headline, true)
    applyString('location', profile.location, true)
    applyString('linkedin_url', profile.linkedin_url, true)
    applyString('github_url', profile.github_url, true)
    applyString('portfolio_url', profile.portfolio_url, true)
    applyString(
      'years_experience',
      profile.years_experience !== null && profile.years_experience !== undefined
        ? String(profile.years_experience)
        : null,
      true,
    )
    applyString('summary', profile.summary, true)

    if (profile.skills.length > 0) {
      const currentSkills = form.getValues('skills')
      if (currentSkills.length === 0) {
        form.setValue('skills', profile.skills, { shouldValidate: form.formState.isSubmitted })
        nextPrefilled.add('skills')
        delete nextSuggestions.skills
        appliedAny = true
        openedMoreSection = true
      } else if (JSON.stringify(currentSkills) !== JSON.stringify(profile.skills)) {
        nextSuggestions.skills = profile.skills
        appliedAny = true
        openedMoreSection = true
      }
    }

    if (profile.education.length > 0) {
      const currentEdu = form.getValues('education')
      if (currentEdu.length === 0) {
        form.setValue('education', profile.education, { shouldValidate: form.formState.isSubmitted })
        nextPrefilled.add('education')
        delete nextSuggestions.education
        appliedAny = true
        openedMoreSection = true
      } else if (JSON.stringify(currentEdu) !== JSON.stringify(profile.education)) {
        nextSuggestions.education = profile.education
        appliedAny = true
        openedMoreSection = true
      }
    }

    if (profile.experience.length > 0) {
      const currentExp = form.getValues('experience')
      if (currentExp.length === 0) {
        form.setValue('experience', profile.experience, {
          shouldValidate: form.formState.isSubmitted,
        })
        nextPrefilled.add('experience')
        delete nextSuggestions.experience
        appliedAny = true
        openedMoreSection = true
      } else if (JSON.stringify(currentExp) !== JSON.stringify(profile.experience)) {
        nextSuggestions.experience = profile.experience
        appliedAny = true
        openedMoreSection = true
      }
    }

    setPrefilledFields(nextPrefilled)
    setPendingSuggestions(nextSuggestions)
    if (openedMoreSection) {
      setIsMoreOpen(true)
    }
    if (appliedAny) {
      setUsedCvAutofill(true)
      setAutofillStatus({ kind: 'success', message: t('autofill.success') })
      return
    }
    if (!profile.text_extracted) {
      setAutofillStatus({ kind: 'empty', message: t('autofill.noTextExtracted') })
      return
    }
    setAutofillStatus({ kind: 'success', message: t('autofill.success') })
  }

  const handleAutofillClick = async () => {
    if (!(selectedFile instanceof File) || parseMutation.isPending) {
      return
    }
    abortInFlightParse()
    const controller = new AbortController()
    parseAbortRef.current = controller
    setAutofillStatus({ kind: 'idle' })

    try {
      const profile = await parseMutation.mutateAsync({
        file: selectedFile,
        lang: getActiveLanguage(),
        signal: controller.signal,
      })
      if (controller.signal.aborted) {
        return
      }
      applyExtractedProfile(profile)
    } catch (err) {
      if (controller.signal.aborted || axios.isCancel(err)) {
        return
      }
      setAutofillStatus({
        kind: 'error',
        message: getCvAutofillErrorMessage(err, t),
      })
    } finally {
      if (parseAbortRef.current === controller) {
        parseAbortRef.current = null
      }
    }
  }

  // resume, skills and list rows are set via setValue without shouldDirty, so inspect values too
  const hasFilledValues = Object.values(watchedValues).some((value) => {
    if (typeof value === 'string') return value.trim() !== ''
    if (Array.isArray(value)) return value.length > 0
    return value instanceof File
  })
  const hasDraft = submittedApplicant === null && (form.formState.isDirty || hasFilledValues)

  const discardAndClose = () => {
    setIsDiscardOpen(false)
    setIsPreviewOpen(false)
    setCopiedRef(false)
    setSubmittedApplicant(null)
    applyMutation.reset()
    resetAutofillState()
    form.reset({
      ...EMPTY_APPLY_FORM_VALUES,
      resume: null,
    })
    if (resumeInputRef.current) {
      resumeInputRef.current.value = ''
    }
    onOpenChange(false)
  }

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      onOpenChange(true)
      return
    }
    // closing a dirty form needs explicit confirmation so nothing is lost silently
    if (hasDraft) {
      setIsDiscardOpen(true)
      return
    }
    discardAndClose()
  }

  const clearResume = () => {
    setIsPreviewOpen(false)
    abortInFlightParse()
    setAutofillStatus({ kind: 'idle' })
    form.setValue('resume', null, {
      shouldValidate: form.formState.isSubmitted,
    })
    if (!form.formState.isSubmitted) {
      form.clearErrors('resume')
    }
    if (resumeInputRef.current) {
      resumeInputRef.current.value = ''
    }
  }

  const MORE_SECTION_FIELDS = new Set<string>([
    'headline',
    'location',
    'linkedin_url',
    'github_url',
    'portfolio_url',
    'years_experience',
    'summary',
    'skills',
    'education',
    'experience',
  ])

  const handleSubmit = form.handleSubmit(
    async (values) => {
      if (!vacancy || !values.resume) {
        return
      }
      const yearsTrimmed = values.years_experience.trim()
      const yearsNumber = yearsTrimmed ? Number(yearsTrimmed) : null
      const cleanedEducation = cleanEducationEntries(values.education)
      const cleanedExperience = cleanExperienceEntries(values.experience)

      try {
        const created = await applyMutation.mutateAsync({
          manpower_request_id: vacancy.id,
          full_name: values.full_name,
          email: values.email,
          phone: values.phone,
          notes: values.notes || null,
          headline: values.headline || null,
          location: values.location || null,
          linkedin_url: values.linkedin_url || null,
          github_url: values.github_url || null,
          portfolio_url: values.portfolio_url || null,
          years_experience: yearsNumber,
          skills: values.skills,
          summary: values.summary || null,
          education: cleanedEducation,
          experience: cleanedExperience,
          profile_source: usedCvAutofill ? 'CV_AI' : 'MANUAL',
          resume: values.resume,
        })
        setSubmittedApplicant(created)
      } catch (err) {
        if (err instanceof ApiRequestError && isApiErrorDetail(err.error) && err.error.fields) {
          const knownFields = new Set<keyof ApplyFormValues>([
            'full_name',
            'email',
            'phone',
            'notes',
            'headline',
            'location',
            'linkedin_url',
            'github_url',
            'portfolio_url',
            'years_experience',
            'summary',
            'skills',
            'education',
            'experience',
            'resume',
          ])
          let hasMoreFieldError = false
          for (const [field, message] of Object.entries(err.error.fields)) {
            if (knownFields.has(field as keyof ApplyFormValues)) {
              form.setError(field as keyof ApplyFormValues, { type: 'server', message })
              if (MORE_SECTION_FIELDS.has(field)) {
                hasMoreFieldError = true
              }
            }
          }
          if (hasMoreFieldError) {
            setIsMoreOpen(true)
          }
        }
        form.setError('root', {
          message: getRecruitmentErrorMessage(err, t('error.submit')),
        })
      }
    },
    (errors) => {
      if (Object.keys(errors).some((field) => MORE_SECTION_FIELDS.has(field))) {
        setIsMoreOpen(true)
      }
    },
  )

  const registerBasicField = (field: 'full_name' | 'email' | 'phone') => {
    const reg = form.register(field)
    return {
      ...reg,
      onChange: async (e: React.ChangeEvent<HTMLInputElement>) => {
        await reg.onChange(e)
        markFieldEdited(field)
      },
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        className="max-w-2xl max-h-[90dvh] open:flex open:flex-col overflow-hidden"
        closeOnOutsideClick={!hasDraft}
        onCancel={(e) => {
          // esc fires a native cancel; block it so the confirmation decides
          if (hasDraft) {
            e.preventDefault()
            setIsDiscardOpen(true)
          }
        }}
      >
        {submittedApplicant ? (
          <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto py-4 text-center">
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
                <div className="flex items-center gap-1.5">
                  <code className="rounded bg-background px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                    {submittedApplicant.id.slice(0, 8).toUpperCase()}
                  </code>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="h-6 w-6"
                    aria-label={copiedRef ? t('success.copied') : t('success.copyReference')}
                    onClick={() => {
                      const refId = submittedApplicant.id.slice(0, 8).toUpperCase()
                      void navigator.clipboard?.writeText(refId).then(() => {
                        setCopiedRef(true)
                        window.setTimeout(() => setCopiedRef(false), 2000)
                      })
                    }}
                  >
                    {copiedRef ? (
                      <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </Button>
                </div>
              </div>
            </div>

            <p className="max-w-md text-xs text-muted-foreground">
              {t('success.nextSteps', { email: submittedApplicant.email })}
            </p>

            <DialogFooter className="w-full sm:justify-center">
              <Button type="button" onClick={() => handleDialogOpenChange(false)}>
                {t('success.back')}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <DialogHeader className="shrink-0">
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
              className="flex min-h-0 flex-1 flex-col gap-4"
              noValidate
            >
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1 -mx-1 py-0.5">
                {form.formState.errors.root?.message ? (
                  <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
                ) : null}

                {jobSummaryText ? (
                  <div className="border-b border-border pb-3">
                    <button
                      type="button"
                      onClick={() => setIsJobSummaryOpen((prev) => !prev)}
                      aria-expanded={isJobSummaryOpen}
                      className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-sm text-left text-xs font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span>{t('apply.roleSummary')}</span>
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 shrink-0 text-muted-foreground transition-transform',
                          isJobSummaryOpen && 'rotate-180',
                        )}
                        aria-hidden="true"
                      />
                    </button>
                    {isJobSummaryOpen ? (
                      <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
                        {jobSummaryText}
                      </p>
                    ) : null}
                  </div>
                ) : null}

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="apply-resume">{t('apply.resume')}</Label>
                {isCvAutofillEnabled ? (
                  <div className="flex items-start gap-2 py-0.5 text-xs text-muted-foreground">
                    <Sparkles
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <p>{t('autofill.hint')}</p>
                  </div>
                ) : null}
                {selectedFile instanceof File ? (
                  <div
                    className={cn(
                      'flex items-center justify-between gap-2 rounded-lg border border-input bg-muted/30 px-3 py-2.5 text-sm',
                      form.formState.errors.resume && 'border-destructive bg-destructive/5',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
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
                  aria-invalid={Boolean(form.formState.errors.resume)}
                  aria-describedby={form.formState.errors.resume ? 'apply-resume-error' : undefined}
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null
                    abortInFlightParse()
                    setAutofillStatus({ kind: 'idle' })
                    form.setValue('resume', file as File, { shouldValidate: true })
                  }}
                />
                {form.formState.errors.resume?.message ? (
                  <p id="apply-resume-error" role="alert" className="text-xs text-destructive-text">
                    {form.formState.errors.resume.message}
                  </p>
                ) : null}

                {isCvAutofillEnabled && selectedFile instanceof File ? (
                  <div className="mt-1 flex flex-col gap-2 rounded-lg bg-muted/30 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleAutofillClick()}
                          disabled={parseMutation.isPending || applyMutation.isPending}
                        >
                          {parseMutation.isPending ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                              {t('autofill.loading')}
                            </>
                          ) : (
                            <>
                              <Sparkles className="h-4 w-4" aria-hidden="true" />
                              {t('autofill.button')}
                            </>
                          )}
                        </Button>
                        {parseMutation.isPending ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={abortInFlightParse}
                          >
                            {t('autofill.cancel')}
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    <p className="text-[11px] leading-relaxed text-muted-foreground">
                      {t('autofill.consent')}
                    </p>
                    {autofillStatus.kind === 'error' ? (
                      <InlineAlert>{autofillStatus.message}</InlineAlert>
                    ) : autofillStatus.kind === 'success' ? (
                      <div className="flex items-start gap-2 border-t border-border pt-2 text-xs text-foreground">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success"
                          aria-hidden="true"
                        />
                        <span>{autofillStatus.message}</span>
                      </div>
                    ) : autofillStatus.kind === 'empty' ? (
                      <div className="flex items-start gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
                        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{autofillStatus.message}</span>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col gap-1.5">
                <FieldLabelWithVerify
                  htmlFor="apply-full-name"
                  label={t('apply.fullName')}
                  isPrefilled={prefilledFields.has('full_name')}
                />
                <Input
                  id="apply-full-name"
                  autoComplete="name"
                  disabled={applyMutation.isPending}
                  placeholder={t('apply.fullNamePlaceholder')}
                  aria-invalid={Boolean(form.formState.errors.full_name)}
                  aria-describedby={
                    form.formState.errors.full_name ? 'apply-full-name-error' : undefined
                  }
                  {...registerBasicField('full_name')}
                />
                {pendingSuggestions.full_name ? (
                  <CvSuggestionNotice
                    displayValue={pendingSuggestions.full_name}
                    onAccept={() => handleAcceptSuggestion('full_name')}
                    onDismiss={() => handleDismissSuggestion('full_name')}
                  />
                ) : null}
                {form.formState.errors.full_name?.message ? (
                  <p
                    id="apply-full-name-error"
                    role="alert"
                    className="text-xs text-destructive-text"
                  >
                    {form.formState.errors.full_name.message}
                  </p>
                ) : null}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <FieldLabelWithVerify
                    htmlFor="apply-email"
                    label={t('apply.email')}
                    isPrefilled={prefilledFields.has('email')}
                  />
                  <Input
                    id="apply-email"
                    type="email"
                    autoComplete="email"
                    disabled={applyMutation.isPending}
                    placeholder={t('apply.emailPlaceholder')}
                    aria-invalid={Boolean(form.formState.errors.email)}
                    aria-describedby={form.formState.errors.email ? 'apply-email-error' : undefined}
                    {...registerBasicField('email')}
                  />
                  {pendingSuggestions.email ? (
                    <CvSuggestionNotice
                      displayValue={pendingSuggestions.email}
                      onAccept={() => handleAcceptSuggestion('email')}
                      onDismiss={() => handleDismissSuggestion('email')}
                    />
                  ) : null}
                  {form.formState.errors.email?.message ? (
                    <p id="apply-email-error" role="alert" className="text-xs text-destructive-text">
                      {form.formState.errors.email.message}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-1.5">
                  <FieldLabelWithVerify
                    htmlFor="apply-phone"
                    label={t('apply.phone')}
                    isPrefilled={prefilledFields.has('phone')}
                  />
                  <Input
                    id="apply-phone"
                    type="tel"
                    autoComplete="tel"
                    disabled={applyMutation.isPending}
                    placeholder={t('apply.phonePlaceholder')}
                    aria-invalid={Boolean(form.formState.errors.phone)}
                    aria-describedby={form.formState.errors.phone ? 'apply-phone-error' : undefined}
                    {...registerBasicField('phone')}
                  />
                  {pendingSuggestions.phone ? (
                    <CvSuggestionNotice
                      displayValue={pendingSuggestions.phone}
                      onAccept={() => handleAcceptSuggestion('phone')}
                      onDismiss={() => handleDismissSuggestion('phone')}
                    />
                  ) : null}
                  {form.formState.errors.phone?.message ? (
                    <p id="apply-phone-error" role="alert" className="text-xs text-destructive-text">
                      {form.formState.errors.phone.message}
                    </p>
                  ) : null}
                </div>
              </div>

              <CareersProfileSection
                form={form}
                isOpen={isMoreOpen}
                onToggleOpen={() => setIsMoreOpen((prev) => !prev)}
                prefilledFields={prefilledFields}
                pendingSuggestions={pendingSuggestions}
                onFieldEdited={markFieldEdited}
                onAcceptSuggestion={handleAcceptSuggestion}
                onDismissSuggestion={handleDismissSuggestion}
                disabled={applyMutation.isPending}
              />

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="apply-notes">{t('apply.notes')}</Label>
                <textarea
                  id="apply-notes"
                  rows={3}
                  disabled={applyMutation.isPending}
                  placeholder={t('apply.notesPlaceholder')}
                  aria-invalid={Boolean(form.formState.errors.notes)}
                  aria-describedby={form.formState.errors.notes ? 'apply-notes-error' : undefined}
                  className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
                  {...form.register('notes')}
                />
                {form.formState.errors.notes?.message ? (
                  <p id="apply-notes-error" role="alert" className="text-xs text-destructive-text">
                    {form.formState.errors.notes.message}
                  </p>
                ) : null}
              </div>

              </div>

              <DialogFooter className="shrink-0 border-t border-border pt-4">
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
    <Dialog open={isDiscardOpen} onOpenChange={setIsDiscardOpen}>
      <DialogContent className="max-w-md" showCloseButton={false} closeOnOutsideClick={false}>
        <DialogHeader>
          <DialogTitle>{t('apply.discard.title')}</DialogTitle>
          <DialogDescription>{t('apply.discard.description')}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          {/* keep-editing stays first so it takes initial focus, not the destructive action */}
          <Button type="button" variant="outline" onClick={() => setIsDiscardOpen(false)}>
            {t('apply.discard.keep')}
          </Button>
          <Button type="button" variant="destructive" onClick={discardAndClose}>
            {t('apply.discard.confirm')}
          </Button>
        </DialogFooter>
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

function getCompanyInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const initials = words.length > 1 ? `${words[0][0]}${words[1][0]}` : (words[0] ?? '').slice(0, 2)
  return initials.toUpperCase()
}

export function PublicCareersPage() {
  const { t } = useTranslation(['careers', 'shell'])
  const { companyCode = '' } = useParams<{ companyCode: string }>()
  const navigate = useNavigate()
  const careersQuery = usePublicCareersQuery(companyCode)
  const aiStatusQuery = useAIStatusQuery()
  const [selectedVacancy, setSelectedVacancy] = useState<PublicVacancy | null>(null)
  const [isApplyOpen, setIsApplyOpen] = useState(false)
  const [codeInput, setCodeInput] = useState('')
  const [expandedVacancyIds, setExpandedVacancyIds] = useState<Set<string>>(() => new Set())

  const toggleExpandVacancy = (id: string) => {
    setExpandedVacancyIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const isCvAutofillEnabled = Boolean(aiStatusQuery.data?.features.cv_autofill)

  const company = careersQuery.data?.company
  const brandAccent = normalizeHexColor(company?.brand_color)
  const brandForeground = brandAccent ? getAccessibleContrastColor(brandAccent) : null
  const vacancies = careersQuery.data?.vacancies ?? []
  const isNotFound =
    careersQuery.error instanceof ApiRequestError && careersQuery.error.status === 404

  const handleOpenApply = (vacancy: PublicVacancy) => {
    setSelectedVacancy(vacancy)
    setIsApplyOpen(true)
  }

  // only roles with quota left count as open; filled ones sink to the end (stable sort)
  const sortedVacancies = [...vacancies].sort(
    (a, b) => Number(b.remaining_quota > 0) - Number(a.remaining_quota > 0),
  )
  const openCount = vacancies.filter((vacancy) => vacancy.remaining_quota > 0).length

  const companyName = company?.name
  useEffect(() => {
    // RouteDocumentTitle skips /careers/*; set title here and leave it for the next route to replace
    if (companyName) {
      document.title = t('shell:titleFormat', {
        title: t('careers:meta.title', { company: companyName }),
      })
      return
    }
    if (careersQuery.isError || (careersQuery.isSuccess && !company)) {
      document.title = t('shell:titleFormat', { title: t('careers:notFound.title') })
    }
  }, [companyName, company, careersQuery.isError, careersQuery.isSuccess, t])

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header
        className="sticky top-0 z-30 border-b border-border bg-card"
        style={brandAccent ? { borderTopWidth: '3px', borderTopColor: brandAccent } : undefined}
      >
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {company?.logo_url ? (
              <img
                src={company.logo_url}
                alt=""
                className="h-9 w-9 shrink-0 rounded-md border border-border object-cover"
              />
            ) : company ? (
              <div
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-sm font-semibold text-foreground"
                style={
                  brandAccent && brandForeground
                    ? {
                        backgroundColor: brandAccent,
                        borderColor: brandAccent,
                        color: brandForeground,
                      }
                    : undefined
                }
              >
                {getCompanyInitials(company.name)}
              </div>
            ) : null}
            <div className="min-w-0">
              <span className="line-clamp-2 break-words text-sm font-semibold leading-tight text-foreground">
                {company?.name ?? t('header.fallbackName')}
              </span>
              <span className="hidden text-xs text-muted-foreground sm:block">
                {t('header.subtitle')}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <LanguageSwitcher />
            <ThemeToggle compactMobile />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        {careersQuery.isLoading ? (
          <div className="space-y-6">
            <Skeleton className="h-36 w-full rounded-lg" />
            <div className="grid gap-4 md:grid-cols-2">
              <Skeleton className="h-52 rounded-lg" />
              <Skeleton className="h-52 rounded-lg" />
            </div>
          </div>
        ) : isNotFound ? (
          <Card className="mx-auto max-w-lg text-center">
            <CardHeader>
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <BriefcaseBusiness className="h-6 w-6" aria-hidden="true" />
              </div>
              <CardTitle as="h2">{t('notFound.title')}</CardTitle>
              <CardDescription>
                <Trans
                  t={t}
                  i18nKey="notFound.description"
                  values={{ code: companyCode }}
                  components={{
                    code: (
                      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground" />
                    ),
                  }}
                />
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const next = codeInput.trim()
                  if (next) {
                    navigate(`/careers/${encodeURIComponent(next)}`)
                  }
                }}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <Input
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value)}
                  placeholder={t('notFound.codePlaceholder')}
                  aria-label={t('notFound.codeLabel')}
                  className="flex-1"
                />
                <Button type="submit" disabled={!codeInput.trim()}>
                  {t('notFound.tryCode')}
                </Button>
              </form>
            </CardContent>
            <CardFooter className="justify-center">
              <Button type="button" variant="outline" size="sm" onClick={() => navigate(-1)}>
                {t('notFound.goBack')}
              </Button>
            </CardFooter>
          </Card>
        ) : careersQuery.isError ? (
          <Card className="mx-auto max-w-lg">
            <CardHeader>
              <CardTitle as="h2" className="flex items-center gap-2 text-destructive-text">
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
            <section
              className="rounded-lg border border-border bg-card p-6 sm:p-8"
              style={brandAccent ? { borderTopWidth: '3px', borderTopColor: brandAccent } : undefined}
            >
              <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
                <div className="space-y-2">
                  <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    {t('hero.title', { company: company?.name ?? '' })}
                  </h1>
                  <p className="max-w-2xl text-sm text-muted-foreground">
                    {t('hero.description')}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3 border-t border-border pt-4 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
                  <BriefcaseBusiness
                    className="h-5 w-5 text-muted-foreground"
                    style={brandAccent ? { color: brandAccent } : undefined}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xl font-bold leading-none tabular-nums text-foreground">
                      {openCount}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {t('hero.openPositions', { count: openCount })}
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
                {sortedVacancies.map((vacancy) => {
                  const hasQuota = vacancy.remaining_quota > 0
                  const postedDate = formatRecruitmentDate(vacancy.created_at)
                  return (
                    <Card
                      key={vacancy.id}
                      className={cn(
                        'flex flex-col justify-between',
                        !hasQuota && 'bg-muted/30',
                      )}
                    >
                      <CardHeader>
                        <div className="space-y-1">
                          <Badge
                            variant="outline"
                            className={cn(!hasQuota && 'text-muted-foreground')}
                          >
                            {vacancy.department_name}
                          </Badge>
                          <CardTitle
                            as="h2"
                            className={cn('pt-1 text-lg', !hasQuota && 'text-muted-foreground')}
                          >
                            {vacancy.job_title}
                          </CardTitle>
                          <CardDescription className="text-xs">
                            {hasQuota
                              ? t('card.hiringAndPosted', {
                                  count: vacancy.remaining_quota,
                                  date: postedDate,
                                })
                              : t('card.posted', { date: postedDate })}
                          </CardDescription>
                        </div>
                      </CardHeader>

                      <CardContent>
                        {(() => {
                          const descriptionText =
                            vacancy.job_description ||
                            t('card.defaultDescription', {
                              position: vacancy.position_name,
                              department: vacancy.department_name,
                            })
                          const isLongDescription =
                            descriptionText.length > 180 || descriptionText.split('\n').length > 3
                          const isExpanded = expandedVacancyIds.has(vacancy.id)
                          return (
                            <>
                              <p
                                className={cn(
                                  'whitespace-pre-line text-sm text-muted-foreground',
                                  !isExpanded && 'line-clamp-4',
                                )}
                              >
                                {descriptionText}
                              </p>
                              {isLongDescription ? (
                                <button
                                  type="button"
                                  onClick={() => toggleExpandVacancy(vacancy.id)}
                                  aria-expanded={isExpanded}
                                  className="mt-2 inline-flex cursor-pointer items-center gap-1 rounded-sm text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
                                >
                                  {isExpanded ? t('card.showLess') : t('card.readMore')}
                                </button>
                              ) : null}
                            </>
                          )
                        })()}
                      </CardContent>

                      <CardFooter className="border-t border-border pt-4">
                        {hasQuota ? (
                          <Button
                            className={cn('w-full', brandAccent && 'hover:opacity-90')}
                            style={
                              brandAccent && brandForeground
                                ? {
                                    backgroundColor: brandAccent,
                                    color: brandForeground,
                                  }
                                : undefined
                            }
                            onClick={() => handleOpenApply(vacancy)}
                          >
                            {t('card.apply')}
                          </Button>
                        ) : (
                          <p className="w-full text-center text-sm text-muted-foreground">
                            {t('card.filled')}
                          </p>
                        )}
                      </CardFooter>
                    </Card>
                  )
                })}
              </section>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-start px-4 py-5 pr-20 sm:justify-end sm:pl-6 sm:pr-20 lg:pr-6">
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center px-2 text-xs text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:px-0"
          >
            {t('footer.employeeSignIn')}
          </Link>
        </div>
      </footer>

      {company ? (
        <ApplyJobDialog
          companyCode={company.code}
          companyName={company.name}
          vacancy={selectedVacancy}
          open={isApplyOpen}
          onOpenChange={setIsApplyOpen}
          isCvAutofillEnabled={isCvAutofillEnabled}
        />
      ) : null}
    </div>
  )
}
