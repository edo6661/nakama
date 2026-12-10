import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom'

import { AppShell } from '@/components/layout/AppShell'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { AssetsPage } from '@/features/assets/components/AssetsPage'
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
import { CompanySettingsPage } from '@/features/company-settings/components/CompanySettingsPage'
import { DashboardPage } from '@/features/dashboard/components/DashboardPage'
import { EmployeeDetailPage } from '@/features/employees/components/EmployeeDetailPage'
import { EmployeesPage } from '@/features/employees/components/EmployeesPage'
import { MyProfileFacePage } from '@/features/employees/components/MyProfileFacePage'
import { MyKpiPage } from '@/features/kpi/components/MyKpiPage'
import { TeamKpiPage } from '@/features/kpi/components/TeamKpiPage'
import { LandingPage } from '@/features/landing/LandingPage'
import { LeaveApprovalPage } from '@/features/leave/components/LeaveApprovalPage'
import { LeavePage } from '@/features/leave/components/LeavePage'
import { MasterDataPage } from '@/features/master-data/components/MasterDataPage'
import { OffboardingPage } from '@/features/offboarding/components/OffboardingPage'
import { MyPayslipsPage } from '@/features/payroll/components/MyPayslipsPage'
import { PayrollConsolePage } from '@/features/payroll/components/PayrollConsolePage'
import { ManpowerRequestsPage } from '@/features/recruitment/components/ManpowerRequestsPage'
import { PublicCareersPage } from '@/features/recruitment/components/PublicCareersPage'
import { RecruitmentPipelinePage } from '@/features/recruitment/components/RecruitmentPipelinePage'
import { SuperAdminPage } from '@/features/superadmin/components/SuperAdminPage'
import { PublicVerifyPage } from '@/features/verify/components/PublicVerifyPage'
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
      <Link to="/dashboard" className={cn(buttonVariants({ variant: 'default' }), 'mt-6')}>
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

function RouteDocumentTitle() {
  const { pathname } = useLocation()
  const { t, i18n } = useTranslation(['shell', 'auth', 'verify'])

  useEffect(() => {
    // landing + public careers own their titles (seo / company-specific)
    if (pathname === '/' || pathname.startsWith('/careers/')) return

    // login title already includes the product name
    if (pathname === '/login') {
      document.title = t('auth:login.title')
      return
    }

    let pageTitle: string | null = null
    if (pathname.startsWith('/verify/')) pageTitle = t('verify:pageTitle')
    else if (pathname === '/unauthorized') pageTitle = t('auth:forbidden.title')
    else if (pathname === '/dashboard') pageTitle = t('shell:nav.dashboard')
    else if (pathname === '/superadmin/companies') pageTitle = t('shell:nav.tenantCompanies')
    else if (pathname === '/master-data') pageTitle = t('shell:nav.organizationMaster')
    else if (pathname === '/company-settings') pageTitle = t('shell:nav.companySettings')
    else if (pathname === '/audit-logs') pageTitle = t('shell:nav.auditLogs')
    else if (pathname === '/employees' || pathname.startsWith('/employees/')) {
      pageTitle = t('shell:nav.employees')
    } else if (pathname === '/profile' || pathname === '/profile/face-enrollment') {
      pageTitle = t('shell:nav.myProfile')
    } else if (pathname === '/attendance') pageTitle = t('shell:nav.attendance')
    else if (pathname === '/attendance/manage') pageTitle = t('shell:nav.attendanceMonitor')
    else if (pathname === '/leaves') pageTitle = t('shell:nav.leave')
    else if (pathname === '/leaves/approvals') pageTitle = t('shell:nav.leaveApprovals')
    else if (pathname === '/payroll') pageTitle = t('shell:nav.payroll')
    else if (pathname === '/my-payslips' || pathname === '/payroll/my-payslips') {
      pageTitle = t('shell:nav.myPayslips')
    } else if (pathname === '/kpi') pageTitle = t('shell:nav.myKpis')
    else if (pathname === '/kpi/team') pageTitle = t('shell:nav.teamKpis')
    else if (pathname === '/recruitment/manpower') pageTitle = t('shell:nav.manpowerRequests')
    else if (pathname === '/recruitment/pipeline') pageTitle = t('shell:nav.recruitment')
    else if (pathname === '/offboarding') pageTitle = t('shell:nav.offboarding')
    else if (pathname === '/assets') pageTitle = t('shell:nav.assets')
    else pageTitle = t('auth:notFound.title')

    document.title = pageTitle
      ? t('shell:titleFormat', { title: pageTitle })
      : t('shell:brand.appName')
  }, [pathname, i18n.language, t])

  return null
}

export function App() {
  return (
    <>
      <RouteDocumentTitle />
      <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/unauthorized" element={<ForbiddenPage />} />
      <Route path="/careers/:companyCode" element={<PublicCareersPage />} />
      <Route path="/verify/:code" element={<PublicVerifyPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="/dashboard" element={<DashboardPage />} />

          <Route element={<ProtectedRoute requireSuperAdmin />}>
            <Route path="/superadmin/companies" element={<SuperAdminPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
            <Route path="/master-data" element={<MasterDataPage />} />
            <Route path="/company-settings" element={<CompanySettingsPage />} />
            <Route path="/audit-logs" element={<AuditLogsPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['ADMIN', 'HC']} />}>
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/employees/:id" element={<EmployeeDetailPage />} />
            <Route path="/assets" element={<AssetsPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['HC', 'KARYAWAN']} />}>
            <Route path="/profile" element={<MyProfileFacePage />} />
            <Route
              path="/profile/face-enrollment"
              element={<Navigate to="/profile" replace />}
            />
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
            <Route path="/offboarding" element={<OffboardingPage />} />
          </Route>

          <Route element={<ProtectedRoute allowedRoles={['HC']} />}>
            <Route path="/payroll" element={<PayrollConsolePage />} />
            <Route path="/recruitment/pipeline" element={<RecruitmentPipelinePage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
    </>
  )
}

export default App
