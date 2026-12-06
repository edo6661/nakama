import type { UserRole } from '@/features/auth/types/auth.types'

export const DEMO_ACCOUNT_PASSWORD = 'Password123!'

type DemoPersonaKey =
  | 'demo.personas.superAdmin.label'
  | 'demo.personas.superAdmin.role'
  | 'demo.personas.superAdmin.scope'
  | 'demo.personas.admin.label'
  | 'demo.personas.admin.role'
  | 'demo.personas.admin.scope'
  | 'demo.personas.hc.label'
  | 'demo.personas.hc.role'
  | 'demo.personas.hc.scope'
  | 'demo.personas.manager.label'
  | 'demo.personas.manager.role'
  | 'demo.personas.manager.scope'
  | 'demo.personas.employee.label'
  | 'demo.personas.employee.role'
  | 'demo.personas.employee.scope'

export interface DemoAccount {
  id: 'super-admin' | 'admin' | 'hc' | 'manager' | 'employee'
  labelKey: DemoPersonaKey
  roleLabelKey: DemoPersonaKey
  role: UserRole
  email: string
  password: string
  scopeKey: DemoPersonaKey
  badgeVariant: 'default' | 'secondary' | 'success' | 'warning' | 'outline'
}

// credentials stay aligned with cmd/seed/main.go for 1-click portfolio evaluation
export const DEMO_ACCOUNTS: ReadonlyArray<DemoAccount> = [
  {
    id: 'super-admin',
    labelKey: 'demo.personas.superAdmin.label',
    roleLabelKey: 'demo.personas.superAdmin.role',
    role: 'SUPER_ADMIN',
    email: 'superadmin@nakama.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.superAdmin.scope',
    badgeVariant: 'default',
  },
  {
    id: 'admin',
    labelKey: 'demo.personas.admin.label',
    roleLabelKey: 'demo.personas.admin.role',
    role: 'ADMIN',
    email: 'admin@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.admin.scope',
    badgeVariant: 'warning',
  },
  {
    id: 'hc',
    labelKey: 'demo.personas.hc.label',
    roleLabelKey: 'demo.personas.hc.role',
    role: 'HC',
    email: 'hc@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.hc.scope',
    badgeVariant: 'success',
  },
  {
    id: 'manager',
    labelKey: 'demo.personas.manager.label',
    roleLabelKey: 'demo.personas.manager.role',
    role: 'KARYAWAN',
    email: 'manager@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.manager.scope',
    badgeVariant: 'secondary',
  },
  {
    id: 'employee',
    labelKey: 'demo.personas.employee.label',
    roleLabelKey: 'demo.personas.employee.role',
    role: 'KARYAWAN',
    email: 'karyawan@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.employee.scope',
    badgeVariant: 'outline',
  },
]
