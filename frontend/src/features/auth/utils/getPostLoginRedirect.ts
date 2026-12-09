import type { AuthUser, UserRole } from '@/features/auth/types/auth.types'

function matchesPath(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`)
}

function hasRole(user: AuthUser, roles: ReadonlyArray<UserRole>): boolean {
  return roles.includes(user.active_role)
}

function isManagerGateAllowed(user: AuthUser): boolean {
  return user.active_role === 'HC' || user.is_manager === true
}

/**
 * mirrors App.tsx ProtectedRoute / gate access for a pathname (no search).
 * return false for unknown or role-forbidden paths so login falls back to home.
 */
export function isPathAllowedForUser(user: AuthUser, pathname: string): boolean {
  if (!pathname || pathname === '/login' || pathname === '/unauthorized') {
    return false
  }

  if (pathname === '/' || pathname === '/dashboard') {
    return true
  }

  // public careers stay off post-login restore
  if (matchesPath(pathname, '/careers')) {
    return false
  }

  if (matchesPath(pathname, '/superadmin')) {
    return user.is_super_admin
  }

  if (
    matchesPath(pathname, '/master-data') ||
    matchesPath(pathname, '/company-settings') ||
    matchesPath(pathname, '/audit-logs')
  ) {
    return hasRole(user, ['ADMIN'])
  }

  if (matchesPath(pathname, '/employees') || matchesPath(pathname, '/assets')) {
    return hasRole(user, ['ADMIN', 'HC'])
  }

  if (matchesPath(pathname, '/profile')) {
    return hasRole(user, ['HC', 'KARYAWAN'])
  }

  // manager gates before parent prefixes (/attendance, /leaves, /kpi, /recruitment)
  if (matchesPath(pathname, '/attendance/manage')) {
    return isManagerGateAllowed(user)
  }

  if (matchesPath(pathname, '/attendance')) {
    return hasRole(user, ['HC', 'KARYAWAN'])
  }

  if (matchesPath(pathname, '/leaves/approvals')) {
    return isManagerGateAllowed(user)
  }

  if (matchesPath(pathname, '/leaves')) {
    return hasRole(user, ['HC', 'KARYAWAN'])
  }

  if (matchesPath(pathname, '/kpi/team')) {
    return isManagerGateAllowed(user)
  }

  if (matchesPath(pathname, '/kpi')) {
    return hasRole(user, ['HC', 'KARYAWAN'])
  }

  if (matchesPath(pathname, '/recruitment/pipeline')) {
    return hasRole(user, ['HC'])
  }

  if (matchesPath(pathname, '/recruitment/manpower')) {
    return isManagerGateAllowed(user)
  }

  if (matchesPath(pathname, '/recruitment')) {
    return isManagerGateAllowed(user)
  }

  // /payroll/my-payslips before /payroll console (different role sets in App.tsx)
  if (matchesPath(pathname, '/payroll/my-payslips')) {
    return hasRole(user, ['HC', 'KARYAWAN'])
  }

  if (matchesPath(pathname, '/payroll')) {
    return hasRole(user, ['HC'])
  }

  if (matchesPath(pathname, '/my-payslips')) {
    return hasRole(user, ['HC', 'KARYAWAN'])
  }

  if (matchesPath(pathname, '/offboarding')) {
    return hasRole(user, ['HC', 'KARYAWAN'])
  }

  return false
}

/**
 * role-safe post-login target: ProtectedRoute stores `from` across portfolio persona
 * switches, so only restore it when the new active_role / is_super_admin may open that path.
 */
export function getPostLoginRedirect(
  user: AuthUser,
  fromPath?: string | null,
): string {
  const defaultTarget = user.is_super_admin ? '/superadmin/companies' : '/dashboard'

  if (!fromPath) {
    return defaultTarget
  }

  const queryIndex = fromPath.indexOf('?')
  const pathname = queryIndex >= 0 ? fromPath.slice(0, queryIndex) : fromPath
  const search = queryIndex >= 0 ? fromPath.slice(queryIndex) : ''

  if (!pathname || pathname === '/login' || pathname === '/') {
    return defaultTarget
  }

  if (!isPathAllowedForUser(user, pathname)) {
    return defaultTarget
  }

  return `${pathname}${search}`
}
