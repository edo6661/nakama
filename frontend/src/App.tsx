import { useTranslation } from 'react-i18next'
import { Link, Navigate, Route, Routes } from 'react-router-dom'

import { AppShell } from '@/components/layout/AppShell'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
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
import { DashboardPage } from '@/features/dashboard/components/DashboardPage'
import { EmployeeDetailPage } from '@/features/employees/components/EmployeeDetailPage'
import { EmployeesPage } from '@/features/employees/components/EmployeesPage'
import { MyProfileFacePage } from '@/features/employees/components/MyProfileFacePage'
import { MyKpiPage } from '@/features/kpi/components/MyKpiPage'
import { TeamKpiPage } from '@/features/kpi/components/TeamKpiPage'
import { LeaveApprovalPage } from '@/features/leave/components/LeaveApprovalPage'
import { LeavePage } from '@/features/leave/components/LeavePage'
import { MasterDataPage } from '@/features/master-data/components/MasterDataPage'
import { MyPayslipsPage } from '@/features/payroll/components/MyPayslipsPage'
import { PayrollConsolePage } from '@/features/payroll/components/PayrollConsolePage'
import { ManpowerRequestsPage } from '@/features/recruitment/components/ManpowerRequestsPage'
import { PublicCareersPage } from '@/features/recruitment/components/PublicCareersPage'
import { RecruitmentPipelinePage } from '@/features/recruitment/components/RecruitmentPipelinePage'
import { SuperAdminPage } from '@/features/superadmin/components/SuperAdminPage'
import { cn } from '@/lib/utils'

function NotFoundPage() {
  const { t } = useTranslation('auth')

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 text-center">
      <Badge variant="outline" className="mb-3">
        {t('notFound.code')}
      </Badge>
      <h1 className="text-3xl font-bold tracking-tight text-foreground">{t('notFound.title')}</h1>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">{t('notFound.description')}</p>
      <Link to="/" className={cn(buttonVariants({ variant: 'default' }), 'mt-6')}>
        {t('backToDashboard')}
      </Link>
    </div>
  )
}

function AttendanceManageGate() {
  const { user } = useAuth()
  if (user?.active_role === 'HC' || user?.is_manager === true) {
    return <AttendanceManagementPage />
  }
  return <ForbiddenView activeRole={user?.active_role} isManager={user?.is_manager} />
}

function LeaveApprovalsGate() {
  const { user } = useAuth()
  if (user?.active_role === 'HC' || user?.is_manager === true) {
    return <LeaveApprovalPage />
  }
  return <ForbiddenView activeRole={user?.active_role} isManager={user?.is_manager} />
}

function ManpowerRequestsGate() {
  const { user } = useAuth()
  if (user?.active_role === 'HC' || user?.is_manager === true) {
    return <ManpowerRequestsPage />
  }
  return <ForbiddenView activeRole={user?.active_role} isManager={user?.is_manager} />
}

function RecruitmentIndexGate() {
  const { user } = useAuth()
  if (user?.active_role === 'HC') {
    return <Navigate to="/recruitment/pipeline" replace />
  }
  if (user?.is_manager === true) {
    return <Navigate to="/recruitment/manpower" replace />
  }
  return <ForbiddenView activeRole={user?.active_role} isManager={user?.is_manager} />
}

function TeamKpiGate() {
  const { user } = useAuth()
  if (user?.active_role === 'HC' || user?.is_manager === true) {
    return <TeamKpiPage />
  }
  return <ForbiddenView activeRole={user?.active_role} isManager={user?.is_manager} />
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/unauthorized" element={<ForbiddenPage />} />
      <Route path="/careers/:companyCode" element={<PublicCareersPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/dashboard" element={<DashboardPage />} />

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
            <Route path="/kpi" element={<MyKpiPage />} />
            <Route path="/kpi/team" element={<TeamKpiGate />} />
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
