import { AlertTriangle, Loader2, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Trans, useTranslation } from 'react-i18next'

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
import { useDeleteCompanyMutation } from '@/features/superadmin/hooks/useCompanies'
import type { Company } from '@/features/superadmin/types/superadmin.types'
import { getApiErrorMessage } from '@/lib/api'

export interface DeleteCompanyDialogProps {
  company: Company | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

function DeleteCompanyForm({
  company,
  onCancel,
  onDeleted,
  onPendingChange,
}: {
  company: Company | null
  onCancel: () => void
  onDeleted: () => void
  onPendingChange: (pending: boolean) => void
}) {
  const { t } = useTranslation('superadmin')
  const deleteMutation = useDeleteCompanyMutation()
  const [confirmationCode, setConfirmationCode] = useState('')
  const [submitError, setSubmitError] = useState<string | null>(null)

  const expectedCode = company?.code ?? ''
  const isConfirmed = Boolean(company) && confirmationCode.trim().toUpperCase() === expectedCode
  const isPending = deleteMutation.isPending

  useEffect(() => {
    onPendingChange(isPending)
  }, [isPending, onPendingChange])

  const handleConfirmDelete = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!company || !isConfirmed || isPending) {
      return
    }
    setSubmitError(null)
    try {
      await deleteMutation.mutateAsync(company.id)
      onDeleted()
    } catch (err) {
      setSubmitError(getApiErrorMessage(err, t('toast.deleteFallback')))
    }
  }

  return (
    <form onSubmit={handleConfirmDelete} className="flex flex-col gap-4">
      {submitError ? <InlineAlert variant="destructive">{submitError}</InlineAlert> : null}

      <div
        role="alert"
        className="rounded-md border border-destructive/40 bg-destructive/10 p-3.5 text-xs leading-relaxed text-destructive-text"
      >
        <p className="font-semibold">{t('delete.warningTitle')}</p>
        <p className="mt-1">
          {t('delete.warningRecords', {
            accounts: t('delete.accounts', { count: company?.user_count ?? 0 }),
          })}
        </p>
        <p className="mt-1">{t('delete.warningUsers')}</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="delete-confirm-code">
          <Trans
            t={t}
            i18nKey="delete.confirmLabel"
            values={{ code: expectedCode }}
            components={{
              code: (
                <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground" />
              ),
            }}
          />
        </Label>
        <Input
          id="delete-confirm-code"
          value={confirmationCode}
          onChange={(e) => {
            setConfirmationCode(e.target.value.toUpperCase())
            if (submitError) setSubmitError(null)
          }}
          placeholder={expectedCode}
          autoComplete="off"
          spellCheck={false}
          disabled={isPending}
          className="font-mono uppercase"
        />
      </div>

      <DialogFooter className="pt-1">
        <Button type="button" variant="outline" autoFocus disabled={isPending} onClick={onCancel}>
          {t('delete.cancel')}
        </Button>
        <Button type="submit" variant="destructive" disabled={!isConfirmed || isPending}>
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              {t('delete.deleting')}
            </>
          ) : (
            <>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('delete.submit')}
            </>
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function DeleteCompanyDialog({ company, open, onOpenChange }: DeleteCompanyDialogProps) {
  const { t } = useTranslation('superadmin')
  const [isPending, setIsPending] = useState(false)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeOnOutsideClick={!isPending}
        closeOnEscape={!isPending}
        className="max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive-text">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            {t('delete.title')}
          </DialogTitle>
          <DialogDescription>
            <Trans
              t={t}
              i18nKey="delete.description"
              values={{ name: company?.name ?? '' }}
              components={{ name: <span className="font-semibold text-foreground" /> }}
            />
          </DialogDescription>
        </DialogHeader>

        <DeleteCompanyForm
          key={open && company ? company.id : 'closed'}
          company={company}
          onCancel={() => onOpenChange(false)}
          onDeleted={() => onOpenChange(false)}
          onPendingChange={setIsPending}
        />
      </DialogContent>
    </Dialog>
  )
}
