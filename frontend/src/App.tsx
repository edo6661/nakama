import { useQuery } from '@tanstack/react-query'
import {
  Activity,
  AlertCircle,
  Building2,
  CheckCircle2,
  Database,
  RefreshCw,
  Server,
  ShieldCheck,
} from 'lucide-react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'

import { AppShell } from '@/components/layout/AppShell'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { AttendanceManagementPage } from '@/features/attendance/components/AttendanceManagementPage'
import { AttendancePage } from '@/features/attendance/components/AttendancePage'
import { AuditLogsPage } from '@/features/audit-logs/components/AuditLogsPage'
import { LoginPage } from '@/features/auth/components/LoginPage'
import {
  ForbiddenPage,
  ForbiddenView,
  ProtectedRoute,
} from '@/features/auth/components/ProtectedRoute'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { EmployeeDetailPage } from '@/features/employees/components/EmployeeDetailPage'
import { EmployeesPage } from '@/features/employees/components/EmployeesPage'
import { MyProfileFacePage } from '@/features/employees/components/MyProfileFacePage'
import { LeaveApprovalPage } from '@/features/leave/components/LeaveApprovalPage'
import { LeavePage } from '@/features/leave/components/LeavePage'
import { MasterDataPage } from '@/features/master-data/components/MasterDataPage'
import { MyPayslipsPage } from '@/features/payroll/components/MyPayslipsPage'
import { PayrollConsolePage } from '@/features/payroll/components/PayrollConsolePage'
import { ManpowerRequestsPage } from '@/features/recruitment/components/ManpowerRequestsPage'
import { PublicCareersPage } from '@/features/recruitment/components/PublicCareersPage'
import { RecruitmentPipelinePage } from '@/features/recruitment/components/RecruitmentPipelinePage'
import { SuperAdminPage } from '@/features/superadmin/components/SuperAdminPage'
import { ApiRequestError, apiGet } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { HealthStatus } from '@/types/api'

function DashboardHomePage() {
  const { user } = useAuth()

  const healthQuery = useQuery({
    queryKey: ['system', 'health'],
    queryFn: () => apiGet<HealthStatus>('/health'),
  })

  const healthData = healthQuery.data?.data ?? null
  const errorMessage =
    healthQuery.error instanceof ApiRequestError
      ? healthQuery.error.message
      : healthQuery.error instanceof Error
        ? healthQuery.error.message
        : 'Unable to reach backend API'

  const activeCompany = user?.companies.find(
    (company) => company.company_id === user.active_company_id,
  )

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Workspace Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Overview of your active session, tenant scope, and Nakama HRIS API connectivity.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => {
            void healthQuery.refetch()
          }}
          disabled={healthQuery.isFetching}
        >
          <RefreshCw
            className={cn('h-4 w-4', healthQuery.isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          Check Health
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Account &amp; Active Role
            </CardTitle>
            <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="truncate text-base font-semibold text-foreground">{user?.email}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Badge variant="default">{user?.active_role}</Badge>
              {user?.is_manager ? <Badge variant="secondary">Direct Manager</Badge> : null}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tenant Company
            </CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            <p className="truncate text-base font-semibold text-foreground">
              {user?.is_super_admin && !user.active_company_id
                ? 'Global Platform Scope'
                : activeCompany?.company_name ?? 'No active company'}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              {user?.is_super_admin && !user.active_company_id
                ? 'Managing all registered tenant companies'
                : activeCompany
                  ? `Company code: ${activeCompany.company_code}`
                  : 'Select a company to scope requests'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              API &amp; PostgreSQL
            </CardTitle>
            <Server className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {healthQuery.isLoading ? (
              <Skeleton className="h-6 w-28" />
            ) : healthQuery.isError ? (
              <Badge variant="destructive">
                <AlertCircle className="h-3 w-3" aria-hidden="true" />
                {errorMessage}
              </Badge>
            ) : (
              <div className="flex items-center gap-2">
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {healthData?.status?.toUpperCase() ?? 'OK'}
                </Badge>
                <span className="flex items-center gap-1 text-xs text-muted-foreground">
                  <Database className="h-3 w-3" aria-hidden="true" />
                  {healthData?.database ?? 'connected'}
                </span>
              </div>
            )}
            <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
              <Activity className="h-3 w-3" aria-hidden="true" />
              Timezone: {healthData?.timezone ?? 'Asia/Jakarta'}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function ModulePlaceholderPage({
  title,
  description,
  scopeLabel,
}: {
  title: string
  description: string
  scopeLabel: string
}) {
  return (
    <Card>
      <CardHeader>
        <div className="mb-1 flex items-center gap-2">
          <Badge variant="secondary">{scopeLabel}</Badge>
          <Badge variant="outline">Protected Route</Badge>
        </div>
        <CardTitle className="text-2xl">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">
          This route is protected by RBAC route guards and role-based navigation in{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-foreground">AppShell</code>.
          Full module functionality will be implemented in its dedicated scope.
        </p>
      </CardContent>
    </Card>
  )
}

function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <Badge variant="outline" className="mb-3">
        404
      </Badge>
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Page Not Found</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        The requested route does not exist in this Nakama HRIS workspace.
      </p>
      <Link to="/" className={cn(buttonVariants({ variant: 'default' }), 'mt-6')}>
        Back to Dashboard
      </Link>
    </div>
  )
}

function AttendanceManageGate() {
  const { user } = useAuth()
  if (user?.active_role === 'HC' || user?.is_manager === true) {
    return <AttendanceManagementPage />
  }
  return <ForbiddenView activeRole={user?.active_role} />
}

function LeaveApprovalsGate() {
  const { user } = useAuth()
  if (user?.active_role === 'HC' || user?.is_manager === true) {
    return <LeaveApprovalPage />
  }
  return <ForbiddenView activeRole={user?.active_role} />
}

function ManpowerRequestsGate() {
  const { user } = useAuth()
  if (user?.active_role === 'HC' || user?.is_manager === true) {
    return <ManpowerRequestsPage />
  }
  return <ForbiddenView activeRole={user?.active_role} />
}

function RecruitmentIndexGate() {
  const { user } = useAuth()
  if (user?.active_role === 'HC') {
    return <Navigate to="/recruitment/pipeline" replace />
  }
  if (user?.is_manager === true) {
    return <Navigate to="/recruitment/manpower" replace />
  }
  return <ForbiddenView activeRole={user?.active_role} />
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/unauthorized" element={<ForbiddenPage />} />
      <Route path="/careers/:companyCode" element={<PublicCareersPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardHomePage />} />

          <Route element={<ProtectedRoute requireSuperAdmin />}>
            <Route path="/superadmin/companies" element={<SuperAdminPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
            <Route path="/master-data" element={<MasterDataPage />} />
            <Route path="/audit-logs" element={<AuditLogsPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'HC']} />}>
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/employees/:id" element={<EmployeeDetailPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'HC', 'KARYAWAN']} />}>
            <Route path="/profile" element={<MyProfileFacePage />} />
            <Route
              path="/profile/face-enrollment"
              element={<Navigate to="/profile" replace />}
            />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['HC', 'KARYAWAN']} />}>
            <Route path="/attendance" element={<AttendancePage />} />
            <Route path="/attendance/manage" element={<AttendanceManageGate />} />
            <Route path="/leaves" element={<LeavePage />} />
            <Route path="/my-payslips" element={<MyPayslipsPage />} />
            <Route
              path="/payroll/my-payslips"
              element={<Navigate to="/my-payslips" replace />}
            />
            <Route
              path="/kpi"
              element={
                <ModulePlaceholderPage
                  title="Quarterly KPI"
                  description="Set quarterly KPI targets, submit realizations, and complete manager reviews."
                  scopeLabel="Scope 23 — HC / Employee"
                />
              }
            />
            <Route path="/leaves/approvals" element={<LeaveApprovalsGate />} />
            <Route path="/recruitment" element={<RecruitmentIndexGate />} />
            <Route path="/recruitment/manpower" element={<ManpowerRequestsGate />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['HC']} />}>
            <Route path="/payroll" element={<PayrollConsolePage />} />
            <Route path="/recruitment/pipeline" element={<RecruitmentPipelinePage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  )
}

export default App
