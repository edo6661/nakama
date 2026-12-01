import type { UserRole } from '@/features/auth/types/auth.types'

export const DEMO_ACCOUNT_PASSWORD = 'Password123!'

export interface DemoAccount {
  id: 'super-admin' | 'admin' | 'hc' | 'manager' | 'employee'
  label: string
  roleLabel: string
  role: UserRole
  email: string
  password: string
  scopeSummary: string
  badgeVariant: 'default' | 'secondary' | 'success' | 'warning' | 'outline'
}

// credentials stay aligned with cmd/seed/main.go for 1-click portfolio evaluation
export const DEMO_ACCOUNTS: ReadonlyArray<DemoAccount> = [
  {
    id: 'super-admin',
    label: 'Super Admin',
    roleLabel: 'SUPER_ADMIN',
    role: 'SUPER_ADMIN',
    email: 'superadmin@nakama.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeSummary: 'Manage Tenant Companies & Global Settings',
    badgeVariant: 'default',
  },
  {
    id: 'admin',
    label: 'Company Admin',
    roleLabel: 'ADMIN',
    role: 'ADMIN',
    email: 'admin@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeSummary: 'Organization Master Data & Accounts (No Payroll Access)',
    badgeVariant: 'warning',
  },
  {
    id: 'hc',
    label: 'Human Capital (HC)',
    roleLabel: 'HC',
    role: 'HC',
    email: 'hc@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeSummary: 'Employees, Recruitment & Payroll (PPh 21 TER / BPJS)',
    badgeVariant: 'success',
  },
  {
    id: 'manager',
    label: 'Direct Manager',
    roleLabel: 'MANAGER',
    role: 'KARYAWAN',
    email: 'manager@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeSummary: 'Team Leave Approvals & KPI Reviews',
    badgeVariant: 'secondary',
  },
  {
    id: 'employee',
    label: 'Employee',
    roleLabel: 'KARYAWAN',
    role: 'KARYAWAN',
    email: 'karyawan@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeSummary: 'Biometric Attendance, Leave Requests & My Payslips',
    badgeVariant: 'outline',
  },
]
