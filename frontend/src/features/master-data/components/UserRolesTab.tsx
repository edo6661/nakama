import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'

import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { Select } from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/features/auth/hooks/useAuth'
import {
  MasterDeleteDialog,
  MasterEmptyState,
  MasterErrorState,
  MasterRowsSkeleton,
} from '@/features/master-data/components/MasterStateViews'
import {
  applyMasterServerErrors,
  formatShortDate,
} from '@/features/master-data/components/masterFormUtils'
import {
  useAssignCompanyUserMutation,
  useCompanyUsersQuery,
  useRemoveCompanyUserMutation,
  useUpdateCompanyUserRoleMutation,
} from '@/features/master-data/hooks/useMasterData'
import type { CompanyUser, TenantRole } from '@/features/master-data/types/master.types'
import { getApiErrorMessage } from '@/lib/api'

const assignUserSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Email is required')
    .max(150, 'Email must be at most 150 characters')
    .email('Please enter a valid email address'),
  role: z.enum(['ADMIN', 'HC', 'KARYAWAN'], {
    message: 'Select a valid company role',
  }),
  password: z
    .string()
    .refine(
      (val) => val === '' || (val.length >= 8 && val.length <= 72),
      'Password must be between 8 and 72 characters when provided',
    ),
})

type AssignUserFormValues = z.infer<typeof assignUserSchema>

const ROLE_META: Record<
  TenantRole,
  { label: string; variant: NonNullable<BadgeProps['variant']> }
> = {
  ADMIN: { label: 'Company Admin', variant: 'warning' },
  HC: { label: 'Human Capital', variant: 'success' },
  KARYAWAN: { label: 'Employee', variant: 'secondary' },
}

function AssignUserDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const assignMutation = useAssignCompanyUserMutation()
  const [showPassword, setShowPassword] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<AssignUserFormValues>({
    resolver: zodResolver(assignUserSchema),
    mode: 'onBlur',
    defaultValues: {
      email: '',
      role: 'HC',
      password: '',
    },
  })

  useEffect(() => {
    if (!open) return
    reset({ email: '', role: 'HC', password: '' })
  }, [open, reset])

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setShowPassword(false)
    }
    onOpenChange(nextOpen)
  }

  const isPending = isSubmitting || assignMutation.isPending

  const onSubmit = async (values: AssignUserFormValues) => {
    clearErrors('root')
    try {
      await assignMutation.mutateAsync({
        email: values.email.trim().toLowerCase(),
        role: values.role,
        password: values.password ? values.password : undefined,
      })
      onOpenChange(false)
    } catch (err) {
      applyMasterServerErrors(
        err,
        setError,
        ['email', 'role', 'password'],
        'company member',
        'Unable to assign user access.',
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-primary" aria-hidden="true" />
            Assign User Access
          </DialogTitle>
          <DialogDescription>
            Grant a user account access to this company with a specific role.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          {errors.root?.message ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errors.root.message}</span>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assign-user-email">
              User Email <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Input
              id="assign-user-email"
              type="email"
              autoComplete="off"
              spellCheck={false}
              placeholder="hc@company.co.id"
              disabled={isPending}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'assign-user-email-error' : undefined}
              {...register('email')}
            />
            {errors.email?.message ? (
              <p id="assign-user-email-error" role="alert" className="text-xs text-destructive">
                {errors.email.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assign-user-role">
              Company Role <span aria-hidden="true" className="text-destructive">*</span>
            </Label>
            <Select
              id="assign-user-role"
              disabled={isPending}
              aria-invalid={Boolean(errors.role)}
              aria-describedby={errors.role ? 'assign-user-role-error' : undefined}
              {...register('role')}
            >
              <option value="ADMIN">Company Admin (ADMIN)</option>
              <option value="HC">Human Capital (HC)</option>
              <option value="KARYAWAN">Employee (KARYAWAN)</option>
            </Select>
            {errors.role?.message ? (
              <p id="assign-user-role-error" role="alert" className="text-xs text-destructive">
                {errors.role.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assign-user-password">Initial Password (New Users Only)</Label>
            <div className="relative">
              <Input
                id="assign-user-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Min. 8 characters if creating a new account"
                disabled={isPending}
                className="pr-10"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'assign-user-password-error' : undefined}
                {...register('password')}
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Leave blank if this email already has a Nakama account; required for brand-new users.
            </p>
            {errors.password?.message ? (
              <p id="assign-user-password-error" role="alert" className="text-xs text-destructive">
                {errors.password.message}
              </p>
            ) : null}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => handleDialogOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Assigning...
                </>
              ) : (
                'Assign Access'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function UserRolesTab() {
  const { user: currentUser } = useAuth()
  const usersQuery = useCompanyUsersQuery()
  const updateRoleMutation = useUpdateCompanyUserRoleMutation()
  const removeUserMutation = useRemoveCompanyUserMutation()

  const [assignOpen, setAssignOpen] = useState(false)
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null)
  const [removingUser, setRemovingUser] = useState<CompanyUser | null>(null)

  const members = usersQuery.data ?? []

  const handleRoleChange = async (member: CompanyUser, nextRole: TenantRole) => {
    if (member.role === nextRole) return
    setUpdatingUserId(member.user_id)
    try {
      await updateRoleMutation.mutateAsync({ userId: member.user_id, role: nextRole })
    } catch {
      // error toast handled by mutation
    } finally {
      setUpdatingUserId(null)
    }
  }

  const handleConfirmRemove = async () => {
    if (!removingUser) return
    try {
      await removeUserMutation.mutateAsync(removingUser.user_id)
      setRemovingUser(null)
    } catch {
      // error toast handled by mutation
    }
  }

  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-lg">Company User Roles &amp; Access</CardTitle>
          <CardDescription>
            Assign company accounts and manage RBAC boundaries across Admin, HC, and Employee
            roles.
          </CardDescription>
        </div>
        <Button onClick={() => setAssignOpen(true)}>
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          Assign User
        </Button>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            RBAC Boundary: <strong>Company Admin</strong> manages organization master data and audit
            logs without payroll access, while <strong>HC</strong> operates employees, attendance,
            and payroll.
          </span>
        </div>

        {usersQuery.isLoading ? (
          <MasterRowsSkeleton rows={4} columns={4} />
        ) : usersQuery.isError ? (
          <MasterErrorState
            title="Failed to Load Company Members"
            message={getApiErrorMessage(usersQuery.error, 'Unable to load company user roles.')}
            onRetry={() => {
              void usersQuery.refetch()
            }}
          />
        ) : members.length === 0 ? (
          <MasterEmptyState
            icon={<Users className="h-6 w-6" aria-hidden="true" />}
            title="No Assigned Users Found"
            description="Assign Company Admin, HC, or Employee accounts to grant workspace access."
            actionLabel="Assign User"
            onAction={() => setAssignOpen(true)}
          />
        ) : (
          <Table aria-label="Company user members">
            <TableHeader>
              <TableRow>
                <TableHead>Account Email</TableHead>
                <TableHead>Current Role</TableHead>
                <TableHead>Change Role</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => {
                const isSelf = currentUser?.id === member.user_id
                const roleMeta = ROLE_META[member.role] ?? {
                  label: member.role,
                  variant: 'outline' as const,
                }
                const isRowUpdating = updatingUserId === member.user_id

                return (
                  <TableRow key={member.user_id}>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">{member.email}</span>
                        {isSelf ? (
                          <Badge variant="outline" className="text-[10px]">
                            You
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={roleMeta.variant}>{roleMeta.label}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex w-44 items-center gap-2">
                        <Select
                          aria-label={`Change role for ${member.email}`}
                          value={member.role}
                          disabled={isRowUpdating}
                          onChange={(e) => {
                            void handleRoleChange(member, e.target.value as TenantRole)
                          }}
                          className="h-8 text-xs"
                        >
                          <option value="ADMIN">ADMIN</option>
                          <option value="HC">HC</option>
                          <option value="KARYAWAN">KARYAWAN</option>
                        </Select>
                        {isRowUpdating ? (
                          <Loader2
                            className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground"
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatShortDate(member.created_at)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isSelf}
                        title={
                          isSelf
                            ? 'You cannot revoke your own company membership'
                            : `Revoke access for ${member.email}`
                        }
                        aria-label={`Revoke access for ${member.email}`}
                        onClick={() => setRemovingUser(member)}
                        className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground disabled:border-border disabled:text-muted-foreground"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="hidden md:inline">Revoke</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>

      <AssignUserDialog open={assignOpen} onOpenChange={setAssignOpen} />

      <MasterDeleteDialog
        open={Boolean(removingUser)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setRemovingUser(null)
        }}
        title="Revoke Company Access"
        description={`Remove "${removingUser?.email ?? ''}" from this company?`}
        warningText="The user will immediately lose access to this company workspace. At least one Company Admin must remain."
        confirmLabel="Revoke Access"
        isPending={removeUserMutation.isPending}
        onConfirm={handleConfirmRemove}
      />
    </Card>
  )
}
