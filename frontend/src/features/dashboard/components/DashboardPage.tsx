import {
  AlertCircle,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Fingerprint,
  ReceiptText,
  RefreshCw,
  ScrollText,
  Target,
  Users,
  Wallet,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate } from 'react-router-dom'

import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { AnnouncementsWidget } from '@/features/announcements/components/AnnouncementsWidget'
import { ExpiringContractsWidget } from '@/features/employees/components/ExpiringContractsWidget'
import { OnboardingProgressWidget } from '@/features/employees/components/OnboardingProgressWidget'
import { toWibDateInputValue } from '@/features/attendance/components/attendanceUtils'
import {
  getAuditActionLabel,
  getAuditEntityLabel,
} from '@/features/audit-logs/components/auditLabels'
import { useAuth } from '@/features/auth/hooks/useAuth'
import {
  AttendanceTrendChart,
  DepartmentBreakdownChart,
  PayrollTrendChart,
  PersonalMonthlyAttendanceChart,
  RecruitmentFunnelChart,
} from '@/features/dashboard/components/DashboardCharts'
import {
  attendanceCorrectionsHref,
  attendanceRecapHref,
  employeesHref,
  kpiHref,
  manpowerHref,
  masterDataHref,
  payrollHref,
  pipelineHref,
} from '@/features/dashboard/components/dashboardDrilldown'
import { getAttendanceStatusLabel } from '@/features/dashboard/components/dashboardLabels'
import {
  DashboardMiniLink,
  DashboardStatCard,
} from '@/features/dashboard/components/DashboardStatCard'
import { ExportReportsPanel } from '@/features/dashboard/components/ExportReportsPanel'
import { useDashboardSummaryQuery } from '@/features/dashboard/hooks/useDashboard'
import { useDrilldownLink } from '@/features/dashboard/hooks/useDrilldownLink'
import type { DashboardSummary } from '@/features/dashboard/types/dashboard.types'
import { getKpiCategoryLabel } from '@/features/kpi/components/kpiUtils'
import { formatDateTime, formatMonthYear, formatTime } from '@/lib/format'
import { formatIDR } from '@/lib/money'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'

function getAttendanceBadgeVariant(
  status: string | null | undefined,
): NonNullable<BadgeProps['variant']> {
  switch (status) {
    case 'PRESENT':
      return 'success'
    case 'LATE':
      return 'warning'
    case 'ALPHA':
      return 'destructive'
    case 'LEAVE':
    case 'SICK':
      return 'secondary'
    default:
      return 'outline'
  }
}

function DashboardLoadingState({ isAdmin }: { isAdmin: boolean }) {
  const statCards = isAdmin ? [1, 2, 3] : [1, 2, 3, 4]
  const actionPills = isAdmin ? [1, 2, 3] : [1, 2, 3, 4]

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        {actionPills.map((item) => (
          <Skeleton key={item} className="h-8 w-32 rounded-md" />
        ))}
      </div>
      <div className={cn('grid gap-4 sm:grid-cols-2', isAdmin ? 'lg:grid-cols-3' : 'lg:grid-cols-4')}>
        {statCards.map((item) => (
          <Card key={item}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-28" />
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-3.5 w-36" />
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <Skeleton className="h-5 w-44" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-72 w-full" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-40" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-72 w-full" />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

/** whole row is the link; the "Review" pill is visual only so anchors never nest */
function ManagerQueueRow({
  href,
  title,
  description,
  actionLabel,
  badge,
}: {
  href: string | null
  title: string
  description: string
  actionLabel: string
  badge?: ReactNode
}) {
  const content = (
    <>
      <div>
        <p className="text-sm font-medium text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <div className="flex items-center gap-3">
        {badge}
        {href ? (
          <span className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1')}>
            {actionLabel}
            <ChevronRight
              className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        ) : null}
      </div>
    </>
  )
  const rowClassName = 'flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1'

  if (!href) {
    return <div className={rowClassName}>{content}</div>
  }
  return (
    <Link
      to={href}
      className={cn(
        rowClassName,
        'group -mx-2 rounded-md px-2 transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
      )}
    >
      {content}
    </Link>
  )
}

function EmployeeDashboardSection({ summary }: { summary: DashboardSummary }) {
  const { t } = useTranslation('dashboard')
  const { t: tKpi } = useTranslation('kpi')
  const stats = summary.personal_stats
  const navigate = useNavigate()
  const linkIf = useDrilldownLink()
  const myAttendanceHref = linkIf('/attendance')

  if (!stats) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
          <Users className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">{t('employee.noProfileTitle')}</p>
            <p className="max-w-md text-xs text-muted-foreground">
              {t('employee.noProfileDescription')}
            </p>
          </div>
          <Link to="/profile" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
            {t('employee.openProfile')}
          </Link>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        <Link to="/attendance" className={buttonVariants({ variant: 'default', size: 'sm' })}>
          <Fingerprint className="h-4 w-4" aria-hidden="true" />
          {stats.today_clock_in
            ? t('employee.actions.viewAttendance')
            : t('employee.actions.clockInNow')}
        </Link>
        <Link to="/leaves" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <CalendarClock className="h-4 w-4" aria-hidden="true" />
          {t('employee.actions.requestLeave')}
        </Link>
        <Link to="/my-payslips" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <ReceiptText className="h-4 w-4" aria-hidden="true" />
          {t('employee.actions.myPayslips')}
        </Link>
        <Link to="/kpi" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <Target className="h-4 w-4" aria-hidden="true" />
          {t('employee.actions.myKpis')}
        </Link>
        {stats.is_manager ? (
          <>
            <Link
              to="/leaves/approvals"
              className={buttonVariants({ variant: 'secondary', size: 'sm' })}
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              {t('employee.actions.reviewTeamLeave')}
            </Link>
            <Link
              to="/attendance/manage"
              className={buttonVariants({ variant: 'secondary', size: 'sm' })}
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              {t('employee.actions.teamAttendance')}
            </Link>
          </>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardStatCard
          title={t('employee.today.title')}
          icon={Fingerprint}
          href={myAttendanceHref}
          linkHint={t('employee.today.linkHint')}
        >
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {stats.today_clock_in
                ? formatTime(stats.today_clock_in, { includeZone: true })
                : t('employee.today.notClockedInTime')}
            </p>
            <Badge variant={getAttendanceBadgeVariant(stats.today_status)}>
              {stats.today_status
                ? getAttendanceStatusLabel(t, stats.today_status)
                : t('attendanceStatus.notClockedIn')}
            </Badge>
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t('employee.today.clockTimes', {
              clockIn: formatTime(stats.today_clock_in, { includeZone: true }),
              clockOut: formatTime(stats.today_clock_out, { includeZone: true }),
            })}
          </p>
        </DashboardStatCard>

        <DashboardStatCard
          title={t('employee.recap.title')}
          icon={CheckCircle2}
          href={myAttendanceHref}
          linkHint={t('employee.recap.linkHint')}
        >
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {stats.present_this_month + stats.late_this_month}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {t('employee.recap.attended')}
            </span>
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t('employee.recap.present', { count: stats.present_this_month })} ·{' '}
            {t('employee.recap.late', { count: stats.late_this_month })} ·{' '}
            <span className={cn(stats.alpha_this_month > 0 && 'font-medium text-destructive-text')}>
              {t('employee.recap.alpha', { count: stats.alpha_this_month })}
            </span>
          </p>
        </DashboardStatCard>

        <DashboardStatCard
          title={t('employee.leave.title')}
          icon={CalendarClock}
          href={linkIf('/leaves')}
          linkHint={t('employee.leave.linkHint')}
        >
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {stats.remaining_leave_days}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {t('employee.leave.daysLeft', { count: stats.remaining_leave_days })}
            </span>
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {t('employee.leave.daysUsed', { count: stats.used_leave_days })}
          </p>
        </DashboardStatCard>

        <DashboardStatCard
          title={t('employee.kpi.title')}
          icon={Target}
          href={linkIf(kpiHref(stats.latest_kpi_quarter, stats.latest_kpi_year))}
          linkHint={t('employee.kpi.linkHint')}
        >
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {stats.latest_kpi_score !== null ? stats.latest_kpi_score.toFixed(1) : '—'}
            {stats.latest_kpi_score !== null ? (
              <span className="ml-1 text-xs font-normal text-muted-foreground">/ 100</span>
            ) : null}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {stats.latest_kpi_quarter && stats.latest_kpi_year
              ? t('employee.kpi.period', {
                  quarter: stats.latest_kpi_quarter,
                  year: stats.latest_kpi_year,
                  category: getKpiCategoryLabel(tKpi, stats.latest_kpi_category),
                })
              : t('employee.kpi.empty')}
          </p>
        </DashboardStatCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <PersonalMonthlyAttendanceChart
          present={stats.present_this_month}
          late={stats.late_this_month}
          alpha={stats.alpha_this_month}
          onSelect={myAttendanceHref ? () => navigate(myAttendanceHref) : undefined}
          emptyAction={
            myAttendanceHref
              ? { label: t('charts.emptyActions.clockInNow'), href: myAttendanceHref }
              : undefined
          }
        />

        {stats.is_manager ? (
          <Card>
            <CardHeader>
              <CardTitle as="h2" className="text-base">{t('employee.managerQueue.title')}</CardTitle>
              <CardDescription>
                {t('employee.managerQueue.description', { count: stats.direct_reports_count })}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col divide-y divide-border">
              <ManagerQueueRow
                href={linkIf('/leaves/approvals')}
                title={t('employee.managerQueue.leaves.title')}
                description={t('employee.managerQueue.leaves.description')}
                actionLabel={t('employee.managerQueue.review')}
                badge={
                  <Badge variant={stats.pending_team_leaves > 0 ? 'warning' : 'secondary'}>
                    {stats.pending_team_leaves}
                  </Badge>
                }
              />
              <ManagerQueueRow
                href={linkIf(attendanceCorrectionsHref())}
                title={t('employee.managerQueue.corrections.title')}
                description={t('employee.managerQueue.corrections.description')}
                actionLabel={t('employee.managerQueue.review')}
                badge={
                  <Badge variant={stats.pending_team_corrections > 0 ? 'warning' : 'secondary'}>
                    {stats.pending_team_corrections}
                  </Badge>
                }
              />
              <ManagerQueueRow
                href={linkIf('/kpi/team')}
                title={t('employee.managerQueue.kpi.title')}
                description={t('employee.managerQueue.kpi.description')}
                actionLabel={t('employee.managerQueue.openKpis')}
              />
            </CardContent>
          </Card>
        ) : (
          <QuickWorkspaceShortcutsCard />
        )}
      </div>

      {stats.is_manager ? <QuickWorkspaceShortcutsCard columns={4} /> : null}
    </div>
  )
}

function QuickWorkspaceShortcutsCard({ columns = 2 }: { columns?: 2 | 4 }) {
  const { t } = useTranslation('dashboard')
  const shortcutClass =
    'flex flex-col gap-1 rounded-md p-3 transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="text-base">{t('employee.shortcuts.title')}</CardTitle>
      </CardHeader>
      <CardContent
        className={cn(
          'grid gap-2',
          columns === 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2',
        )}
      >
        <Link to="/profile" className={shortcutClass}>
          <span className="text-sm font-medium text-foreground">
            {t('employee.shortcuts.face.title')}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('employee.shortcuts.face.description')}
          </span>
        </Link>
        <Link to="/my-payslips" className={shortcutClass}>
          <span className="text-sm font-medium text-foreground">
            {t('employee.shortcuts.payslips.title')}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('employee.shortcuts.payslips.description')}
          </span>
        </Link>
        <Link to="/leaves" className={shortcutClass}>
          <span className="text-sm font-medium text-foreground">
            {t('employee.shortcuts.leave.title')}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('employee.shortcuts.leave.description')}
          </span>
        </Link>
        <Link to="/kpi" className={shortcutClass}>
          <span className="text-sm font-medium text-foreground">
            {t('employee.shortcuts.kpi.title')}
          </span>
          <span className="text-xs text-muted-foreground">
            {t('employee.shortcuts.kpi.description')}
          </span>
        </Link>
      </CardContent>
    </Card>
  )
}

function OrgDashboardSection({
  summary,
  isHC,
  days,
  onDaysChange,
}: {
  summary: DashboardSummary
  isHC: boolean
  days: number
  onDaysChange: (nextDays: number) => void
}) {
  const { t } = useTranslation('dashboard')
  const { t: tAudit } = useTranslation('audit')
  const org = summary.org_stats
  const latestPayroll =
    summary.payroll_trend && summary.payroll_trend.length > 0
      ? summary.payroll_trend[summary.payroll_trend.length - 1]
      : null
  const navigate = useNavigate()
  const linkIf = useDrilldownLink()
  const today = toWibDateInputValue()

  const canOpenEmployees = linkIf('/employees') !== null
  const canOpenAttendanceRecap = linkIf('/attendance/manage') !== null
  const canOpenPipeline = linkIf('/recruitment/pipeline') !== null
  const canOpenPayroll = linkIf('/payroll') !== null

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        {isHC ? (
          <>
            <Link to="/payroll" className={buttonVariants({ variant: 'default', size: 'sm' })}>
              <Wallet className="h-4 w-4" aria-hidden="true" />
              {t('org.actions.processPayroll')}
            </Link>
            <Link
              to="/leaves/approvals"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              {t('org.actions.reviewLeave')}
            </Link>
            <Link
              to="/recruitment/pipeline"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <BriefcaseBusiness className="h-4 w-4" aria-hidden="true" />
              {t('org.actions.recruitmentPipeline')}
            </Link>
            <Link
              to="/attendance"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
              {t('org.actions.myClockIn')}
            </Link>
          </>
        ) : (
          <>
            <Link to="/employees" className={buttonVariants({ variant: 'default', size: 'sm' })}>
              <Users className="h-4 w-4" aria-hidden="true" />
              {t('org.actions.viewEmployees')}
            </Link>
            <Link to="/master-data" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              <Building2 className="h-4 w-4" aria-hidden="true" />
              {t('org.actions.organizationMaster')}
            </Link>
            <Link to="/audit-logs" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              <ScrollText className="h-4 w-4" aria-hidden="true" />
              {t('org.actions.auditLogs')}
            </Link>
          </>
        )}
      </div>

      <div className={cn('grid gap-4 sm:grid-cols-2', isHC ? 'lg:grid-cols-4' : 'lg:grid-cols-3')}>
        <DashboardStatCard
          title={t('org.workforce.title')}
          icon={Users}
          href={linkIf(employeesHref({ status: 'ACTIVE' }))}
          linkHint={t('org.workforce.linkHint')}
        >
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {org?.active_employees ?? 0}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {t('org.workforce.totalOf', { count: org?.total_employees ?? 0 })}
            </span>
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            <DashboardMiniLink
              href={linkIf(masterDataHref('org'))}
              linkHint={t('org.workforce.departmentsHint')}
            >
              {t('org.workforce.departments', { count: org?.total_departments ?? 0 })}
            </DashboardMiniLink>{' '}
            ·{' '}
            <DashboardMiniLink
              href={linkIf(masterDataHref('branches'))}
              linkHint={t('org.workforce.branchesHint')}
            >
              {t('org.workforce.branches', { count: org?.total_branches ?? 0 })}
            </DashboardMiniLink>
          </p>
        </DashboardStatCard>

        <DashboardStatCard
          title={t('org.today.title')}
          icon={Fingerprint}
          href={linkIf(attendanceRecapHref({ from: today, to: today }))}
          linkHint={t('org.today.linkHint')}
        >
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {(org?.present_today ?? 0) + (org?.late_today ?? 0)}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              {t('org.today.clockedIn')}
            </span>
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            <DashboardMiniLink
              href={linkIf(attendanceRecapHref({ from: today, to: today, status: 'PRESENT' }))}
              linkHint={t('org.today.presentHint')}
            >
              {t('org.today.present', { count: org?.present_today ?? 0 })}
            </DashboardMiniLink>{' '}
            ·{' '}
            <DashboardMiniLink
              href={linkIf(attendanceRecapHref({ from: today, to: today, status: 'LATE' }))}
              linkHint={t('org.today.lateHint')}
            >
              {t('org.today.late', { count: org?.late_today ?? 0 })}
            </DashboardMiniLink>{' '}
            ·{' '}
            <span className={cn((org?.alpha_today ?? 0) > 0 && 'font-medium text-destructive-text')}>
              <DashboardMiniLink
                href={linkIf(attendanceRecapHref({ from: today, to: today, status: 'ALPHA' }))}
                linkHint={t('org.today.alphaHint')}
              >
                {t('org.today.alpha', { count: org?.alpha_today ?? 0 })}
              </DashboardMiniLink>
            </span>
          </p>
        </DashboardStatCard>

        {isHC ? (
          /* total spans three queues, so only the per-queue mini-stats link */
          <DashboardStatCard title={t('org.approvals.title')} icon={ClipboardCheck}>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {(org?.pending_leave_approvals ?? 0) +
                (org?.pending_corrections ?? 0) +
                (org?.pending_manpower_requests ?? 0)}
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              <DashboardMiniLink
                href={linkIf('/leaves/approvals')}
                linkHint={t('org.approvals.leavesHint')}
              >
                {t('org.approvals.leaves', { count: org?.pending_leave_approvals ?? 0 })}
              </DashboardMiniLink>{' '}
              ·{' '}
              <DashboardMiniLink
                href={linkIf(attendanceCorrectionsHref())}
                linkHint={t('org.approvals.correctionsHint')}
              >
                {t('org.approvals.corrections', { count: org?.pending_corrections ?? 0 })}
              </DashboardMiniLink>{' '}
              ·{' '}
              <DashboardMiniLink
                href={linkIf(manpowerHref('PENDING'))}
                linkHint={t('org.approvals.manpowerHint')}
              >
                {t('org.approvals.manpower', { count: org?.pending_manpower_requests ?? 0 })}
              </DashboardMiniLink>
            </p>
          </DashboardStatCard>
        ) : null}

        {isHC ? (
          <DashboardStatCard
            title={t('org.payroll.title')}
            icon={Wallet}
            href={latestPayroll ? linkIf(payrollHref(latestPayroll.period_id)) : null}
            linkHint={t('org.payroll.linkHint')}
          >
            <p
              className="truncate text-xl font-bold tabular-nums text-foreground xl:text-2xl"
              title={latestPayroll ? formatIDR(latestPayroll.total_net) : undefined}
            >
              {latestPayroll ? formatIDR(latestPayroll.total_net) : t('org.payroll.empty')}
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {latestPayroll
                ? t('org.payroll.periodGross', {
                    period: formatMonthYear(latestPayroll.period_month, latestPayroll.period_year, {
                      month: 'short',
                      fallback: latestPayroll.label,
                    }),
                    amount: formatIDR(latestPayroll.total_gross),
                  })
                : t('org.payroll.emptyDescription')}
            </p>
          </DashboardStatCard>
        ) : (
          <DashboardStatCard
            title={t('org.structure.title')}
            icon={Building2}
            href={linkIf(masterDataHref('branches'))}
            linkHint={t('org.structure.linkHint')}
          >
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {org?.total_branches ?? 0}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                {t('org.structure.branches', { count: org?.total_branches ?? 0 })}
              </span>
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              <Trans
                t={t}
                i18nKey="org.structure.departmentsConfigured"
                count={org?.total_departments ?? 0}
                components={{
                  dept: (
                    <DashboardMiniLink
                      href={linkIf(masterDataHref('org'))}
                      linkHint={t('org.workforce.departmentsHint')}
                    />
                  ),
                }}
              />
            </p>
          </DashboardStatCard>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <AttendanceTrendChart
          data={summary.attendance_trend ?? []}
          days={days}
          onDaysChange={onDaysChange}
          onDateSelect={
            canOpenAttendanceRecap
              ? (isoDate) => navigate(attendanceRecapHref({ from: isoDate, to: isoDate }))
              : undefined
          }
          emptyAction={
            canOpenAttendanceRecap
              ? { label: t('charts.emptyActions.openAttendance'), href: '/attendance/manage' }
              : undefined
          }
        />
        <DepartmentBreakdownChart
          data={summary.department_breakdown ?? []}
          onDepartmentSelect={
            canOpenEmployees
              ? (item) =>
                  navigate(employeesHref({ department: item.department_id, status: 'ACTIVE' }))
              : undefined
          }
          emptyAction={
            linkIf(masterDataHref('org'))
              ? {
                  label: t('charts.emptyActions.configureDepartments'),
                  href: masterDataHref('org'),
                }
              : undefined
          }
        />
      </div>

      {isHC ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <RecruitmentFunnelChart
            data={summary.recruitment_funnel ?? []}
            onStageSelect={
              canOpenPipeline ? (stage) => navigate(pipelineHref(stage)) : undefined
            }
            emptyAction={
              canOpenPipeline
                ? { label: t('charts.emptyActions.openPipeline'), href: '/recruitment/pipeline' }
                : undefined
            }
          />
          <PayrollTrendChart
            data={summary.payroll_trend ?? []}
            onPeriodSelect={
              canOpenPayroll ? (item) => navigate(payrollHref(item.period_id)) : undefined
            }
            emptyAction={
              canOpenPayroll
                ? { label: t('charts.emptyActions.runPayroll'), href: '/payroll' }
                : undefined
            }
          />
        </div>
      ) : (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <CardTitle as="h2" className="text-base">{t('org.audit.title')}</CardTitle>
            <Link to="/audit-logs" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              {t('org.audit.viewAll')}
            </Link>
          </CardHeader>
          <CardContent>
            {!summary.recent_audit_logs || summary.recent_audit_logs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {t('org.audit.empty')}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('org.audit.columns.timestamp')}</TableHead>
                    <TableHead>{t('org.audit.columns.actor')}</TableHead>
                    <TableHead>{t('org.audit.columns.action')}</TableHead>
                    <TableHead>{t('org.audit.columns.entity')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.recent_audit_logs.map((logItem) => (
                    <TableRow key={logItem.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDateTime(logItem.created_at, {
                          includeZone: true,
                          day: 'numeric',
                          englishLocale: 'en-US',
                        })}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-foreground">
                        {logItem.actor_email ?? t('org.audit.systemActor')}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs" title={logItem.action}>
                          {getAuditActionLabel(tAudit, logItem.action) ?? logItem.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground" title={logItem.entity}>
                        {getAuditEntityLabel(tAudit, logItem.entity) ?? logItem.entity}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      <ExportReportsPanel isHC={isHC} />
    </div>
  )
}

export function DashboardPage() {
  const { t } = useTranslation('dashboard')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const [days, setDays] = useState<number>(30)
  const summaryQuery = useDashboardSummaryQuery(days)

  if (user?.is_super_admin) {
    return <Navigate to="/superadmin/companies" replace />
  }

  const summary = summaryQuery.data
  const activeRole = user?.active_role
  const isHC = activeRole === 'HC'
  const isAdmin = activeRole === 'ADMIN'
  const headerVariant = isHC ? 'hc' : isAdmin ? 'admin' : 'employee'

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t(`page.title.${headerVariant}`)}
        </h1>

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start sm:self-auto"
          onClick={() => {
            void summaryQuery.refetch()
          }}
          disabled={summaryQuery.isFetching}
        >
          <RefreshCw
            className={cn('h-4 w-4', summaryQuery.isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          {tCommon('actions.refresh')}
        </Button>
      </div>

      {summaryQuery.isLoading ? (
        <DashboardLoadingState isAdmin={isAdmin} />
      ) : summaryQuery.isError ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-destructive-text" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">{t('page.loadErrorTitle')}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {getApiErrorMessage(summaryQuery.error, {
                  fallback: t('page.loadErrorDescription'),
                })}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void summaryQuery.refetch()
              }}
            >
              {tCommon('actions.retry')}
            </Button>
          </CardContent>
        </Card>
      ) : summary ? (
        isHC || isAdmin ? (
          <OrgDashboardSection
            summary={summary}
            isHC={isHC}
            days={days}
            onDaysChange={setDays}
          />
        ) : (
          <EmployeeDashboardSection summary={summary} />
        )
      ) : null}

      <ExpiringContractsWidget enabled={isHC} />

      <OnboardingProgressWidget
        enabled={user?.active_role === 'KARYAWAN' || user?.active_role === 'HC'}
      />

      <AnnouncementsWidget />
    </div>
  )
}
