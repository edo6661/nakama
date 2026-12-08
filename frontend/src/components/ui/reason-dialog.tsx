import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2 } from 'lucide-react'
import { useEffect, useId, useMemo, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Button, type ButtonProps } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Label } from '@/components/ui/label'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { cn } from '@/lib/utils'

interface ReasonFormValues {
  reason: string
}

export interface ReasonDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  label?: string
  placeholder?: string
  confirmLabel: string
  pendingLabel?: string
  confirmVariant?: ButtonProps['variant']
  minLength?: number
  maxLength?: number
  isPending?: boolean
  // generic submit failure shown inline (native dialog hides toasts)
  error?: string | null
  // server validation message bound to the reason field
  fieldError?: string | null
  onReasonChange?: () => void
  // context slot, e.g. request summary above the field
  children?: ReactNode
  onConfirm: (reason: string) => void | Promise<void>
}

export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  placeholder,
  confirmLabel,
  pendingLabel,
  confirmVariant = 'destructive',
  minLength = 5,
  maxLength = 500,
  isPending = false,
  error,
  fieldError,
  onReasonChange,
  children,
  onConfirm,
}: ReasonDialogProps) {
  const { t } = useTranslation('common')
  const fieldId = useId()
  const displayLabel = label ?? t('labels.reason')

  const schema = useMemo(
    () =>
      z.object({
        reason: z
          .string()
          .trim()
          .min(
            minLength,
            zodMessage('fieldMinLength', {
              field: () => label ?? i18n.t('validation:fields.reason'),
              min: minLength,
            }),
          )
          .max(
            maxLength,
            zodMessage('fieldMaxLength', {
              field: () => label ?? i18n.t('validation:fields.reason'),
              max: maxLength,
            }),
          ),
      }),
    [label, minLength, maxLength],
  )

  const form = useForm<ReasonFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { reason: '' },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  // the translated label prop arrives after languageChanged fires, so re-validate once it updates
  const reasonErrorType = form.formState.errors.reason?.type
  useEffect(() => {
    if (reasonErrorType && reasonErrorType !== 'server') {
      void form.trigger('reason')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [label])

  // no stale text between items: reset whenever the dialog closes or reopens
  useEffect(() => {
    form.reset({ reason: '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (fieldError) {
      form.setError('reason', { type: 'server', message: fieldError })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fieldError])

  const currentLength = (form.watch('reason') ?? '').trim().length
  const fieldMessage = form.formState.errors.reason?.message
  const isOverLimit = currentLength > maxLength

  const handleSubmit = form.handleSubmit(async (values) => {
    await onConfirm(values.reason)
  })

  const registration = form.register('reason', {
    onChange: () => onReasonChange?.(),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" closeOnOutsideClick={!isPending}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {children}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={fieldId}>
              {displayLabel}{' '}
              <span aria-hidden="true" className="text-destructive-text">
                *
              </span>
            </Label>
            <textarea
              id={fieldId}
              rows={4}
              placeholder={placeholder}
              disabled={isPending}
              aria-invalid={Boolean(fieldMessage)}
              aria-describedby={`${fieldId}-meta`}
              className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/30"
              {...registration}
            />
            <div id={`${fieldId}-meta`} className="flex items-start justify-between gap-3">
              {fieldMessage ? (
                <p role="alert" className="text-xs text-destructive-text">
                  {fieldMessage}
                </p>
              ) : (
                <span aria-hidden="true" />
              )}
              <span
                className={cn(
                  'shrink-0 text-xs tabular-nums text-muted-foreground',
                  isOverLimit && 'text-destructive-text',
                )}
              >
                {currentLength}/{maxLength}
              </span>
            </div>
          </div>

          {error ? <InlineAlert>{error}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isPending}
            >
              {t('actions.cancel')}
            </Button>
            <Button type="submit" variant={confirmVariant} disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {pendingLabel ?? t('actions.saving')}
                </>
              ) : (
                confirmLabel
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
