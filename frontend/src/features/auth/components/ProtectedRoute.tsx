import { ArrowLeft, Loader2, ShieldAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'

import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { UserRole } from '@/features/auth/types/auth.types'
import { getRoleLabelKey } from '@/features/auth/utils/roleLabel'
import { cn } from '@/lib/utils'

export function ForbiddenView({
  activeRole,
  isManager = false,
}: {
  activeRole?: UserRole
  isManager?: boolean
}) {
  const { t } = useTranslation('auth')
  const { t: tCommon } = useTranslation('common')

  return (
    <div className="flex min-h-[65vh] items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md border-border bg-card text-center">
        <CardHeader className="items-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive-text">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <Badge variant="destructive">{t('forbidden.badge')}</Badge>
          <CardTitle className="mt-2 text-xl">{t('forbidden.title')}</CardTitle>
          <CardDescription>{t('forbidden.description')}</CardDescription>
        </CardHeader>

        <CardContent>
          {activeRole ? (
            <div className="rounded-md border border-border bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              {t('forbidden.currentRole')}{' '}
              <span className="font-semibold text-foreground">
                {tCommon(getRoleLabelKey(activeRole, isManager))}
              </span>
            </div>
          ) : null}
        </CardContent>

        <CardFooter className="justify-center">
          <Link to="/dashboard" className={cn(buttonVariants({ variant: 'default' }))}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t('backToDashboard')}
          </Link>
        </CardFooter>
      </Card>
    </div>
  )
}

export function ForbiddenPage() {
  const { user } = useAuth()
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="flex h-16 items-center justify-end gap-2 border-b border-border px-4 sm:px-6">
        <LanguageSwitcher />
        <ThemeToggle />
      </header>
      <ForbiddenView activeRole={user?.active_role} isManager={user?.is_manager} />
    </div>
  )
}

export interface ProtectedRouteProps {
  allowedRoles?: ReadonlyArray<UserRole>
  requireSuperAdmin?: boolean
  children?: ReactNode
}

export function ProtectedRoute({
  allowedRoles,
  requireSuperAdmin = false,
  children,
}: ProtectedRouteProps) {
  const { t } = useTranslation('auth')
  const { user, isAuthenticated, isLoading } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background text-foreground">
        <div className="flex items-center gap-3 rounded-lg border border-border bg-card px-5 py-3.5 text-sm shadow-xs">
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          <span className="text-muted-foreground">{t('session.verifying')}</span>
        </div>
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  if (requireSuperAdmin && !user.is_super_admin) {
    return <ForbiddenView activeRole={user.active_role} isManager={user.is_manager} />
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.active_role)) {
    return <ForbiddenView activeRole={user.active_role} isManager={user.is_manager} />
  }

  return <>{children ?? <Outlet />}</>
}
