import { zodResolver } from '@hookform/resolvers/zod'
import { FileSignature, Loader2 } from 'lucide-react'
import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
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
import { getPlusDaysIsoDateWib } from '@/features/recruitment/components/recruitmentUtils'
import {
  getRecruitmentErrorMessage,
  useGenerateOfferingLetterMutation,
} from '@/features/recruitment/hooks/useRecruitment'
import type { Applicant, GenerateOfferingResult } from '@/features/recruitment/types/recruitment.types'
import { ApiRequestError, isApiErrorDetail } from '@/lib/api'

const offeringSchema = z.object({
  position_title: z
    .string()
    .trim()
    .min(1, 'Position title is required')
    .max(150, 'Position title must be at most 150 characters'),
  start_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  confirmation_deadline: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  basic_salary: z.coerce
    .number()
    .refine((val) => Number.isFinite(val) && val > 0, 'Basic salary must be greater than 0'),
  fixed_allowance: z.coerce
    .number()
    .refine((val) => Number.isFinite(val) && val >= 0, 'Fixed allowance must be 0 or greater'),
  notes: z.string().trim().max(2000, 'Notes must be at most 2000 characters'),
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
            form.setError(field, { message })
          }
        }
      }
      form.setError('root', {
        message: getRecruitmentErrorMessage(err, 'Unable to generate offering letter.'),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Generate Offering Letter PDF</DialogTitle>
          <DialogDescription>
            Prepare the official compensation offer for{' '}
            <span className="font-medium text-foreground">{applicant?.full_name}</span>. The PDF
            will be stored in Cloudflare R2 and opened automatically.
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
            <Label htmlFor="offer-position">Offered Position Title *</Label>
            <Input
              id="offer-position"
              aria-invalid={Boolean(form.formState.errors.position_title)}
              {...form.register('position_title')}
            />
            {form.formState.errors.position_title?.message ? (
              <p className="text-xs text-destructive">
                {form.formState.errors.position_title.message}
              </p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offer-basic-salary">Basic Salary (IDR / month) *</Label>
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
                <p className="text-xs text-destructive">
                  {form.formState.errors.basic_salary.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offer-allowance">Fixed Allowance (IDR / month)</Label>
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
                <p className="text-xs text-destructive">
                  {form.formState.errors.fixed_allowance.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offer-start-date">Proposed Start Date *</Label>
              <Input
                id="offer-start-date"
                type="date"
                aria-invalid={Boolean(form.formState.errors.start_date)}
                {...form.register('start_date')}
              />
              {form.formState.errors.start_date?.message ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.start_date.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="offer-deadline">Confirmation Deadline *</Label>
              <Input
                id="offer-deadline"
                type="date"
                aria-invalid={Boolean(form.formState.errors.confirmation_deadline)}
                {...form.register('confirmation_deadline')}
              />
              {form.formState.errors.confirmation_deadline?.message ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.confirmation_deadline.message}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="offer-notes">Additional Offer Notes (Optional)</Label>
            <textarea
              id="offer-notes"
              rows={3}
              placeholder="Probation terms, hybrid work arrangement, or onboarding benefits..."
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
              onClick={() => onOpenChange(false)}
              disabled={generateMutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={generateMutation.isPending}>
              {generateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Generating PDF...
                </>
              ) : (
                <>
                  <FileSignature className="h-4 w-4" aria-hidden="true" />
                  Generate &amp; Open PDF
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
