import { AlertTriangle, Loader2, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useDeleteCompanyMutation } from '@/features/superadmin/hooks/useCompanies'
import type { Company } from '@/features/superadmin/types/superadmin.types'

export interface DeleteCompanyDialogProps {
  company: Company | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

function DeleteCompanyForm({
  company,
  onCancel,
  onDeleted,
}: {
  company: Company | null
  onCancel: () => void
  onDeleted: () => void
}) {
  const deleteMutation = useDeleteCompanyMutation()
  const [confirmationCode, setConfirmationCode] = useState('')

  const expectedCode = company?.code ?? ''
  const isConfirmed = Boolean(company) && confirmationCode.trim().toUpperCase() === expectedCode
  const isPending = deleteMutation.isPending

  const handleConfirmDelete = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!company || !isConfirmed || isPending) {
      return
    }
    try {
      await deleteMutation.mutateAsync(company.id)
      onDeleted()
    } catch {
      // error toast is handled inside useDeleteCompanyMutation
    }
  }

  return (
    <form onSubmit={handleConfirmDelete} className="flex flex-col gap-4">
      <div
        role="alert"
        className="rounded-md border border-destructive/40 bg-destructive/10 p-3.5 text-xs leading-relaxed text-destructive"
      >
        <p className="font-semibold">Warning: Irreversible CASCADE Deletion</p>
        <p className="mt-1">
          All associated company records—including user memberships ({company?.user_count ?? 0}{' '}
          registered account{company?.user_count === 1 ? '' : 's'}), master data, employee
          profiles, attendance logs, leave balances, and payroll history—will be permanently erased.
        </p>
        <p className="mt-1">
          User accounts that belong only to this tenant are deleted too, so their emails can be
          registered again. Accounts that still belong to another tenant are kept.
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="delete-confirm-code">
          Type{' '}
          <code className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">
            {expectedCode}
          </code>{' '}
          to confirm
        </Label>
        <Input
          id="delete-confirm-code"
          value={confirmationCode}
          onChange={(e) => setConfirmationCode(e.target.value.toUpperCase())}
          placeholder={expectedCode}
          autoComplete="off"
          spellCheck={false}
          disabled={isPending}
          className="font-mono uppercase"
        />
      </div>

      <DialogFooter className="pt-1">
        <Button type="button" variant="outline" disabled={isPending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="destructive" disabled={!isConfirmed || isPending}>
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              Deleting Tenant...
            </>
          ) : (
            <>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete Permanently
            </>
          )}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function DeleteCompanyDialog({ company, open, onOpenChange }: DeleteCompanyDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            Permanently Delete Tenant
          </DialogTitle>
          <DialogDescription>
            This action executes an irreversible hard delete on{' '}
            <span className="font-semibold text-foreground">{company?.name}</span>.
          </DialogDescription>
        </DialogHeader>

        <DeleteCompanyForm
          key={open && company ? company.id : 'closed'}
          company={company}
          onCancel={() => onOpenChange(false)}
          onDeleted={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}
