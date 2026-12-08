import { zodResolver } from '@hookform/resolvers/zod'
import { FileSignature, Loader2 } from 'lucide-react'
import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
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
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MoneyInput } from '@/components/ui/money-input'
import {
  getPlusDaysIsoDateWib,
  recruitmentZodMessage,
} from '@/features/recruitment/components/recruitmentUtils'
import {
  getRecruitmentErrorMessage,
  useGenerateOfferingLetterMutation,
} from '@/features/recruitment/hooks/useRecruitment'
import type { Applicant, GenerateOfferingResult } from '@/features/recruitment/types/recruitment.types'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'

const offeringSchema = z.object({
  position_title: z
    .string()
    .trim()
    .min(1, recruitmentZodMessage('validation.positionTitleRequired'))
    .max(150, recruitmentZodMessage('validation.positionTitleMax', { max: 150 })),
  start_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, recruitmentZodMessage('validation.dateFormat')),
  confirmation_deadline: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, recruitmentZodMessage('validation.dateFormat')),
  basic_salary: z.coerce
    .number()
    .refine(
      (val) => Number.isFinite(val) && val > 0,
      recruitmentZodMessage('validation.basicSalaryPositive'),
    ),
  fixed_allowance: z.coerce
    .number()
    .refine(
      (val) => Number.isFinite(val) && val >= 0,
      recruitmentZodMessage('validation.allowanceNonNegative'),
    ),
  notes: z
    .string()
    .trim()
    .max(2000, recruitmentZodMessage('validation.notesMax', { max: 2000 })),
})

type OfferingValues = z.infer<typeof offeringSchema>
type OfferingFormInput = z.input<typeof offeringSchema>

export interface GenerateOfferingDialogProps {
  applicant: Applicant | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onGenerated?: (result: GenerateOfferingResult) => void
}

export function GenerateOfferingDialog({
  applicant,
  open,
  onOpenChange,
  onGenerated,
}: GenerateOfferingDialogProps) {
  const { t } = useTranslation('recruitment')
  const { t: tCommon } = useTranslation('common')
  const generateMutation = useGenerateOfferingLetterMutation()

  const form = useForm<OfferingFormInput, unknown, OfferingValues>({
    resolver: zodResolver(offeringSchema),
    defaultValues: {
      position_title: '',
      start_date: getPlusDaysIsoDateWib(14),
      confirmation_deadline: getPlusDaysIsoDateWib(7),
      basic_salary: 0,
      fixed_allowance: 0,
      notes: '',
    },
  })
  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (open && applicant) {
      form.reset({
        position_title:
          applicant.offer?.position_title || applicant.job_title || applicant.position_name || '',
        start_date: applicant.offer?.start_date || getPlusDaysIsoDateWib(14),
        confirmation_deadline:
          applicant.offer?.confirmation_deadline || getPlusDaysIsoDateWib(7),
        basic_salary: applicant.offer?.basic_salary ?? 0,
        fixed_allowance: applicant.offer?.fixed_allowance ?? 0,
        notes: applicant.offer?.notes ?? '',
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, applicant?.id, applicant?.offer?.generated_at])

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!applicant) {
      return
    }
    try {
      const result = await generateMutation.mutateAsync({
        applicantId: applicant.id,
        payload: {
          position_title: values.position_title,
          start_date: values.start_date,
          confirmation_deadline: values.confirmation_deadline,
          basic_salary: values.basic_salary,
          fixed_allowance: values.fixed_allowance,
          notes: values.notes || null,
        },
      })
      onOpenChange(false)
      onGenerated?.(result)
    } catch (err) {
      if (err instanceof ApiRequestError && isApiErrorDetail(err.error) && err.error.fields) {
        for (const [field, message] of Object.entries(err.error.fields)) {
          if (
            field === 'position_title' ||
            field === 'start_date' ||
            field === 'confirmation_deadline' ||
            field === 'basic_salary' ||
            field === 'fixed_allowance' ||
            field === 'notes'
          ) {
            form.setError(field, { type: 'server', message })
          }
        }
      }
      form.setError('root', {
        message: getRecruitmentErrorMessage(err, t('error.generateOffer')),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('offering.title')}</DialogTitle>
          <DialogDescription>
            <Trans
              t={t}
              i18nKey="offering.description"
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
          {form.formState.errors.root?.message ? (
            <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="offer-position">{t('offering.position')}</Label>
            <Input
              id="offer-position"
              aria-invalid={Boolean(form.formState.errors.position_title)}
              {...form.register('position_title')}
            />
            {form.formState.errors.position_title?.message ? (
              <p className="text-xs text-destructive-text">
                {form.formState.errors.position_title.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offer-basic-salary">{t('offering.basicSalary')}</Label>
              <Controller
                control={form.control}
                name="basic_salary"
                render={({ field }) => (
                  <MoneyInput
                    id="offer-basic-salary"
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    aria-invalid={Boolean(form.formState.errors.basic_salary)}
                  />
                )}
              />
              {form.formState.errors.basic_salary?.message ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.basic_salary.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offer-allowance">{t('offering.allowance')}</Label>
              <Controller
                control={form.control}
                name="fixed_allowance"
                render={({ field }) => (
                  <MoneyInput
                    id="offer-allowance"
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    aria-invalid={Boolean(form.formState.errors.fixed_allowance)}
                  />
                )}
              />
              {form.formState.errors.fixed_allowance?.message ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.fixed_allowance.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offer-start-date">{t('offering.startDate')}</Label>
              <Input
                id="offer-start-date"
                type="date"
                aria-invalid={Boolean(form.formState.errors.start_date)}
                {...form.register('start_date')}
              />
              {form.formState.errors.start_date?.message ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.start_date.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offer-deadline">{t('offering.deadline')}</Label>
              <Input
                id="offer-deadline"
                type="date"
                aria-invalid={Boolean(form.formState.errors.confirmation_deadline)}
                {...form.register('confirmation_deadline')}
              />
              {form.formState.errors.confirmation_deadline?.message ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.confirmation_deadline.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="offer-notes">{t('offering.notes')}</Label>
            <textarea
              id="offer-notes"
              rows={3}
              placeholder={t('offering.notesPlaceholder')}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
              {...form.register('notes')}
            />
            {form.formState.errors.notes?.message ? (
              <p className="text-xs text-destructive-text">{form.formState.errors.notes.message}</p>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={generateMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={generateMutation.isPending}>
              {generateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('offering.generating')}
                </>
              ) : (
                <>
                  <FileSignature className="h-4 w-4" aria-hidden="true" />
                  {t('offering.submit')}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
