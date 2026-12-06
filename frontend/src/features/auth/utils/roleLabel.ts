import type { UserRole } from '@/features/auth/types/auth.types'

export type RoleLabelKey =
  | 'roles.superAdmin'
  | 'roles.admin'
  | 'roles.hc'
  | 'roles.manager'
  | 'roles.employee'

export function getRoleLabelKey(role: UserRole, isManager = false): RoleLabelKey {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'roles.superAdmin'
    case 'ADMIN':
      return 'roles.admin'
    case 'HC':
      return 'roles.hc'
    case 'KARYAWAN':
      return isManager ? 'roles.manager' : 'roles.employee'
    default: {
      const exhaustive: never = role
      return exhaustive
    }
  }
}
