import {
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Fingerprint,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  ScrollText,
  Target,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { toast } from 'sonner'

import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { useAttendanceCorrectionsQuery } from '@/features/attendance/hooks/useAttendance'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { AuthUser, UserRole } from '@/features/auth/types/auth.types'
import { NotificationBell } from '@/features/notifications/components/NotificationBell'
import { ApiRequestError } from '@/lib/api'
import { cn } from '@/lib/utils'

export interface AppShellNavItem {
  label: string
  to?: string
  icon: typeof LayoutDashboard
  badge?: string
  badgeVariant?: NonNullable<BadgeProps['variant']>
}

// parent paths with sibling child links as separate nav items — exact match only
const EXACT_MATCH_NAV_PATHS = new Set(['/', '/attendance', '/leaves', '/kpi'])

function navItemNeedsExactMatch(to: string): boolean {
  return EXACT_MATCH_NAV_PATHS.has(to)
}

const SUPER_ADMIN_NAV: ReadonlyArray<AppShellNavItem> = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Tenant Companies', to: '/superadmin/companies', icon: Building2 },
]

// admin is intentionally blocked from payroll menus per rbac boundary
const ADMIN_NAV: ReadonlyArray<AppShellNavItem> = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Organization Master', to: '/master-data', icon: ClipboardList },
  { label: 'Employees', to: '/employees', icon: Users },
  { label: 'Audit Logs', to: '/audit-logs', icon: ScrollText },
  { label: 'My Profile', to: '/profile', icon: UserCheck },
]

const HC_NAV: ReadonlyArray<AppShellNavItem> = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'Employees', to: '/employees', icon: Users },
  { label: 'Attendance', to: '/attendance', icon: Fingerprint },
  { label: 'Attendance Monitor', to: '/attendance/manage', icon: ClipboardList },
  { label: 'Leave', to: '/leaves', icon: CalendarClock },
  { label: 'Leave Approvals', to: '/leaves/approvals', icon: CheckSquare },
  { label: 'Payroll', to: '/payroll', icon: Wallet },
  { label: 'My Payslips', to: '/my-payslips', icon: ReceiptText },
  { label: 'Manpower Requests', to: '/recruitment/manpower', icon: UserPlus },
  { label: 'Recruitment', to: '/recruitment/pipeline', icon: BriefcaseBusiness },
  { label: 'My KPIs', to: '/kpi', icon: Target },
  { label: 'Team KPIs', to: '/kpi/team', icon: CheckSquare },
  { label: 'My Profile', to: '/profile', icon: UserCheck },
]

const EMPLOYEE_NAV: ReadonlyArray<AppShellNavItem> = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard },
  { label: 'My Profile', to: '/profile', icon: UserCheck },
  { label: 'My Attendance', to: '/attendance', icon: Fingerprint },
  { label: 'Leave', to: '/leaves', icon: CalendarClock },
  { label: 'My Payslips', to: '/my-payslips', icon: ReceiptText },
  { label: 'KPI', to: '/kpi', icon: Target },
]

function getRoleNavItems(user: AuthUser | null): ReadonlyArray<AppShellNavItem> {
  if (!user) {
    return []
  }
  if (user.active_role === 'SUPER_ADMIN' || (user.is_super_admin && !user.active_company_id)) {
    return SUPER_ADMIN_NAV
  }
  switch (user.active_role) {
    case 'ADMIN':
      return ADMIN_NAV
    case 'HC':
      return HC_NAV
    case 'KARYAWAN':
    default: {
      if (!user.is_manager) {
        return EMPLOYEE_NAV
      }
      // managers get attendance monitor and team leave approvals
      const items: AppShellNavItem[] = []
      for (const item of EMPLOYEE_NAV) {
        items.push(item)
        if (item.to === '/attendance') {
          items.push({
            label: 'Attendance Monitor',
            to: '/attendance/manage',
            icon: ClipboardList,
          })
        }
        if (item.to === '/leaves') {
          items.push({
            label: 'Team Approvals',
            to: '/leaves/approvals',
            icon: CheckSquare,
          })
          items.push({
            label: 'Manpower Requests',
            to: '/recruitment/manpower',
            icon: BriefcaseBusiness,
          })
        }
        if (item.to === '/kpi') {
          items.push({
            label: 'Team KPIs',
            to: '/kpi/team',
            icon: CheckSquare,
          })
        }
      }
      return items
    }
  }
}

function getRoleDisplay(user: AuthUser): {
  label: string
  variant: NonNullable<BadgeProps['variant']>
} {
  if (user.active_role === 'SUPER_ADMIN' || (user.is_super_admin && !user.active_company_id)) {
    return { label: 'Super Admin', variant: 'default' }
  }
  const map: Record<
    Exclude<UserRole, 'SUPER_ADMIN'>,
    { label: string; variant: NonNullable<BadgeProps['variant']> }
  > = {
    ADMIN: { label: 'Company Admin', variant: 'warning' },
    HC: { label: 'HC', variant: 'success' },
    KARYAWAN: {
      label: user.is_manager ? 'Direct Manager' : 'Employee',
      variant: user.is_manager ? 'secondary' : 'outline',
    },
  }
  return map[user.active_role]
}

function SidebarContent({
  items,
  user,
  footer,
  onNavigate,
  onLogout,
  isLoggingOut,
}: {
  items: ReadonlyArray<AppShellNavItem>
  user: AuthUser | null
  footer?: ReactNode
  onNavigate?: () => void
  onLogout: () => void
  isLoggingOut: boolean
}) {
  const roleBadge = user ? getRoleDisplay(user) : null

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-3 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
          <Building2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-semibold tracking-tight">Nakama HRIS</span>
          <span className="text-xs text-muted-foreground">Enterprise Platform</span>
        </div>
      </div>

      <Separator className="bg-sidebar-border" />

      <nav
        aria-label="Primary"
        className="sidebar-nav-scroll flex-1 overflow-y-auto px-3 py-4"
      >
        <p className="mb-2 px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Workspace Menu
        </p>
        <ul className="flex flex-col gap-1">
          {items.map((item) => {
            const Icon = item.icon

            if (!item.to) {
              return (
                <li key={item.label}>
                  <span
                    aria-disabled="true"
                    className="flex items-center justify-between rounded-md px-3 py-2 text-sm text-muted-foreground/70"
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {item.badge ? (
                      <Badge
                        variant={item.badgeVariant ?? 'outline'}
                        className="px-1.5 py-0 text-[10px]"
                      >
                        {item.badge}
                      </Badge>
                    ) : null}
                  </span>
                </li>
              )
            }

            return (
              <li key={item.label}>
                <NavLink
                  to={item.to}
                  end={navItemNeedsExactMatch(item.to)}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isActive
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                        : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                    )
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge ? (
                    <Badge
                      variant={item.badgeVariant ?? 'outline'}
                      className="px-1.5 py-0 text-[10px]"
                    >
                      {item.badge}
                    </Badge>
                  ) : null}
                </NavLink>
              </li>
            )
          })}
        </ul>
      </nav>

      <Separator className="bg-sidebar-border" />

      <div className="p-4">
        {footer ?? (
          <div className="flex flex-col gap-3 rounded-md border border-sidebar-border bg-card p-3 text-xs">
            {user && roleBadge ? (
              <>
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium text-card-foreground">
                      {user.full_name ?? 'Active Session'}
                    </span>
                    <Badge variant={roleBadge.variant} className="shrink-0 px-2 py-0 text-[10px]">
                      {roleBadge.label}
                    </Badge>
                  </div>
                  <p className="truncate text-muted-foreground" title={user.email}>
                    {user.email}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onLogout}
                  disabled={isLoggingOut}
                  className="w-full justify-center"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  {isLoggingOut ? 'Signing out...' : 'Sign Out'}
                </Button>
              </>
            ) : (
              <>
                <p className="font-medium text-card-foreground">Core Shell</p>
                <p className="text-muted-foreground">
                  Multi-tenant HRIS workspace ready for module integration.
                </p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export interface AppShellProps {
  children?: ReactNode
  navItems?: ReadonlyArray<AppShellNavItem>
  sidebarFooter?: ReactNode
  headerActions?: ReactNode
  workspaceTitle?: string
  workspaceBadge?: string
}

export function AppShell({
  children,
  navItems,
  sidebarFooter,
  headerActions,
  workspaceTitle,
  workspaceBadge,
}: AppShellProps) {
  const { user, logout, switchCompany, isLoggingOut, isSwitchingCompany } = useAuth()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const drawerRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideDrawerRef = useRef(false)

  // pending correction badge on Attendance Monitor — HC / managers only, never plain employees
  const canSeeMonitorPending =
    Boolean(user) && (user?.active_role === 'HC' || user?.is_manager === true)
  const pendingCorrectionsQuery = useAttendanceCorrectionsQuery(
    { status: 'PENDING', limit: 1, offset: 0 },
    canSeeMonitorPending && !navItems,
  )
  const pendingCorrectionCount = pendingCorrectionsQuery.data?.total ?? 0

  const resolvedNavItems = useMemo(() => {
    const base = navItems ?? getRoleNavItems(user)
    if (navItems || pendingCorrectionCount <= 0) {
      return base
    }
    return base.map((item) =>
      item.to === '/attendance/manage'
        ? {
            ...item,
            badge: String(pendingCorrectionCount),
            badgeVariant: 'warning' as const,
          }
        : item,
    )
  }, [navItems, user, pendingCorrectionCount])

  const activeCompany = useMemo(() => {
    if (!user || !user.active_company_id) {
      return null
    }
    return user.companies.find((c) => c.company_id === user.active_company_id) ?? null
  }, [user])

  const resolvedTitle =
    workspaceTitle ??
    (user?.active_role === 'SUPER_ADMIN' || (user?.is_super_admin && !user?.active_company_id)
      ? 'Super Admin Console'
      : activeCompany?.company_name ?? 'Workspace')

  const resolvedBadge =
    workspaceBadge ?? (activeCompany ? activeCompany.company_code : 'Global Tenant')

  const roleBadge = user ? getRoleDisplay(user) : null

  const handleLogout = () => {
    void logout()
  }

  const handleCompanyChange = async (companyId: string) => {
    if (!companyId || companyId === user?.active_company_id) {
      return
    }
    try {
      const updated = await switchCompany(companyId)
      const target = updated.user.companies.find((c) => c.company_id === companyId)
      toast.success('Active company switched', {
        description: target
          ? `${target.company_name} (${target.role})`
          : `Active role: ${updated.user.active_role}`,
      })
    } catch (err) {
      const message =
        err instanceof ApiRequestError ? err.message : 'Unable to switch active company.'
      toast.error('Company switch failed', { description: message })
    }
  }

  useEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) {
      return
    }
    if (mobileMenuOpen && !dialog.open) {
      dialog.showModal()
    } else if (!mobileMenuOpen && dialog.open) {
      dialog.close()
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    const dialog = drawerRef.current
    if (!dialog) {
      return
    }
    const handleClose = () => setMobileMenuOpen(false)
    dialog.addEventListener('close', handleClose)
    return () => dialog.removeEventListener('close', handleClose)
  }, [])

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-md"
      >
        Skip to main content
      </a>

      <div className="flex min-h-dvh">
        {/* desktop sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-sidebar-border lg:block">
          <div className="sticky top-0 h-dvh">
            <SidebarContent
              items={resolvedNavItems}
              user={user}
              footer={sidebarFooter}
              onLogout={handleLogout}
              isLoggingOut={isLoggingOut}
            />
          </div>
        </aside>

        {/* mobile navigation drawer using native modal dialog */}
        <dialog
          ref={drawerRef}
          aria-label="Mobile navigation"
          onPointerDown={(e) => {
            const el = drawerRef.current
            if (!el) return
            const rect = el.getBoundingClientRect()
            pressedOutsideDrawerRef.current =
              e.clientX < rect.left ||
              e.clientX > rect.right ||
              e.clientY < rect.top ||
              e.clientY > rect.bottom
          }}
          onPointerUp={(e) => {
            const el = drawerRef.current
            if (!el) return
            const rect = el.getBoundingClientRect()
            const outside =
              e.clientX < rect.left ||
              e.clientX > rect.right ||
              e.clientY < rect.top ||
              e.clientY > rect.bottom
            if (pressedOutsideDrawerRef.current && outside) {
              setMobileMenuOpen(false)
            }
            pressedOutsideDrawerRef.current = false
          }}
          className="m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-r border-sidebar-border bg-sidebar p-0 text-sidebar-foreground shadow-xl backdrop:bg-background/80 backdrop:backdrop-blur-xs"
        >
          <div className="relative h-full">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close navigation menu"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-3.5 right-3 z-10"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
            <SidebarContent
              items={resolvedNavItems}
              user={user}
              footer={sidebarFooter}
              onNavigate={() => setMobileMenuOpen(false)}
              onLogout={handleLogout}
              isLoggingOut={isLoggingOut}
            />
          </div>
        </dialog>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-border bg-card/85 px-4 backdrop-blur-sm sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Button
                variant="outline"
                size="icon"
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </Button>
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm font-semibold text-foreground">
                  {resolvedTitle}
                </span>
                {resolvedBadge ? (
                  <Badge variant="secondary" className="hidden sm:inline-flex">
                    {resolvedBadge}
                  </Badge>
                ) : null}
              </div>
            </div>

            <div className="flex items-center gap-2.5 sm:gap-3">
              {user && user.companies.length > 1 ? (
                <div className="w-40 sm:w-52">
                  <Select
                    aria-label="Select active company"
                    value={user.active_company_id ?? ''}
                    disabled={isSwitchingCompany}
                    onChange={(e) => {
                      void handleCompanyChange(e.target.value)
                    }}
                    className="h-8 text-xs"
                  >
                    {user.companies.map((company) => (
                      <option key={company.company_id} value={company.company_id}>
                        {company.company_name} ({company.role})
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}

              {user && roleBadge ? (
                <div className="hidden items-center gap-2 md:flex">
                  <span
                    className="max-w-44 truncate text-xs text-muted-foreground"
                    title={user.email}
                  >
                    {user.full_name ?? user.email}
                  </span>
                  <Badge variant={roleBadge.variant}>{roleBadge.label}</Badge>
                </div>
              ) : null}

              {headerActions}
              {user ? <NotificationBell /> : null}
              <LanguageSwitcher />
              <ThemeToggle />

              {user ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  aria-label="Sign out of active session"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden sm:inline">
                    {isLoggingOut ? 'Signing out...' : 'Sign Out'}
                  </span>
                </Button>
              ) : null}
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1 p-4 focus:outline-none sm:p-6">
            <div className="mx-auto w-full max-w-6xl">{children ?? <Outlet />}</div>
          </main>
        </div>
      </div>
    </div>
  )
}
