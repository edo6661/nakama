import {
  Briefcase,
  ExternalLink,
  FileText,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  Sparkles,
} from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  formatRecruitmentDate,
  getApplicantStageBadgeVariant,
  getApplicantStageLabel,
  toSafeHttpUrl,
} from '@/features/recruitment/components/recruitmentUtils'
import type { Applicant } from '@/features/recruitment/types/recruitment.types'

interface ApplicantProfileDialogProps {
  applicant: Applicant | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenResume: (applicant: Applicant) => void
}

export function ApplicantProfileDialog({
  applicant,
  open,
  onOpenChange,
  onOpenResume,
}: ApplicantProfileDialogProps) {
  const { t } = useTranslation('recruitment')
  const { t: tCommon } = useTranslation('common')

  if (!applicant) {
    return null
  }

  const profile = applicant.profile
  const safeLinkedIn = toSafeHttpUrl(profile?.linkedin_url)
  const safeGitHub = toSafeHttpUrl(profile?.github_url)
  const safePortfolio = toSafeHttpUrl(profile?.portfolio_url)
  const safeLinks = [
    safeLinkedIn ? { label: t('pipeline.profile.linkedin'), href: safeLinkedIn } : null,
    safeGitHub ? { label: t('pipeline.profile.github'), href: safeGitHub } : null,
    safePortfolio ? { label: t('pipeline.profile.portfolio'), href: safePortfolio } : null,
  ].filter((item): item is { label: string; href: string } => item !== null)

  const skills = profile?.skills ?? []
  const experience = profile?.experience ?? []
  const education = profile?.education ?? []
  const hasProfileDetails = Boolean(
    profile?.headline ||
      profile?.location ||
      profile?.years_experience !== null && profile?.years_experience !== undefined ||
      profile?.summary ||
      safeLinks.length > 0 ||
      skills.length > 0 ||
      experience.length > 0 ||
      education.length > 0,
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-2 pr-6">
            <div className="min-w-0 space-y-1">
              <DialogTitle className="truncate">{applicant.full_name}</DialogTitle>
              <DialogDescription>
                <Trans
                  t={t}
                  i18nKey="pipeline.profile.description"
                  values={{ name: applicant.full_name }}
                  components={{ name: <span className="font-medium text-foreground" /> }}
                />
              </DialogDescription>
            </div>
            <Badge variant={getApplicantStageBadgeVariant(applicant.stage)}>
              {getApplicantStageLabel(t, applicant.stage)}
            </Badge>
          </div>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          {profile?.source === 'CV_AI' ? (
            <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>{t('pipeline.profile.aiNote')}</span>
            </div>
          ) : null}

          <div className="rounded-lg border border-border bg-muted/20 p-3.5 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="space-y-0.5">
                {profile?.headline ? (
                  <p className="font-semibold text-foreground">{profile.headline}</p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  {t('pipeline.profile.appliedRole')}:{' '}
                  <span className="font-medium text-foreground">
                    {applicant.job_title || applicant.position_name || t('fallback.openVacancy')}
                  </span>
                  {' · '}
                  {t('pipeline.card.applied', {
                    date: formatRecruitmentDate(applicant.created_at),
                  })}
                </p>
              </div>
              {profile?.years_experience !== null && profile?.years_experience !== undefined ? (
                <Badge variant="outline">
                  {t('pipeline.profile.yearsExperience', { years: profile.years_experience })}
                </Badge>
              ) : null}
            </div>

            <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
              <p className="flex items-center gap-1.5 break-all">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{applicant.email}</span>
              </p>
              <p className="flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{applicant.phone}</span>
              </p>
              {profile?.location ? (
                <p className="flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{profile.location}</span>
                </p>
              ) : null}
            </div>

            {safeLinks.length > 0 ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-2.5">
                <span className="text-xs font-medium text-muted-foreground">
                  {t('pipeline.profile.links')}:
                </span>
                {safeLinks.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-primary hover:bg-accent"
                  >
                    <span>{link.label}</span>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ))}
              </div>
            ) : null}
          </div>

          {!hasProfileDetails ? (
            <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
              {t('pipeline.profile.empty')}
            </p>
          ) : null}

          {profile?.summary ? (
            <section className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('pipeline.profile.summary')}
              </h4>
              <p className="whitespace-pre-line rounded-md border border-border bg-background p-3 text-sm text-foreground">
                {profile.summary}
              </p>
            </section>
          ) : null}

          {skills.length > 0 ? (
            <section className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('pipeline.profile.skills')}
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {skills.map((skill, idx) => (
                  <Badge key={`${skill}-${idx}`} variant="secondary">
                    {skill}
                  </Badge>
                ))}
              </div>
            </section>
          ) : null}

          {experience.length > 0 ? (
            <section className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                {t('pipeline.profile.experience')}
              </h4>
              <div className="space-y-2">
                {experience.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-md border border-border bg-background p-3 text-xs"
                  >
                    <p className="font-semibold text-foreground">{item.title || item.company}</p>
                    {item.title && item.company ? (
                      <p className="text-muted-foreground">{item.company}</p>
                    ) : null}
                    {item.start || item.end ? (
                      <p className="text-[11px] text-muted-foreground">
                        {[item.start, item.end].filter(Boolean).join(' – ')}
                      </p>
                    ) : null}
                    {item.description ? (
                      <p className="whitespace-pre-line pt-1.5 text-foreground/90">
                        {item.description}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {education.length > 0 ? (
            <section className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                {t('pipeline.profile.education')}
              </h4>
              <div className="space-y-2">
                {education.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-md border border-border bg-background p-3 text-xs"
                  >
                    <p className="font-semibold text-foreground">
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
                ))}
              </div>
            </section>
          ) : null}

          {applicant.notes ? (
            <section className="space-y-1.5">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('pipeline.profile.notes')}
              </h4>
              <p className="whitespace-pre-line rounded-md bg-muted/40 p-3 text-xs text-muted-foreground">
                {applicant.notes}
              </p>
            </section>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onOpenChange(false)
              onOpenResume(applicant)
            }}
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            {t('pipeline.profile.openCv')}
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)}>
            {tCommon('actions.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
