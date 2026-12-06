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
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router-dom'

import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { useAttendanceCorrectionsQuery } from '@/features/attendance/hooks/useAttendance'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { AuthUser, UserRole } from '@/features/auth/types/auth.types'
import { getRoleLabelKey, type RoleLabelKey } from '@/features/auth/utils/roleLabel'
import { NotificationBell } from '@/features/notifications/components/NotificationBell'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'

export type ShellNavLabelKey =
  | 'nav.dashboard'
  | 'nav.tenantCompanies'
  | 'nav.organizationMaster'
  | 'nav.employees'
  | 'nav.auditLogs'
  | 'nav.myProfile'
  | 'nav.attendance'
  | 'nav.attendanceMonitor'
  | 'nav.leave'
  | 'nav.leaveApprovals'
  | 'nav.payroll'
  | 'nav.myPayslips'
  | 'nav.manpowerRequests'
  | 'nav.recruitment'
  | 'nav.myKpis'
  | 'nav.teamKpis'
  | 'nav.myAttendance'
  | 'nav.kpi'
  | 'nav.teamApprovals'

export interface AppShellNavItem {
  labelKey: ShellNavLabelKey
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
  { labelKey: 'nav.dashboard', to: '/', icon: LayoutDashboard },
  { labelKey: 'nav.tenantCompanies', to: '/superadmin/companies', icon: Building2 },
]

// admin is intentionally blocked from payroll menus per rbac boundary
const ADMIN_NAV: ReadonlyArray<AppShellNavItem> = [
  { labelKey: 'nav.dashboard', to: '/', icon: LayoutDashboard },
  { labelKey: 'nav.organizationMaster', to: '/master-data', icon: ClipboardList },
  { labelKey: 'nav.employees', to: '/employees', icon: Users },
  { labelKey: 'nav.auditLogs', to: '/audit-logs', icon: ScrollText },
  { labelKey: 'nav.myProfile', to: '/profile', icon: UserCheck },
]

const HC_NAV: ReadonlyArray<AppShellNavItem> = [
  { labelKey: 'nav.dashboard', to: '/', icon: LayoutDashboard },
  { labelKey: 'nav.employees', to: '/employees', icon: Users },
  { labelKey: 'nav.attendance', to: '/attendance', icon: Fingerprint },
  { labelKey: 'nav.attendanceMonitor', to: '/attendance/manage', icon: ClipboardList },
  { labelKey: 'nav.leave', to: '/leaves', icon: CalendarClock },
  { labelKey: 'nav.leaveApprovals', to: '/leaves/approvals', icon: CheckSquare },
  { labelKey: 'nav.payroll', to: '/payroll', icon: Wallet },
  { labelKey: 'nav.myPayslips', to: '/my-payslips', icon: ReceiptText },
  { labelKey: 'nav.manpowerRequests', to: '/recruitment/manpower', icon: UserPlus },
  { labelKey: 'nav.recruitment', to: '/recruitment/pipeline', icon: BriefcaseBusiness },
  { labelKey: 'nav.myKpis', to: '/kpi', icon: Target },
  { labelKey: 'nav.teamKpis', to: '/kpi/team', icon: CheckSquare },
  { labelKey: 'nav.myProfile', to: '/profile', icon: UserCheck },
]

const EMPLOYEE_NAV: ReadonlyArray<AppShellNavItem> = [
  { labelKey: 'nav.dashboard', to: '/', icon: LayoutDashboard },
  { labelKey: 'nav.myProfile', to: '/profile', icon: UserCheck },
  { labelKey: 'nav.myAttendance', to: '/attendance', icon: Fingerprint },
  { labelKey: 'nav.leave', to: '/leaves', icon: CalendarClock },
  { labelKey: 'nav.myPayslips', to: '/my-payslips', icon: ReceiptText },
  { labelKey: 'nav.kpi', to: '/kpi', icon: Target },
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
            labelKey: 'nav.attendanceMonitor',
            to: '/attendance/manage',
            icon: ClipboardList,
          })
        }
        if (item.to === '/leaves') {
          items.push({
            labelKey: 'nav.teamApprovals',
            to: '/leaves/approvals',
            icon: CheckSquare,
          })
          items.push({
            labelKey: 'nav.manpowerRequests',
            to: '/recruitment/manpower',
            icon: BriefcaseBusiness,
          })
        }
        if (item.to === '/kpi') {
          items.push({
            labelKey: 'nav.teamKpis',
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
  labelKey: RoleLabelKey
  variant: NonNullable<BadgeProps['variant']>
} {
  if (user.active_role === 'SUPER_ADMIN' || (user.is_super_admin && !user.active_company_id)) {
    return { labelKey: 'roles.superAdmin', variant: 'default' }
  }
  const map: Record<
    Exclude<UserRole, 'SUPER_ADMIN'>,
    { labelKey: RoleLabelKey; variant: NonNullable<BadgeProps['variant']> }
  > = {
    ADMIN: { labelKey: 'roles.admin', variant: 'warning' },
    HC: { labelKey: 'roles.hc', variant: 'success' },
    KARYAWAN: {
      labelKey: user.is_manager ? 'roles.manager' : 'roles.employee',
      variant: user.is_manager ? 'secondary' : 'outline',
    },
  }
  return map[user.active_role]
}

function CompanySelect({
  user,
  disabled,
  ariaLabel,
  className,
  onChange,
  roleName,
}: {
  user: AuthUser
  disabled: boolean
  ariaLabel: string
  className?: string
  onChange: (companyId: string) => void
  roleName: (role: UserRole) => string
}) {
  return (
    <Select
      aria-label={ariaLabel}
      value={user.active_company_id ?? ''}
      disabled={disabled}
      onChange={(event) => {
        onChange(event.target.value)
      }}
      className={className}
    >
      {user.companies.map((company) => (
        <option key={company.company_id} value={company.company_id}>
          {company.company_name} ({roleName(company.role)})
        </option>
      ))}
    </Select>
  )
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
  const { t } = useTranslation('shell')
  const { t: tCommon } = useTranslation('common')
  const roleBadge = user ? getRoleDisplay(user) : null
  const roleLabel = roleBadge ? tCommon(roleBadge.labelKey) : null

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-3 px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
          <Building2 className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-semibold tracking-tight">Nakama HRIS</span>
          <span className="truncate text-xs text-muted-foreground">{t('brand.tagline')}</span>
        </div>
      </div>

      <Separator className="bg-sidebar-border" />

      <nav aria-label={t('a11y.primaryNav')} className="sidebar-nav-scroll flex-1 overflow-y-auto px-3 py-4">
        <p className="mb-2 px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {t('sidebar.menu')}
        </p>
        <ul className="flex flex-col gap-1">
          {items.map((item) => {
            const Icon = item.icon
            const label = t(item.labelKey)

            if (!item.to) {
              return (
                <li key={item.labelKey}>
                  <span
                    aria-disabled="true"
                    className="flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm text-muted-foreground/70"
                  >
                    <span className="flex min-w-0 flex-1 items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 leading-snug" title={label}>
                        {label}
                      </span>
                    </span>
                    {item.badge ? (
                      <Badge
                        variant={item.badgeVariant ?? 'outline'}
                        className="shrink-0 px-1.5 py-0 text-[10px]"
                      >
                        {item.badge}
                      </Badge>
                    ) : null}
                  </span>
                </li>
              )
            }

            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={navItemNeedsExactMatch(item.to)}
                  onClick={onNavigate}
                  title={label}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center justify-between gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      isActive
                        ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                        : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                    )
                  }
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 leading-snug">{label}</span>
                  </span>
                  {item.badge ? (
                    <Badge
                      variant={item.badgeVariant ?? 'outline'}
                      className="shrink-0 px-1.5 py-0 text-[10px]"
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
            {user && roleBadge && roleLabel ? (
              <>
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="min-w-0 truncate font-medium text-card-foreground">
                      {user.full_name ?? t('sidebar.activeSession')}
                    </span>
                    <Badge
                      variant={roleBadge.variant}
                      className="shrink-0 px-2 py-0 text-[10px] whitespace-normal text-center leading-tight"
                    >
                      {roleLabel}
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
                  {isLoggingOut ? t('actions.signingOut') : t('actions.signOut')}
                </Button>
              </>
            ) : (
              <>
                <p className="font-medium text-card-foreground">{t('sidebar.coreTitle')}</p>
                <p className="text-muted-foreground">{t('sidebar.coreDescription')}</p>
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
  const { t } = useTranslation('shell')
  const { t: tCommon } = useTranslation('common')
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
    return user.companies.find((company) => company.company_id === user.active_company_id) ?? null
  }, [user])

  const isGlobalSuperAdmin =
    user?.active_role === 'SUPER_ADMIN' ||
    Boolean(user?.is_super_admin && !user?.active_company_id)

  const resolvedTitle =
    workspaceTitle ??
    (isGlobalSuperAdmin
      ? t('header.superAdminConsole')
      : (activeCompany?.company_name ?? t('header.workspace')))

  const resolvedBadge =
    workspaceBadge ?? (activeCompany ? activeCompany.company_code : t('header.globalTenant'))

  const roleBadge = user ? getRoleDisplay(user) : null
  const roleLabel = roleBadge ? tCommon(roleBadge.labelKey) : null
  const showCompanySwitcher = Boolean(user && user.companies.length > 1)

  const handleLogout = () => {
    void logout()
  }

  const handleCompanyChange = async (companyId: string) => {
    if (!companyId || companyId === user?.active_company_id || !user) {
      return
    }
    try {
      const updated = await switchCompany(companyId)
      const target = updated.user.companies.find((company) => company.company_id === companyId)
      notify.success('shell:company.switched', {
        description: target ? 'shell:company.switchedDetail' : 'shell:company.activeRole',
        descriptionValues: target
          ? {
              company: target.company_name,
              role: tCommon(getRoleLabelKey(target.role)),
            }
          : {
              role: tCommon(
                getRoleLabelKey(updated.user.active_role, updated.user.is_manager),
              ),
            },
      })
    } catch (err) {
      notify.error('shell:company.switchFailed', { error: err })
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

  const renderCompanySelect = () =>
    showCompanySwitcher && user ? (
      <CompanySelect
        user={user}
        disabled={isSwitchingCompany}
        ariaLabel={t('a11y.selectCompany')}
        onChange={(companyId) => {
          void handleCompanyChange(companyId)
        }}
        roleName={(role) => tCommon(getRoleLabelKey(role))}
        className="h-8 text-xs"
      />
    ) : null

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-md"
      >
        {t('a11y.skipToContent')}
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
          aria-label={t('a11y.mobileNav')}
          onPointerDown={(event) => {
            const el = drawerRef.current
            if (!el) return
            const rect = el.getBoundingClientRect()
            pressedOutsideDrawerRef.current =
              event.clientX < rect.left ||
              event.clientX > rect.right ||
              event.clientY < rect.top ||
              event.clientY > rect.bottom
          }}
          onPointerUp={(event) => {
            const el = drawerRef.current
            if (!el) return
            const rect = el.getBoundingClientRect()
            const outside =
              event.clientX < rect.left ||
              event.clientX > rect.right ||
              event.clientY < rect.top ||
              event.clientY > rect.bottom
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
              aria-label={t('a11y.closeMenu')}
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
          <header className="sticky top-0 z-30 border-b border-border bg-card/85 backdrop-blur-sm">
            <div className="flex h-16 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t('a11y.openMenu')}
                  aria-expanded={mobileMenuOpen}
                  onClick={() => setMobileMenuOpen(true)}
                  className="shrink-0 lg:hidden"
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </Button>
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {resolvedTitle}
                  </span>
                  {resolvedBadge ? (
                    <Badge variant="secondary" className="hidden shrink-0 sm:inline-flex">
                      {resolvedBadge}
                    </Badge>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
                {showCompanySwitcher ? (
                  <div className="hidden w-40 sm:block sm:w-52">{renderCompanySelect()}</div>
                ) : null}

                {user && roleBadge && roleLabel ? (
                  <div className="hidden items-center gap-2 md:flex">
                    <span
                      className="max-w-44 truncate text-xs text-muted-foreground"
                      title={user.email}
                    >
                      {user.full_name ?? user.email}
                    </span>
                    <Badge variant={roleBadge.variant} className="whitespace-nowrap">
                      {roleLabel}
                    </Badge>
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
                    aria-label={t('a11y.signOut')}
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    <span className="hidden sm:inline">
                      {isLoggingOut ? t('actions.signingOut') : t('actions.signOut')}
                    </span>
                  </Button>
                ) : null}
              </div>
            </div>

            {showCompanySwitcher ? (
              <div className="border-t border-border px-3 pb-2 sm:hidden">{renderCompanySelect()}</div>
            ) : null}
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1 p-4 focus:outline-none sm:p-6">
            <div className="mx-auto w-full max-w-6xl">{children ?? <Outlet />}</div>
          </main>
        </div>
      </div>
    </div>
  )
}
