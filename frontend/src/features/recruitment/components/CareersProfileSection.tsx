import {
  ChevronDown,
  ChevronRight,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MonthYearPicker } from '@/components/ui/month-year-picker'
import { YearPicker } from '@/components/ui/year-picker'
import type {
  CVEducationItem,
  CVExperienceItem,
} from '@/features/recruitment/types/recruitment.types'
import { cn } from '@/lib/utils'

// mirrors backend maxApplicantSkills; ai extraction still returns at most 30
export const MAX_PROFILE_SKILLS = 50
const MAX_SKILL_LENGTH = 80
// token shared with ai extraction and the backend for an ongoing job
const PRESENT_TOKEN = 'Present'

function isPresent(value: string | null | undefined): boolean {
  return (value ?? '').trim().toLowerCase() === PRESENT_TOKEN.toLowerCase()
}

function isEmptyExperience(item: CVExperienceItem): boolean {
  return !(
    (item.title ?? '').trim() ||
    (item.company ?? '').trim() ||
    (item.start ?? '').trim() ||
    (item.end ?? '').trim() ||
    (item.description ?? '').trim()
  )
}

function isEmptyEducation(item: CVEducationItem): boolean {
  return !(
    (item.institution ?? '').trim() ||
    (item.degree ?? '').trim() ||
    (item.field ?? '').trim() ||
    (item.start_year ?? '').trim() ||
    (item.end_year ?? '').trim()
  )
}

export interface ApplyFormValues {
  full_name: string
  email: string
  phone: string
  notes: string
  headline: string
  location: string
  linkedin_url: string
  github_url: string
  portfolio_url: string
  years_experience: string
  summary: string
  skills: string[]
  education: CVEducationItem[]
  experience: CVExperienceItem[]
  resume: File | null
}

export type ProfileFieldKey = Exclude<keyof ApplyFormValues, 'notes' | 'resume'>

const OPTIONAL_PROFILE_FIELDS: readonly ProfileFieldKey[] = [
  'headline',
  'location',
  'years_experience',
  'linkedin_url',
  'github_url',
  'portfolio_url',
  'skills',
  'summary',
  'experience',
  'education',
]

export interface PendingCvSuggestions {
  full_name?: string
  email?: string
  phone?: string
  headline?: string
  location?: string
  linkedin_url?: string
  github_url?: string
  portfolio_url?: string
  years_experience?: string
  summary?: string
  skills?: string[]
  education?: CVEducationItem[]
  experience?: CVExperienceItem[]
}

export function FieldLabelWithVerify({
  htmlFor,
  label,
  isPrefilled,
}: {
  htmlFor?: string
  label: string
  isPrefilled: boolean
}) {
  const { t } = useTranslation('careers')
  return (
    <div className="flex flex-wrap items-center justify-between gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {isPrefilled ? (
        <Badge variant="outline" className="gap-1 text-[10px] font-medium text-muted-foreground">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          {t('autofill.badge')}
        </Badge>
      ) : null}
    </div>
  )
}

export function CvSuggestionNotice({
  displayValue,
  onAccept,
  onDismiss,
}: {
  displayValue: string
  onAccept: () => void
  onDismiss: () => void
}) {
  const { t } = useTranslation('careers')
  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-baseline gap-1.5">
        <span className="font-medium text-muted-foreground">{t('autofill.suggestionLabel')}</span>
        <span className="break-words text-foreground">{displayValue}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" className="h-7 px-2.5 text-xs" onClick={onAccept}>
          {t('autofill.replaceWithCv')}
        </Button>
        <Button type="button" size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={onDismiss}>
          {t('autofill.keepMine')}
        </Button>
      </div>
    </div>
  )
}

interface CareersProfileSectionProps {
  form: UseFormReturn<ApplyFormValues>
  isOpen: boolean
  onToggleOpen: () => void
  prefilledFields: ReadonlySet<ProfileFieldKey>
  pendingSuggestions: PendingCvSuggestions
  onFieldEdited: (field: ProfileFieldKey) => void
  onAcceptSuggestion: (field: ProfileFieldKey) => void
  onDismissSuggestion: (field: ProfileFieldKey) => void
  disabled?: boolean
}

export function CareersProfileSection({
  form,
  isOpen,
  onToggleOpen,
  prefilledFields,
  pendingSuggestions,
  onFieldEdited,
  onAcceptSuggestion,
  onDismissSuggestion,
  disabled = false,
}: CareersProfileSectionProps) {
  const { t } = useTranslation('careers')
  const [skillInput, setSkillInput] = useState('')
  const [skillError, setSkillError] = useState<string | null>(null)
  const [editingEduIdx, setEditingEduIdx] = useState<number | null>(null)
  const [editingExpIdx, setEditingExpIdx] = useState<number | null>(null)

  const skills = useWatch({ control: form.control, name: 'skills' }) ?? []
  const education = useWatch({ control: form.control, name: 'education' }) ?? []
  const experience = useWatch({ control: form.control, name: 'experience' }) ?? []
  const prefilledOptionalCount = OPTIONAL_PROFILE_FIELDS.filter((field) =>
    prefilledFields.has(field),
  ).length

  const registerText = (
    field:
      | 'headline'
      | 'location'
      | 'linkedin_url'
      | 'github_url'
      | 'portfolio_url'
      | 'years_experience'
      | 'summary',
  ) => {
    const reg = form.register(field)
    return {
      ...reg,
      onChange: async (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        await reg.onChange(e)
        onFieldEdited(field)
      },
    }
  }

  const handleAddSkill = () => {
    const trimmed = skillInput.trim()
    if (!trimmed) {
      return
    }
    if (trimmed.length > MAX_SKILL_LENGTH) {
      setSkillError(t('validation.skillMaxLen', { max: MAX_SKILL_LENGTH }))
      return
    }
    const exists = skills.some((item) => item.toLowerCase() === trimmed.toLowerCase())
    if (exists) {
      setSkillInput('')
      setSkillError(null)
      return
    }
    if (skills.length >= MAX_PROFILE_SKILLS) {
      setSkillError(t('apply.skillsLimitReached', { max: MAX_PROFILE_SKILLS }))
      return
    }
    form.setValue('skills', [...skills, trimmed], { shouldValidate: true })
    onFieldEdited('skills')
    setSkillInput('')
    setSkillError(null)
  }

  const handleRemoveSkill = (index: number) => {
    setSkillError(null)
    form.setValue(
      'skills',
      skills.filter((_, idx) => idx !== index),
      { shouldValidate: true },
    )
    onFieldEdited('skills')
  }

  const handleRemoveEducation = (index: number) => {
    form.setValue(
      'education',
      education.filter((_, idx) => idx !== index),
      { shouldValidate: true },
    )
    if (editingEduIdx === index) {
      setEditingEduIdx(null)
    }
    onFieldEdited('education')
  }

  const handleUpdateEducation = (index: number, patch: Partial<CVEducationItem>) => {
    const next = education.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    form.setValue('education', next, { shouldValidate: true })
    onFieldEdited('education')
  }

  const handleAddEducation = () => {
    if (education.length >= 5) {
      return
    }
    const nextIdx = education.length
    form.setValue(
      'education',
      [...education, { institution: '', degree: '', field: '', start_year: '', end_year: '' }],
      { shouldValidate: false },
    )
    setEditingEduIdx(nextIdx)
    onFieldEdited('education')
  }

  // prune blank row when user clicks done without entering any value
  const handleToggleEducationEdit = (idx: number) => {
    if (editingEduIdx !== idx) {
      setEditingEduIdx(idx)
      return
    }
    const target = education[idx]
    if (target && isEmptyEducation(target)) {
      handleRemoveEducation(idx)
      return
    }
    setEditingEduIdx(null)
  }

  const handleRemoveExperience = (index: number) => {
    form.setValue(
      'experience',
      experience.filter((_, idx) => idx !== index),
      { shouldValidate: true },
    )
    if (editingExpIdx === index) {
      setEditingExpIdx(null)
    }
    onFieldEdited('experience')
  }

  const handleUpdateExperience = (index: number, patch: Partial<CVExperienceItem>) => {
    const next = experience.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    form.setValue('experience', next, { shouldValidate: true })
    onFieldEdited('experience')
  }

  const handleAddExperience = () => {
    if (experience.length >= 8) {
      return
    }
    const nextIdx = experience.length
    form.setValue(
      'experience',
      [...experience, { company: '', title: '', start: '', end: '', description: '' }],
      { shouldValidate: false },
    )
    setEditingExpIdx(nextIdx)
    onFieldEdited('experience')
  }

  // prune blank row when user clicks done without entering any value
  const handleToggleExperienceEdit = (idx: number) => {
    if (editingExpIdx !== idx) {
      setEditingExpIdx(idx)
      return
    }
    const target = experience[idx]
    if (target && isEmptyExperience(target)) {
      handleRemoveExperience(idx)
      return
    }
    setEditingExpIdx(null)
  }

  return (
    <div className="border-t border-border pt-3">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md py-1 text-left text-sm font-medium text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span>{t('apply.moreAboutYou')}</span>
            {prefilledOptionalCount > 0 ? (
              <Badge variant="outline" className="gap-1 text-[10px] font-medium text-muted-foreground">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {t('autofill.prefilledSummary', { count: prefilledOptionalCount })}
              </Badge>
            ) : null}
          </div>
          <p className="text-xs font-normal text-muted-foreground">{t('apply.moreAboutYouHint')}</p>
        </div>
        {isOpen ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
      </button>

      {isOpen ? (
        <div className="mt-3 flex flex-col gap-5 border-t border-border pt-4">
          <div className="flex flex-col gap-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('apply.sectionProfileLinks')}
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <FieldLabelWithVerify
                htmlFor="apply-headline"
                label={t('apply.headline')}
                isPrefilled={prefilledFields.has('headline')}
              />
              <Input
                id="apply-headline"
                placeholder={t('apply.headlinePlaceholder')}
                disabled={disabled}
                aria-invalid={Boolean(form.formState.errors.headline)}
                aria-describedby={form.formState.errors.headline ? 'apply-headline-error' : undefined}
                {...registerText('headline')}
              />
              {pendingSuggestions.headline ? (
                <CvSuggestionNotice
                  displayValue={pendingSuggestions.headline}
                  onAccept={() => onAcceptSuggestion('headline')}
                  onDismiss={() => onDismissSuggestion('headline')}
                />
              ) : null}
              {form.formState.errors.headline?.message ? (
                <p id="apply-headline-error" role="alert" className="text-xs text-destructive-text">
                  {form.formState.errors.headline.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <FieldLabelWithVerify
                htmlFor="apply-location"
                label={t('apply.location')}
                isPrefilled={prefilledFields.has('location')}
              />
              <Input
                id="apply-location"
                placeholder={t('apply.locationPlaceholder')}
                disabled={disabled}
                aria-invalid={Boolean(form.formState.errors.location)}
                aria-describedby={form.formState.errors.location ? 'apply-location-error' : undefined}
                {...registerText('location')}
              />
              {pendingSuggestions.location ? (
                <CvSuggestionNotice
                  displayValue={pendingSuggestions.location}
                  onAccept={() => onAcceptSuggestion('location')}
                  onDismiss={() => onDismissSuggestion('location')}
                />
              ) : null}
              {form.formState.errors.location?.message ? (
                <p id="apply-location-error" role="alert" className="text-xs text-destructive-text">
                  {form.formState.errors.location.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <FieldLabelWithVerify
                htmlFor="apply-years-experience"
                label={t('apply.yearsExperience')}
                isPrefilled={prefilledFields.has('years_experience')}
              />
              <Input
                id="apply-years-experience"
                inputMode="decimal"
                placeholder={t('apply.yearsExperiencePlaceholder')}
                disabled={disabled}
                aria-invalid={Boolean(form.formState.errors.years_experience)}
                aria-describedby={
                  form.formState.errors.years_experience ? 'apply-years-experience-error' : undefined
                }
                {...registerText('years_experience')}
              />
              {pendingSuggestions.years_experience ? (
                <CvSuggestionNotice
                  displayValue={pendingSuggestions.years_experience}
                  onAccept={() => onAcceptSuggestion('years_experience')}
                  onDismiss={() => onDismissSuggestion('years_experience')}
                />
              ) : null}
              {form.formState.errors.years_experience?.message ? (
                <p
                  id="apply-years-experience-error"
                  role="alert"
                  className="text-xs text-destructive-text"
                >
                  {form.formState.errors.years_experience.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <FieldLabelWithVerify
                htmlFor="apply-linkedin-url"
                label={t('apply.linkedinUrl')}
                isPrefilled={prefilledFields.has('linkedin_url')}
              />
              <Input
                id="apply-linkedin-url"
                type="url"
                placeholder={t('apply.linkedinPlaceholder')}
                disabled={disabled}
                aria-invalid={Boolean(form.formState.errors.linkedin_url)}
                aria-describedby={
                  form.formState.errors.linkedin_url ? 'apply-linkedin-url-error' : undefined
                }
                {...registerText('linkedin_url')}
              />
              {pendingSuggestions.linkedin_url ? (
                <CvSuggestionNotice
                  displayValue={pendingSuggestions.linkedin_url}
                  onAccept={() => onAcceptSuggestion('linkedin_url')}
                  onDismiss={() => onDismissSuggestion('linkedin_url')}
                />
              ) : null}
              {form.formState.errors.linkedin_url?.message ? (
                <p
                  id="apply-linkedin-url-error"
                  role="alert"
                  className="text-xs text-destructive-text"
                >
                  {form.formState.errors.linkedin_url.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <FieldLabelWithVerify
                htmlFor="apply-github-url"
                label={t('apply.githubUrl')}
                isPrefilled={prefilledFields.has('github_url')}
              />
              <Input
                id="apply-github-url"
                type="url"
                placeholder={t('apply.githubPlaceholder')}
                disabled={disabled}
                aria-invalid={Boolean(form.formState.errors.github_url)}
                aria-describedby={
                  form.formState.errors.github_url ? 'apply-github-url-error' : undefined
                }
                {...registerText('github_url')}
              />
              {pendingSuggestions.github_url ? (
                <CvSuggestionNotice
                  displayValue={pendingSuggestions.github_url}
                  onAccept={() => onAcceptSuggestion('github_url')}
                  onDismiss={() => onDismissSuggestion('github_url')}
                />
              ) : null}
              {form.formState.errors.github_url?.message ? (
                <p
                  id="apply-github-url-error"
                  role="alert"
                  className="text-xs text-destructive-text"
                >
                  {form.formState.errors.github_url.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <FieldLabelWithVerify
                htmlFor="apply-portfolio-url"
                label={t('apply.portfolioUrl')}
                isPrefilled={prefilledFields.has('portfolio_url')}
              />
              <Input
                id="apply-portfolio-url"
                type="url"
                placeholder={t('apply.portfolioPlaceholder')}
                disabled={disabled}
                aria-invalid={Boolean(form.formState.errors.portfolio_url)}
                aria-describedby={
                  form.formState.errors.portfolio_url ? 'apply-portfolio-url-error' : undefined
                }
                {...registerText('portfolio_url')}
              />
              {pendingSuggestions.portfolio_url ? (
                <CvSuggestionNotice
                  displayValue={pendingSuggestions.portfolio_url}
                  onAccept={() => onAcceptSuggestion('portfolio_url')}
                  onDismiss={() => onDismissSuggestion('portfolio_url')}
                />
              ) : null}
              {form.formState.errors.portfolio_url?.message ? (
                <p
                  id="apply-portfolio-url-error"
                  role="alert"
                  className="text-xs text-destructive-text"
                >
                  {form.formState.errors.portfolio_url.message}
                </p>
              ) : null}
            </div>
          </div>
          </div>

          <div className="flex flex-col gap-4 border-t border-border pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('apply.sectionSkillsSummary')}
            </h3>
            <div className="flex flex-col gap-1.5">
            <FieldLabelWithVerify
              htmlFor="apply-skills-input"
              label={t('apply.skills')}
              isPrefilled={prefilledFields.has('skills')}
            />
            <div className="flex gap-2">
              <Input
                id="apply-skills-input"
                value={skillInput}
                onChange={(e) => {
                  setSkillInput(e.target.value)
                  setSkillError(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleAddSkill()
                  }
                }}
                placeholder={t('apply.skillsPlaceholder')}
                disabled={disabled}
                aria-invalid={skillError !== null}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddSkill}
                disabled={disabled || !skillInput.trim()}
              >
                {t('apply.addSkill')}
              </Button>
            </div>
            {skills.length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {skills.map((skill, idx) => (
                  <Badge key={`${skill}-${idx}`} variant="secondary" className="gap-1 pr-1">
                    <span>{skill}</span>
                    <button
                      type="button"
                      aria-label={t('apply.removeSkill', { skill })}
                      onClick={() => handleRemoveSkill(idx)}
                      disabled={disabled}
                      className="rounded-full p-0.5 hover:bg-muted-foreground/20"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </Badge>
                ))}
              </div>
            ) : null}
            {skillError ? (
              <p role="alert" className="text-xs text-destructive-text">
                {skillError}
              </p>
            ) : null}
            <p className="text-[11px] text-muted-foreground">
              {t('apply.skillsLimit', { max: MAX_PROFILE_SKILLS })}
            </p>
            {pendingSuggestions.skills && pendingSuggestions.skills.length > 0 ? (
              <CvSuggestionNotice
                displayValue={pendingSuggestions.skills.join(', ')}
                onAccept={() => onAcceptSuggestion('skills')}
                onDismiss={() => onDismissSuggestion('skills')}
              />
            ) : null}
            {form.formState.errors.skills?.message ? (
              <p className="text-xs text-destructive-text">{form.formState.errors.skills.message}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <FieldLabelWithVerify
              htmlFor="apply-summary"
              label={t('apply.summary')}
              isPrefilled={prefilledFields.has('summary')}
            />
            <textarea
              id="apply-summary"
              rows={3}
              disabled={disabled}
              placeholder={t('apply.summaryPlaceholder')}
              aria-invalid={Boolean(form.formState.errors.summary)}
              aria-describedby={form.formState.errors.summary ? 'apply-summary-error' : undefined}
              className={cn(
                'flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background',
                form.formState.errors.summary && 'border-destructive',
              )}
              {...registerText('summary')}
            />
            {pendingSuggestions.summary ? (
              <CvSuggestionNotice
                displayValue={pendingSuggestions.summary}
                onAccept={() => onAcceptSuggestion('summary')}
                onDismiss={() => onDismissSuggestion('summary')}
              />
            ) : null}
            {form.formState.errors.summary?.message ? (
              <p id="apply-summary-error" role="alert" className="text-xs text-destructive-text">
                {form.formState.errors.summary.message}
              </p>
            ) : null}
          </div>
          </div>

          <div className="flex flex-col gap-4 border-t border-border pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t('apply.sectionHistory')}
            </h3>
            <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FieldLabelWithVerify
                label={t('apply.experience')}
                isPrefilled={prefilledFields.has('experience')}
              />
              {experience.length < 8 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={handleAddExperience}
                  disabled={disabled}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('apply.addExperience')}
                </Button>
              ) : null}
            </div>
            {experience.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('apply.experienceEmpty')}</p>
            ) : (
              <div className="divide-y divide-border">
                {experience.map((item, idx) => {
                  const isEditing = editingExpIdx === idx
                  const itemLabel = (item.title || item.company || '').trim()
                  return (
                    <div
                      key={idx}
                      className="py-2.5 first:pt-0 last:pb-0 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        {isEditing ? (
                          <div className="grid flex-1 gap-2 sm:grid-cols-2">
                            <Input
                              value={item.title ?? ''}
                              placeholder={t('apply.roleTitle')}
                              disabled={disabled}
                              onChange={(e) =>
                                handleUpdateExperience(idx, { title: e.target.value })
                              }
                            />
                            <Input
                              value={item.company ?? ''}
                              placeholder={t('apply.company')}
                              disabled={disabled}
                              onChange={(e) =>
                                handleUpdateExperience(idx, { company: e.target.value })
                              }
                            />
                            <div className="flex flex-col gap-1">
                              <span className="text-[11px] text-muted-foreground">
                                {t('apply.startDate')}
                              </span>
                              <MonthYearPicker
                                value={item.start ?? ''}
                                aria-label={t('apply.startDate')}
                                monthPlaceholder={t('apply.month')}
                                yearPlaceholder={t('apply.year')}
                                disabled={disabled}
                                onChange={(next) => handleUpdateExperience(idx, { start: next })}
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="text-[11px] text-muted-foreground">
                                {t('apply.endDate')}
                              </span>
                              <MonthYearPicker
                                value={isPresent(item.end) ? '' : (item.end ?? '')}
                                aria-label={t('apply.endDate')}
                                monthPlaceholder={t('apply.month')}
                                yearPlaceholder={t('apply.year')}
                                disabled={disabled || isPresent(item.end)}
                                onChange={(next) => handleUpdateExperience(idx, { end: next })}
                              />
                              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-foreground">
                                <input
                                  type="checkbox"
                                  checked={isPresent(item.end)}
                                  disabled={disabled}
                                  onChange={(e) =>
                                    handleUpdateExperience(idx, {
                                      end: e.target.checked ? PRESENT_TOKEN : '',
                                    })
                                  }
                                  className="h-3.5 w-3.5 rounded border-input accent-primary"
                                />
                                {t('apply.currentlyWorking')}
                              </label>
                            </div>
                            <textarea
                              rows={2}
                              value={item.description ?? ''}
                              placeholder={t('apply.expDescription')}
                              disabled={disabled}
                              onChange={(e) =>
                                handleUpdateExperience(idx, { description: e.target.value })
                              }
                              className="sm:col-span-2 flex w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-base sm:text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                          </div>
                        ) : (
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="font-medium text-foreground">
                              {item.title || item.company}
                            </p>
                            {item.title && item.company ? (
                              <p className="text-muted-foreground">{item.company}</p>
                            ) : null}
                            {item.start || item.end ? (
                              <p className="text-[11px] text-muted-foreground">
                                {[item.start, isPresent(item.end) ? t('apply.present') : item.end]
                                  .filter(Boolean)
                                  .join(' – ')}
                              </p>
                            ) : null}
                            {item.description ? (
                              <p className="whitespace-pre-line pt-1 text-muted-foreground">
                                {item.description}
                              </p>
                            ) : null}
                          </div>
                        )}
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            aria-label={
                              isEditing
                                ? t('apply.doneEditing')
                                : itemLabel
                                  ? t('apply.editNamedItem', { name: itemLabel })
                                  : t('apply.editItem')
                            }
                            onClick={() => handleToggleExperienceEdit(idx)}
                            disabled={disabled}
                          >
                            {isEditing ? (
                              t('apply.doneEditing')
                            ) : (
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs text-destructive-text hover:text-destructive-text"
                            aria-label={
                              itemLabel
                                ? t('apply.removeNamedItem', { name: itemLabel })
                                : t('apply.removeItem')
                            }
                            onClick={() => handleRemoveExperience(idx)}
                            disabled={disabled}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
            {pendingSuggestions.experience && pendingSuggestions.experience.length > 0 ? (
              <CvSuggestionNotice
                displayValue={t('autofill.suggestionCount', {
                  count: pendingSuggestions.experience.length,
                })}
                onAccept={() => onAcceptSuggestion('experience')}
                onDismiss={() => onDismissSuggestion('experience')}
              />
            ) : null}
            {form.formState.errors.experience?.message ? (
              <p className="text-xs text-destructive-text">{form.formState.errors.experience.message}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <FieldLabelWithVerify
                label={t('apply.education')}
                isPrefilled={prefilledFields.has('education')}
              />
              {education.length < 5 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={handleAddEducation}
                  disabled={disabled}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('apply.addEducation')}
                </Button>
              ) : null}
            </div>
            {education.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('apply.educationEmpty')}</p>
            ) : (
              <div className="divide-y divide-border">
                {education.map((item, idx) => {
                  const isEditing = editingEduIdx === idx
                  const itemLabel = (item.institution || item.degree || item.field || '').trim()
                  return (
                    <div
                      key={idx}
                      className="py-2.5 first:pt-0 last:pb-0 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        {isEditing ? (
                          <div className="grid flex-1 gap-2 sm:grid-cols-2">
                            <Input
                              value={item.institution ?? ''}
                              placeholder={t('apply.institution')}
                              disabled={disabled}
                              onChange={(e) =>
                                handleUpdateEducation(idx, { institution: e.target.value })
                              }
                            />
                            <Input
                              value={item.degree ?? ''}
                              placeholder={t('apply.degree')}
                              disabled={disabled}
                              onChange={(e) =>
                                handleUpdateEducation(idx, { degree: e.target.value })
                              }
                            />
                            <Input
                              value={item.field ?? ''}
                              placeholder={t('apply.fieldOfStudy')}
                              disabled={disabled}
                              onChange={(e) =>
                                handleUpdateEducation(idx, { field: e.target.value })
                              }
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <YearPicker
                                value={item.start_year ?? ''}
                                placeholder={t('apply.startYear')}
                                disabled={disabled}
                                onChange={(next) => handleUpdateEducation(idx, { start_year: next })}
                              />
                              <YearPicker
                                value={item.end_year ?? ''}
                                placeholder={t('apply.endYear')}
                                disabled={disabled}
                                invalid={Boolean(form.formState.errors.education?.[idx]?.end_year)}
                                onChange={(next) => handleUpdateEducation(idx, { end_year: next })}
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <p className="font-medium text-foreground">
                              {item.institution || item.degree || item.field}
                            </p>
                            {item.degree || item.field ? (
                              <p className="text-muted-foreground">
                                {[item.degree, item.field].filter(Boolean).join(' · ')}
                              </p>
                            ) : null}
                            {item.start_year || item.end_year ? (
                              <p className="text-[11px] text-muted-foreground">
                                {[item.start_year, item.end_year].filter(Boolean).join(' – ')}
                              </p>
                            ) : null}
                          </div>
                        )}
                        <div className="flex shrink-0 items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs"
                            aria-label={
                              isEditing
                                ? t('apply.doneEditing')
                                : itemLabel
                                  ? t('apply.editNamedItem', { name: itemLabel })
                                  : t('apply.editItem')
                            }
                            onClick={() => handleToggleEducationEdit(idx)}
                            disabled={disabled}
                          >
                            {isEditing ? (
                              t('apply.doneEditing')
                            ) : (
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-xs text-destructive-text hover:text-destructive-text"
                            aria-label={
                              itemLabel
                                ? t('apply.removeNamedItem', { name: itemLabel })
                                : t('apply.removeItem')
                            }
                            onClick={() => handleRemoveEducation(idx)}
                            disabled={disabled}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                      {form.formState.errors.education?.[idx]?.end_year?.message ? (
                        <p className="pt-1.5 text-xs text-destructive-text">
                          {form.formState.errors.education[idx]?.end_year?.message}
                        </p>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
            {pendingSuggestions.education && pendingSuggestions.education.length > 0 ? (
              <CvSuggestionNotice
                displayValue={t('autofill.suggestionCount', {
                  count: pendingSuggestions.education.length,
                })}
                onAccept={() => onAcceptSuggestion('education')}
                onDismiss={() => onDismissSuggestion('education')}
              />
            ) : null}
            {form.formState.errors.education?.message ? (
              <p className="text-xs text-destructive-text">{form.formState.errors.education.message}</p>
            ) : null}
          </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}
