import {
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Fingerprint,
  Laptop,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  ReceiptText,
  ScrollText,
  Search,
  Settings,
  Target,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router-dom'

import { BrandMark } from '@/components/layout/BrandMark'
import { CommandPalette } from '@/components/layout/CommandPalette'
import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAuth } from '@/features/auth/hooks/useAuth'
import type { AuthUser, UserRole } from '@/features/auth/types/auth.types'
import { getRoleLabelKey, type RoleLabelKey } from '@/features/auth/utils/roleLabel'
import { useSidebarCountsQuery } from '@/features/dashboard/hooks/useDashboard'
import { NotificationBell } from '@/features/notifications/components/NotificationBell'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'

export type ShellNavLabelKey =
  | 'nav.dashboard'
  | 'nav.tenantCompanies'
  | 'nav.organizationMaster'
  | 'nav.companySettings'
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
  | 'nav.offboarding'
  | 'nav.assets'

export interface AppShellNavItem {
  labelKey: ShellNavLabelKey
  to?: string
  icon: typeof LayoutDashboard
  badge?: string
  badgeVariant?: NonNullable<BadgeProps['variant']>
  badgeTooltip?: string
}

export type ShellNavGroupKey =
  | 'sidebar.menu'
  | 'sidebar.groups.overview'
  | 'sidebar.groups.administration'
  | 'sidebar.groups.operations'
  | 'sidebar.groups.talent'
  | 'sidebar.groups.team'
  | 'sidebar.groups.personal'

export interface AppShellNavGroup {
  labelKey: ShellNavGroupKey
  items: ReadonlyArray<AppShellNavItem>
}

// parent paths with sibling child links as separate nav items — exact match only
const EXACT_MATCH_NAV_PATHS = new Set(['/dashboard', '/attendance', '/leaves', '/kpi'])

function navItemNeedsExactMatch(to: string): boolean {
  return EXACT_MATCH_NAV_PATHS.has(to)
}

const SUPER_ADMIN_GROUPS: ReadonlyArray<AppShellNavGroup> = [
  {
    labelKey: 'sidebar.groups.overview',
    items: [
      { labelKey: 'nav.tenantCompanies', to: '/superadmin/companies', icon: Building2 },
    ],
  },
]

// admin is intentionally blocked from payroll menus per rbac boundary
const ADMIN_GROUPS: ReadonlyArray<AppShellNavGroup> = [
  {
    labelKey: 'sidebar.groups.overview',
    items: [{ labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard }],
  },
  {
    labelKey: 'sidebar.groups.administration',
    items: [
      { labelKey: 'nav.organizationMaster', to: '/master-data', icon: ClipboardList },
      { labelKey: 'nav.companySettings', to: '/company-settings', icon: Settings },
      { labelKey: 'nav.employees', to: '/employees', icon: Users },
      { labelKey: 'nav.assets', to: '/assets', icon: Laptop },
      { labelKey: 'nav.auditLogs', to: '/audit-logs', icon: ScrollText },
    ],
  },
]

const HC_GROUPS: ReadonlyArray<AppShellNavGroup> = [
  {
    labelKey: 'sidebar.groups.overview',
    items: [{ labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard }],
  },
  {
    labelKey: 'sidebar.groups.operations',
    items: [
      { labelKey: 'nav.employees', to: '/employees', icon: Users },
      { labelKey: 'nav.assets', to: '/assets', icon: Laptop },
      { labelKey: 'nav.offboarding', to: '/offboarding', icon: UserMinus },
      { labelKey: 'nav.attendanceMonitor', to: '/attendance/manage', icon: ClipboardList },
      { labelKey: 'nav.leaveApprovals', to: '/leaves/approvals', icon: CheckSquare },
      { labelKey: 'nav.payroll', to: '/payroll', icon: Wallet },
    ],
  },
  {
    labelKey: 'sidebar.groups.talent',
    items: [
      { labelKey: 'nav.manpowerRequests', to: '/recruitment/manpower', icon: UserPlus },
      { labelKey: 'nav.recruitment', to: '/recruitment/pipeline', icon: BriefcaseBusiness },
      { labelKey: 'nav.teamKpis', to: '/kpi/team', icon: ListChecks },
    ],
  },
  {
    labelKey: 'sidebar.groups.personal',
    items: [
      { labelKey: 'nav.myAttendance', to: '/attendance', icon: Fingerprint },
      { labelKey: 'nav.leave', to: '/leaves', icon: CalendarClock },
      { labelKey: 'nav.myPayslips', to: '/my-payslips', icon: ReceiptText },
      { labelKey: 'nav.myKpis', to: '/kpi', icon: Target },
      { labelKey: 'nav.myProfile', to: '/profile', icon: UserCheck },
    ],
  },
]

const EMPLOYEE_PERSONAL_ITEMS: ReadonlyArray<AppShellNavItem> = [
  { labelKey: 'nav.myProfile', to: '/profile', icon: UserCheck },
  { labelKey: 'nav.myAttendance', to: '/attendance', icon: Fingerprint },
  { labelKey: 'nav.leave', to: '/leaves', icon: CalendarClock },
  { labelKey: 'nav.myPayslips', to: '/my-payslips', icon: ReceiptText },
  { labelKey: 'nav.myKpis', to: '/kpi', icon: Target },
  { labelKey: 'nav.offboarding', to: '/offboarding', icon: UserMinus },
]

const EMPLOYEE_GROUPS: ReadonlyArray<AppShellNavGroup> = [
  {
    labelKey: 'sidebar.groups.overview',
    items: [{ labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard }],
  },
  {
    labelKey: 'sidebar.groups.personal',
    items: EMPLOYEE_PERSONAL_ITEMS,
  },
]

const MANAGER_GROUPS: ReadonlyArray<AppShellNavGroup> = [
  {
    labelKey: 'sidebar.groups.overview',
    items: [{ labelKey: 'nav.dashboard', to: '/dashboard', icon: LayoutDashboard }],
  },
  {
    labelKey: 'sidebar.groups.team',
    items: [
      { labelKey: 'nav.attendanceMonitor', to: '/attendance/manage', icon: ClipboardList },
      { labelKey: 'nav.teamApprovals', to: '/leaves/approvals', icon: CheckSquare },
      { labelKey: 'nav.manpowerRequests', to: '/recruitment/manpower', icon: UserPlus },
      { labelKey: 'nav.teamKpis', to: '/kpi/team', icon: ListChecks },
    ],
  },
  {
    labelKey: 'sidebar.groups.personal',
    items: EMPLOYEE_PERSONAL_ITEMS,
  },
]

function getRoleNavGroups(user: AuthUser | null): ReadonlyArray<AppShellNavGroup> {
  if (!user) {
    return []
  }
  if (user.active_role === 'SUPER_ADMIN' || (user.is_super_admin && !user.active_company_id)) {
    return SUPER_ADMIN_GROUPS
  }
  switch (user.active_role) {
    case 'ADMIN':
      return ADMIN_GROUPS
    case 'HC':
      return HC_GROUPS
    case 'KARYAWAN':
    default:
      return user.is_manager ? MANAGER_GROUPS : EMPLOYEE_GROUPS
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
    ADMIN: { labelKey: 'roles.admin', variant: 'secondary' },
    HC: { labelKey: 'roles.hc', variant: 'secondary' },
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

function NavItemBadge({
  badge,
  variant,
  tooltip,
  inDialog,
}: {
  badge: string
  variant?: NonNullable<BadgeProps['variant']>
  tooltip?: string
  inDialog: boolean
}) {
  const pill = (
    <Badge
      variant={variant ?? 'outline'}
      title={tooltip}
      aria-label={tooltip}
      className="shrink-0 px-1.5 py-0 text-[10px]"
    >
      {badge}
    </Badge>
  )
  // native <dialog> top layer covers portaled tooltips
  if (!tooltip || inDialog) {
    return pill
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>{pill}</TooltipTrigger>
      <TooltipContent side="right">{tooltip}</TooltipContent>
    </Tooltip>
  )
}

function SidebarContent({
  groups,
  user,
  footer,
  onNavigate,
  onClose,
  onLogout,
  isLoggingOut,
}: {
  groups: ReadonlyArray<AppShellNavGroup>
  user: AuthUser | null
  footer?: ReactNode
  onNavigate?: () => void
  onClose?: () => void
  onLogout: () => void
  isLoggingOut: boolean
}) {
  const { t } = useTranslation('shell')
  const { t: tCommon } = useTranslation('common')
  const roleBadge = user ? getRoleDisplay(user) : null
  const roleLabel = roleBadge ? tCommon(roleBadge.labelKey) : null
  const visibleGroups = groups.filter((group) => group.items.length > 0)

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 px-5">
        <NavLink
          to="/dashboard"
          onClick={onNavigate}
          className="flex min-w-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <BrandMark />
        </NavLink>
        {onClose ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('a11y.closeMenu')}
            onClick={onClose}
            className="shrink-0 pointer-coarse:h-11 pointer-coarse:w-11"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      <Separator className="bg-sidebar-border" />

      <nav aria-label={t('a11y.primaryNav')} className="sidebar-nav-scroll min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-6">
        <div className="flex flex-col gap-4">
          {visibleGroups.map((group) => (
            <div key={group.labelKey}>
              <p className="mb-1.5 px-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t(group.labelKey)}
              </p>
              <ul className="flex flex-col gap-1">
                {group.items.map((item) => {
                  const Icon = item.icon
                  const label = t(item.labelKey)

                  if (!item.to) {
                    return (
                      <li key={item.labelKey}>
                        <span
                          aria-disabled="true"
                          className="flex items-center justify-between gap-2 rounded-md px-3 py-1.5 pointer-coarse:min-h-11 text-sm text-muted-foreground"
                        >
                          <span className="flex min-w-0 flex-1 items-center gap-3">
                            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span className="min-w-0 leading-snug">{label}</span>
                          </span>
                          {item.badge ? (
                            <NavItemBadge
                              badge={item.badge}
                              variant={item.badgeVariant}
                              tooltip={item.badgeTooltip}
                              inDialog={Boolean(onClose)}
                            />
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
                        className={({ isActive }) =>
                          cn(
                            'flex items-center justify-between gap-2 rounded-md px-3 py-1.5 pointer-coarse:min-h-11 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
                          <NavItemBadge
                            badge={item.badge}
                            variant={item.badgeVariant}
                            tooltip={item.badgeTooltip}
                            inDialog={Boolean(onClose)}
                          />
                        ) : null}
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      <Separator className="bg-sidebar-border" />

      <div className="shrink-0 p-4">
        {onClose ? (
          <div className="mb-3 flex items-center justify-between gap-2 sm:hidden">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        ) : null}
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
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  const drawerId = useId()
  const drawerRef = useRef<HTMLDialogElement>(null)
  const pressedOutsideDrawerRef = useRef(false)

  const sidebarCountsQuery = useSidebarCountsQuery(!navItems)
  const sidebarCounts = sidebarCountsQuery.data

  const resolvedNavGroups = useMemo(() => {
    const base: ReadonlyArray<AppShellNavGroup> = navItems
      ? [{ labelKey: 'sidebar.menu', items: navItems }]
      : getRoleNavGroups(user)
    if (navItems || !sidebarCounts) {
      return base
    }
    const badgeByPath: Record<
      string,
      {
        count: number
        variant: NonNullable<BadgeProps['variant']>
        tooltipKey:
          | 'sidebar.badges.pendingCorrections'
          | 'sidebar.badges.pendingLeaveApprovals'
          | 'sidebar.badges.pendingManpowerRequests'
          | 'sidebar.badges.pendingTeamKpiReviews'
          | 'sidebar.badges.pendingMyKpiActuals'
          | 'sidebar.badges.appliedApplicants'
          | 'sidebar.badges.pendingOffboardingRequests'
      }
    > = {
      '/offboarding': {
        count: sidebarCounts.pending_offboarding_requests,
        variant: 'warning',
        tooltipKey: 'sidebar.badges.pendingOffboardingRequests',
      },
      '/attendance/manage': {
        count: sidebarCounts.pending_corrections,
        variant: 'warning',
        tooltipKey: 'sidebar.badges.pendingCorrections',
      },
      '/leaves/approvals': {
        count: sidebarCounts.pending_leave_approvals,
        variant: 'warning',
        tooltipKey: 'sidebar.badges.pendingLeaveApprovals',
      },
      '/recruitment/manpower': {
        count: sidebarCounts.pending_manpower_requests,
        variant: 'warning',
        tooltipKey: 'sidebar.badges.pendingManpowerRequests',
      },
      '/kpi/team': {
        count: sidebarCounts.pending_team_kpi_reviews,
        variant: 'warning',
        tooltipKey: 'sidebar.badges.pendingTeamKpiReviews',
      },
      '/kpi': {
        count: sidebarCounts.pending_my_kpi_actuals,
        variant: 'warning',
        tooltipKey: 'sidebar.badges.pendingMyKpiActuals',
      },
      '/recruitment/pipeline': {
        count: sidebarCounts.applied_applicants,
        variant: 'secondary',
        tooltipKey: 'sidebar.badges.appliedApplicants',
      },
    }
    return base.map((group) => ({
      ...group,
      items: group.items.map((item) => {
        const entry = item.to ? badgeByPath[item.to] : undefined
        if (!entry || entry.count <= 0) {
          return item
        }
        return {
          ...item,
          badge: String(entry.count),
          badgeVariant: entry.variant,
          badgeTooltip: t(entry.tooltipKey, { count: entry.count }),
        }
      }),
    }))
  }, [navItems, user, sidebarCounts, t])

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
        className="h-9 pointer-coarse:h-11 text-xs"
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
              groups={resolvedNavGroups}
              user={user}
              footer={sidebarFooter}
              onLogout={handleLogout}
              isLoggingOut={isLoggingOut}
            />
          </div>
        </aside>

        {/* mobile navigation drawer using native modal dialog */}
        <dialog
          id={drawerId}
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
          className="m-0 h-dvh max-h-dvh w-72 max-w-[85vw] border-r border-sidebar-border bg-sidebar p-0 text-sidebar-foreground backdrop:bg-scrim open:animate-in open:fade-in-0 open:slide-in-from-left-4 duration-150 ease-out"
        >
          <SidebarContent
            groups={resolvedNavGroups}
            user={user}
            footer={sidebarFooter}
            onNavigate={() => setMobileMenuOpen(false)}
            onClose={() => setMobileMenuOpen(false)}
            onLogout={handleLogout}
            isLoggingOut={isLoggingOut}
          />
        </dialog>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-border bg-card">
            <div className="flex h-16 items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={t('a11y.openMenu')}
                  aria-expanded={mobileMenuOpen}
                  aria-controls={drawerId}
                  onClick={() => setMobileMenuOpen(true)}
                  className="shrink-0 lg:hidden"
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </Button>
                <div className="flex min-w-0 items-center gap-2">
                  <BrandMark compact className="shrink-0 lg:hidden" />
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
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-label={t('commandPalette.triggerAria', {
                    shortcut: t('commandPalette.shortcutHint'),
                  })}
                  onClick={() => setCommandPaletteOpen(true)}
                  className="h-9 w-9 p-0 text-muted-foreground sm:w-auto sm:gap-2 sm:px-2.5"
                >
                  <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="hidden text-xs font-normal sm:inline">
                    {t('commandPalette.trigger')}
                  </span>
                  <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground md:inline-block">
                    {t('commandPalette.shortcutHint')}
                  </kbd>
                </Button>

                {showCompanySwitcher ? (
                  <div className="hidden w-40 sm:block sm:w-52">{renderCompanySelect()}</div>
                ) : null}

                {headerActions}
                {user ? <NotificationBell /> : null}
                <div className="hidden items-center gap-3 sm:flex">
                  <LanguageSwitcher />
                  <ThemeToggle />
                </div>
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

      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        navGroups={resolvedNavGroups}
        user={user}
      />
    </div>
  )
}
