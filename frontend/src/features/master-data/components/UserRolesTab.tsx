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
import { Trans, useTranslation } from 'react-i18next'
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
import { IconButton } from '@/components/ui/icon-button'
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
  getTenantRoleLabel,
  masterZodMessage,
} from '@/features/master-data/components/masterFormUtils'
import {
  useAssignCompanyUserMutation,
  useCompanyUsersQuery,
  useRemoveCompanyUserMutation,
  useUpdateCompanyUserRoleMutation,
} from '@/features/master-data/hooks/useMasterData'
import type { CompanyUser, TenantRole } from '@/features/master-data/types/master.types'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'

const assignUserSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, masterZodMessage('validation.emailRequired'))
    .max(150, masterZodMessage('validation.emailMax', { max: 150 }))
    .email(masterZodMessage('validation.emailInvalid')),
  role: z.enum(['ADMIN', 'HC', 'KARYAWAN'], masterZodMessage('validation.roleInvalid')),
  password: z
    .string()
    .refine(
      (val) => val === '' || (val.length >= 8 && val.length <= 72),
      masterZodMessage('validation.passwordLength', { min: 8, max: 72 }),
    ),
})

type AssignUserFormValues = z.infer<typeof assignUserSchema>

const ROLE_VARIANTS: Record<TenantRole, NonNullable<BadgeProps['variant']>> = {
  ADMIN: 'warning',
  HC: 'success',
  KARYAWAN: 'secondary',
}

function AssignUserDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
  const assignMutation = useAssignCompanyUserMutation()
  const [showPassword, setShowPassword] = useState(false)

  const {
    register,
    handleSubmit,
    reset,
    setError,
    clearErrors,
    trigger,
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

  useRevalidateOnLanguageChange(errors, trigger)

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
        t('toast.users.assignFallback'),
      )
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent closeOnOutsideClick={!isPending} className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('users.form.title')}
          </DialogTitle>
          <DialogDescription>{t('users.form.description')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          {errors.root?.message ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errors.root.message}</span>
            </div>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assign-user-email">
              {t('users.form.email')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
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
              <p id="assign-user-email-error" role="alert" className="text-xs text-destructive-text">
                {errors.email.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assign-user-role">
              {t('users.form.role')}{' '}
              <span aria-hidden="true" className="text-destructive-text">*</span>
            </Label>
            <Select
              id="assign-user-role"
              disabled={isPending}
              aria-invalid={Boolean(errors.role)}
              aria-describedby={errors.role ? 'assign-user-role-error' : undefined}
              {...register('role')}
            >
              <option value="ADMIN">{t('users.form.roleOption', { label: t('roles.ADMIN'), code: 'ADMIN' })}</option>
              <option value="HC">{t('users.form.roleOption', { label: t('roles.HC'), code: 'HC' })}</option>
              <option value="KARYAWAN">
                {t('users.form.roleOption', { label: t('roles.KARYAWAN'), code: 'KARYAWAN' })}
              </option>
            </Select>
            {errors.role?.message ? (
              <p id="assign-user-role-error" role="alert" className="text-xs text-destructive-text">
                {errors.role.message}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="assign-user-password">{t('users.form.password')}</Label>
            <div className="relative">
              <Input
                id="assign-user-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder={t('users.form.passwordPlaceholder')}
                disabled={isPending}
                className="pr-10"
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'assign-user-password-error' : undefined}
                {...register('password')}
              />
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={showPassword ? t('users.form.hidePassword') : t('users.form.showPassword')}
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
              {t('users.form.passwordHint')}
            </p>
            {errors.password?.message ? (
              <p id="assign-user-password-error" role="alert" className="text-xs text-destructive-text">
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
              {tCommon('actions.cancel')}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('users.form.assigning')}
                </>
              ) : (
                t('users.form.submit')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function UserRolesTab() {
  const { t } = useTranslation('masterData')
  const { t: tCommon } = useTranslation('common')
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
          <CardTitle as="h2" className="text-lg">{t('users.title')}</CardTitle>
          <CardDescription>{t('users.description')}</CardDescription>
        </div>
        <Button onClick={() => setAssignOpen(true)}>
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          {t('users.assign')}
        </Button>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex items-start gap-2.5 rounded-md border border-border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            <Trans t={t} i18nKey="users.rbacNote" components={{ strong: <strong /> }} />
          </span>
        </div>

        {usersQuery.isLoading ? (
          <MasterRowsSkeleton rows={4} columns={4} />
        ) : usersQuery.isError ? (
          <MasterErrorState
            title={t('users.loadErrorTitle')}
            message={getApiErrorMessage(usersQuery.error, t('users.loadErrorFallback'))}
            onRetry={() => {
              void usersQuery.refetch()
            }}
          />
        ) : members.length === 0 ? (
          <MasterEmptyState
            icon={<Users className="h-6 w-6" aria-hidden="true" />}
            title={t('users.emptyTitle')}
            description={t('users.emptyDescription')}
            actionLabel={t('users.assign')}
            onAction={() => setAssignOpen(true)}
          />
        ) : (
          <Table aria-label={t('users.tableLabel')}>
            <TableHeader>
              <TableRow>
                <TableHead>{t('users.columns.email')}</TableHead>
                <TableHead>{t('users.columns.currentRole')}</TableHead>
                <TableHead>{t('users.columns.changeRole')}</TableHead>
                <TableHead>{t('users.columns.joined')}</TableHead>
                <TableHead className="text-right">{tCommon('labels.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((member) => {
                const isSelf = currentUser?.id === member.user_id
                const roleVariant = ROLE_VARIANTS[member.role] ?? 'outline'
                const isRowUpdating = updatingUserId === member.user_id

                return (
                  <TableRow key={member.user_id}>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">{member.email}</span>
                        {isSelf ? (
                          <Badge variant="outline" className="text-[10px]">
                            {t('users.you')}
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={roleVariant}>{getTenantRoleLabel(t, member.role)}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex w-44 items-center gap-2">
                        <Select
                          aria-label={t('users.changeRoleFor', { email: member.email })}
                          value={member.role}
                          disabled={isRowUpdating}
                          onChange={(e) => {
                            void handleRoleChange(member, e.target.value as TenantRole)
                          }}
                          className="h-8 text-xs"
                        >
                          <option value="ADMIN">{getTenantRoleLabel(t, 'ADMIN')}</option>
                          <option value="HC">{getTenantRoleLabel(t, 'HC')}</option>
                          <option value="KARYAWAN">{getTenantRoleLabel(t, 'KARYAWAN')}</option>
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
                      <IconButton
                        label={t('users.revoke.action')}
                        aria-label={t('users.revoke.actionFor', { email: member.email })}
                        destructive
                        disabled={isSelf}
                        // disabled buttons skip the tooltip, so keep the native hint for the self case
                        title={isSelf ? t('users.revoke.selfBlocked') : undefined}
                        icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => setRemovingUser(member)}
                      />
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
        title={t('users.revoke.title')}
        description={t('users.revoke.confirm', { email: removingUser?.email ?? '' })}
        warningText={t('users.revoke.warning')}
        confirmLabel={t('users.revoke.confirmLabel')}
        isPending={removeUserMutation.isPending}
        onConfirm={handleConfirmRemove}
      />
    </Card>
  )
}
