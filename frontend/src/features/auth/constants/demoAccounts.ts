import type { UserRole } from '@/features/auth/types/auth.types'

export const DEMO_ACCOUNT_PASSWORD = 'Password123!'

type DemoPersonaKey =
  | 'demo.personas.superAdmin.label'
  | 'demo.personas.superAdmin.scope'
  | 'demo.personas.superAdmin.hint'
  | 'demo.personas.admin.label'
  | 'demo.personas.admin.scope'
  | 'demo.personas.admin.chip'
  | 'demo.personas.admin.hint'
  | 'demo.personas.hc.label'
  | 'demo.personas.hc.scope'
  | 'demo.personas.hc.chip'
  | 'demo.personas.hc.hint'
  | 'demo.personas.manager.label'
  | 'demo.personas.manager.scope'
  | 'demo.personas.employee.label'
  | 'demo.personas.employee.scope'

export interface DemoAccount {
  id: 'super-admin' | 'admin' | 'hc' | 'manager' | 'employee'
  labelKey: DemoPersonaKey
  role: UserRole
  email: string
  password: string
  scopeKey: DemoPersonaKey
  // chip states the payroll boundary only where it differs between personas
  chipKey?: DemoPersonaKey
  // hint tells the evaluator what to try so the claim is proven in-app, not stated on the form
  hintKey?: DemoPersonaKey
}

// credentials stay aligned with cmd/seed/main.go for 1-click portfolio evaluation
export const DEMO_ACCOUNTS: ReadonlyArray<DemoAccount> = [
  {
    id: 'super-admin',
    labelKey: 'demo.personas.superAdmin.label',
    role: 'SUPER_ADMIN',
    email: 'superadmin@nakama.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.superAdmin.scope',
    hintKey: 'demo.personas.superAdmin.hint',
  },
  {
    id: 'admin',
    labelKey: 'demo.personas.admin.label',
    role: 'ADMIN',
    email: 'admin@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.admin.scope',
    chipKey: 'demo.personas.admin.chip',
    hintKey: 'demo.personas.admin.hint',
  },
  {
    id: 'hc',
    labelKey: 'demo.personas.hc.label',
    role: 'HC',
    email: 'hc@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.hc.scope',
    chipKey: 'demo.personas.hc.chip',
    hintKey: 'demo.personas.hc.hint',
  },
  {
    id: 'manager',
    labelKey: 'demo.personas.manager.label',
    role: 'KARYAWAN',
    email: 'manager@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.manager.scope',
  },
  {
    id: 'employee',
    labelKey: 'demo.personas.employee.label',
    role: 'KARYAWAN',
    email: 'karyawan@nakamatech.id',
    password: DEMO_ACCOUNT_PASSWORD,
    scopeKey: 'demo.personas.employee.scope',
  },
]
