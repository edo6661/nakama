import {
  AlertCircle,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CheckCircle2,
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
import { useState } from 'react'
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
import { toWibDateInputValue } from '@/features/attendance/components/attendanceUtils'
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
  manpowerHref,
  masterDataHref,
  payrollHref,
  pipelineHref,
} from '@/features/dashboard/components/dashboardDrilldown'
import {
  DashboardMiniLink,
  DashboardStatCard,
} from '@/features/dashboard/components/DashboardStatCard'
import { ExportReportsPanel } from '@/features/dashboard/components/ExportReportsPanel'
import { useDashboardSummaryQuery } from '@/features/dashboard/hooks/useDashboard'
import { useDrilldownLink } from '@/features/dashboard/hooks/useDrilldownLink'
import type { DashboardSummary } from '@/features/dashboard/types/dashboard.types'
import { formatIDR } from '@/lib/money'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'

function formatWibTime(isoString: string | null | undefined): string {
  if (!isoString) {
    return '—'
  }
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return `${new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)} WIB`
}

function formatWibDateTime(isoString: string | null | undefined): string {
  if (!isoString) {
    return '—'
  }
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return `${new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jakarta',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)} WIB`
}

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

function DashboardLoadingState() {
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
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

function EmployeeDashboardSection({ summary }: { summary: DashboardSummary }) {
  const stats = summary.personal_stats

  if (!stats) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
          <Users className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">No Employee Profile Linked</p>
          <p className="max-w-md text-xs text-muted-foreground">
            Your account does not have an active employee profile in this company yet. Contact HC
            to link your employee record.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap gap-2">
        <Link to="/attendance" className={buttonVariants({ variant: 'default', size: 'sm' })}>
          <Fingerprint className="h-4 w-4" aria-hidden="true" />
          {stats.today_clock_in ? 'View Attendance' : 'Clock In Now'}
        </Link>
        <Link to="/leaves" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <CalendarClock className="h-4 w-4" aria-hidden="true" />
          Request Leave
        </Link>
        <Link to="/my-payslips" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <ReceiptText className="h-4 w-4" aria-hidden="true" />
          My Payslips
        </Link>
        <Link to="/kpi" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          <Target className="h-4 w-4" aria-hidden="true" />
          My KPIs
        </Link>
        {stats.is_manager ? (
          <>
            <Link
              to="/leaves/approvals"
              className={buttonVariants({ variant: 'secondary', size: 'sm' })}
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              Review Team Leave
            </Link>
            <Link
              to="/attendance/manage"
              className={buttonVariants({ variant: 'secondary', size: 'sm' })}
            >
              <Clock className="h-4 w-4" aria-hidden="true" />
              Team Attendance
            </Link>
          </>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Today&apos;s Attendance
            </CardTitle>
            <Fingerprint className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-2">
              <Badge variant={getAttendanceBadgeVariant(stats.today_status)}>
                {stats.today_status ?? 'Not Clocked In'}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              In: {formatWibTime(stats.today_clock_in)} · Out: {formatWibTime(stats.today_clock_out)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              This Month&apos;s Recap
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {stats.present_this_month + stats.late_this_month}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">attended</span>
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Present: {stats.present_this_month} · Late: {stats.late_this_month} · Alpha:{' '}
              {stats.alpha_this_month}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Annual Leave Balance
            </CardTitle>
            <CalendarClock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {stats.remaining_leave_days}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">day(s) left</span>
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {stats.used_leave_days} day(s) used this year
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Latest KPI Score
            </CardTitle>
            <Target className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {stats.latest_kpi_score !== null ? stats.latest_kpi_score.toFixed(1) : '—'}
              {stats.latest_kpi_score !== null ? (
                <span className="ml-1 text-xs font-normal text-muted-foreground">/ 100</span>
              ) : null}
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {stats.latest_kpi_quarter && stats.latest_kpi_year
                ? `Q${stats.latest_kpi_quarter} ${stats.latest_kpi_year} · ${stats.latest_kpi_category ?? ''}`
                : 'No quarterly KPI evaluated yet'}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <PersonalMonthlyAttendanceChart
          present={stats.present_this_month}
          late={stats.late_this_month}
          alpha={stats.alpha_this_month}
        />

        {stats.is_manager ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Direct Manager Queue</CardTitle>
              <CardDescription>
                Pending approvals from your {stats.direct_reports_count} active direct report(s)
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 p-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">Pending Leave Requests</p>
                  <p className="text-xs text-muted-foreground">
                    Awaiting manager or HC approval
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={stats.pending_team_leaves > 0 ? 'warning' : 'secondary'}>
                    {stats.pending_team_leaves}
                  </Badge>
                  <Link
                    to="/leaves/approvals"
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    Review
                  </Link>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 p-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    Attendance Correction Requests
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Submitted clock-in/out adjustments
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge variant={stats.pending_team_corrections > 0 ? 'warning' : 'secondary'}>
                    {stats.pending_team_corrections}
                  </Badge>
                  <Link
                    to="/attendance/manage"
                    className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  >
                    Review
                  </Link>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 p-3.5">
                <div>
                  <p className="text-sm font-medium text-foreground">Team Quarterly KPIs</p>
                  <p className="text-xs text-muted-foreground">
                    Set targets and score direct reports
                  </p>
                </div>
                <Link
                  to="/kpi/team"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  Open KPIs
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Quick Workspace Shortcuts</CardTitle>
              <CardDescription>Jump directly to your daily self-service tools</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Link
                to="/profile"
                className="flex flex-col gap-1 rounded-md border border-border bg-muted/30 p-3.5 transition-colors hover:bg-accent"
              >
                <span className="text-sm font-medium text-foreground">Face Enrollment</span>
                <span className="text-xs text-muted-foreground">
                  Manage your biometric clock-in profile
                </span>
              </Link>
              <Link
                to="/my-payslips"
                className="flex flex-col gap-1 rounded-md border border-border bg-muted/30 p-3.5 transition-colors hover:bg-accent"
              >
                <span className="text-sm font-medium text-foreground">Payslip Archive</span>
                <span className="text-xs text-muted-foreground">
                  Download finalized monthly PDF payslips
                </span>
              </Link>
              <Link
                to="/leaves"
                className="flex flex-col gap-1 rounded-md border border-border bg-muted/30 p-3.5 transition-colors hover:bg-accent"
              >
                <span className="text-sm font-medium text-foreground">Leave Ledger</span>
                <span className="text-xs text-muted-foreground">
                  Track balances and submit time off
                </span>
              </Link>
              <Link
                to="/kpi"
                className="flex flex-col gap-1 rounded-md border border-border bg-muted/30 p-3.5 transition-colors hover:bg-accent"
              >
                <span className="text-sm font-medium text-foreground">Quarterly KPIs</span>
                <span className="text-xs text-muted-foreground">
                  Update actual metric realizations
                </span>
              </Link>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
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
              Process Payroll
            </Link>
            <Link
              to="/leaves/approvals"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              Review Leave
            </Link>
            <Link
              to="/recruitment/pipeline"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <BriefcaseBusiness className="h-4 w-4" aria-hidden="true" />
              Recruitment Pipeline
            </Link>
            <Link
              to="/attendance"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <Fingerprint className="h-4 w-4" aria-hidden="true" />
              My Clock In
            </Link>
          </>
        ) : (
          <>
            <Link to="/employees" className={buttonVariants({ variant: 'default', size: 'sm' })}>
              <Users className="h-4 w-4" aria-hidden="true" />
              View Employees
            </Link>
            <Link to="/master-data" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              <Building2 className="h-4 w-4" aria-hidden="true" />
              Organization Master
            </Link>
            <Link to="/audit-logs" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              <ScrollText className="h-4 w-4" aria-hidden="true" />
              Audit Logs
            </Link>
          </>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DashboardStatCard
          title="Active Workforce"
          icon={Users}
          href={linkIf(employeesHref({ status: 'ACTIVE' }))}
          linkHint="view active employees"
        >
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {org?.active_employees ?? 0}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">
              / {org?.total_employees ?? 0} total
            </span>
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            <DashboardMiniLink
              href={linkIf(masterDataHref('org'))}
              linkHint="open departments in organization master"
            >
              {org?.total_departments ?? 0} departments
            </DashboardMiniLink>{' '}
            ·{' '}
            <DashboardMiniLink
              href={linkIf(masterDataHref('branches'))}
              linkHint="open branches in organization master"
            >
              {org?.total_branches ?? 0} branches
            </DashboardMiniLink>
          </p>
        </DashboardStatCard>

        <DashboardStatCard
          title="Today's Attendance"
          icon={Fingerprint}
          href={linkIf(attendanceRecapHref({ from: today, to: today }))}
          linkHint="open today's attendance recap"
        >
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {(org?.present_today ?? 0) + (org?.late_today ?? 0)}
            <span className="ml-1.5 text-xs font-normal text-muted-foreground">clocked in</span>
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            <DashboardMiniLink
              href={linkIf(attendanceRecapHref({ from: today, to: today, status: 'PRESENT' }))}
              linkHint="view present employees today"
            >
              Present: {org?.present_today ?? 0}
            </DashboardMiniLink>{' '}
            ·{' '}
            <DashboardMiniLink
              href={linkIf(attendanceRecapHref({ from: today, to: today, status: 'LATE' }))}
              linkHint="view late employees today"
            >
              Late: {org?.late_today ?? 0}
            </DashboardMiniLink>{' '}
            ·{' '}
            <DashboardMiniLink
              href={linkIf(attendanceRecapHref({ from: today, to: today, status: 'ALPHA' }))}
              linkHint="view alpha employees today"
            >
              Alpha: {org?.alpha_today ?? 0}
            </DashboardMiniLink>
          </p>
        </DashboardStatCard>

        {/* total spans three queues, so only the per-queue mini-stats link */}
        <DashboardStatCard title="Pending Operational Approvals" icon={ClipboardCheck}>
          <p className="text-2xl font-bold tabular-nums text-foreground">
            {(org?.pending_leave_approvals ?? 0) +
              (org?.pending_corrections ?? 0) +
              (org?.pending_manpower_requests ?? 0)}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            <DashboardMiniLink
              href={linkIf('/leaves/approvals')}
              linkHint="review pending leave requests"
            >
              Leaves: {org?.pending_leave_approvals ?? 0}
            </DashboardMiniLink>{' '}
            ·{' '}
            <DashboardMiniLink
              href={linkIf(attendanceCorrectionsHref())}
              linkHint="review pending attendance corrections"
            >
              Corrections: {org?.pending_corrections ?? 0}
            </DashboardMiniLink>{' '}
            ·{' '}
            <DashboardMiniLink
              href={linkIf(manpowerHref('PENDING'))}
              linkHint="review pending manpower requests"
            >
              Manpower: {org?.pending_manpower_requests ?? 0}
            </DashboardMiniLink>
          </p>
        </DashboardStatCard>

        {isHC ? (
          <DashboardStatCard
            title="Latest Finalized Payroll"
            icon={Wallet}
            href={latestPayroll ? linkIf(payrollHref(latestPayroll.period_id)) : null}
            linkHint="open this payroll period"
          >
            <p className="truncate text-xl font-bold tabular-nums text-foreground">
              {latestPayroll ? formatIDR(latestPayroll.total_net) : 'No Finalized Run'}
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {latestPayroll
                ? `${latestPayroll.label} · Gross ${formatIDR(latestPayroll.total_gross)}`
                : 'Finalize a payroll period to track trend'}
            </p>
          </DashboardStatCard>
        ) : (
          <DashboardStatCard
            title="Organization Structure"
            icon={Building2}
            href={linkIf(masterDataHref('branches'))}
            linkHint="open branches in organization master"
          >
            <p className="text-2xl font-bold tabular-nums text-foreground">
              {org?.total_branches ?? 0}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">branches</span>
            </p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              <DashboardMiniLink
                href={linkIf(masterDataHref('org'))}
                linkHint="open departments in organization master"
              >
                {org?.total_departments ?? 0} active departments
              </DashboardMiniLink>{' '}
              configured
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
        />
        <DepartmentBreakdownChart
          data={summary.department_breakdown ?? []}
          onDepartmentSelect={
            canOpenEmployees
              ? (item) =>
                  navigate(employeesHref({ department: item.department_id, status: 'ACTIVE' }))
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
          />
          <PayrollTrendChart
            data={summary.payroll_trend ?? []}
            onPeriodSelect={
              canOpenPayroll ? (item) => navigate(payrollHref(item.period_id)) : undefined
            }
          />
        </div>
      ) : (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Recent Audit Activity</CardTitle>
              <CardDescription>
                Latest configuration and administrative actions in this company
              </CardDescription>
            </div>
            <Link to="/audit-logs" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              View All
            </Link>
          </CardHeader>
          <CardContent>
            {!summary.recent_audit_logs || summary.recent_audit_logs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No audit log events recorded yet.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Entity</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.recent_audit_logs.map((logItem) => (
                    <TableRow key={logItem.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatWibDateTime(logItem.created_at)}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-foreground">
                        {logItem.actor_email ?? 'System'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[11px]">
                          {logItem.action}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {logItem.entity}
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

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {isHC
              ? 'Human Capital Analytics Dashboard'
              : isAdmin
                ? 'Company Operations Dashboard'
                : 'My Workspace Dashboard'}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isHC
              ? 'Workforce metrics, attendance trends, recruitment funnel, payroll analytics, and report exports.'
              : isAdmin
                ? 'Organization headcount, attendance monitoring, operational audit trail, and attendance exports.'
                : 'Daily attendance status, leave balance, quarterly KPI progress, and quick self-service actions.'}
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void summaryQuery.refetch()
          }}
          disabled={summaryQuery.isFetching}
        >
          <RefreshCw
            className={cn('h-4 w-4', summaryQuery.isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      {summaryQuery.isLoading ? (
        <DashboardLoadingState />
      ) : summaryQuery.isError ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                Unable to load dashboard analytics
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {getApiErrorMessage(summaryQuery.error, 'Please try refreshing the dashboard.')}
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
              Retry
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
    </div>
  )
}
