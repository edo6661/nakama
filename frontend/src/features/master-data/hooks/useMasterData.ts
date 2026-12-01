import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import {
  assignCompanyUser,
  createBranch,
  createDepartment,
  createHoliday,
  createLeaveType,
  createPosition,
  createShift,
  deleteBranch,
  deleteDepartment,
  deleteHoliday,
  deleteLeaveType,
  deletePosition,
  deleteShift,
  listBranches,
  listCompanyUsers,
  listDepartments,
  listHolidays,
  listLeaveTypes,
  listPositions,
  listShifts,
  removeCompanyUser,
  updateBranch,
  updateCompanyUserRole,
  updateDepartment,
  updateHoliday,
  updateLeaveType,
  updatePosition,
  updateShift,
} from '@/features/master-data/api/master.api'
import type {
  AssignCompanyUserPayload,
  BranchPayload,
  DepartmentPayload,
  HolidayPayload,
  LeaveTypePayload,
  PositionPayload,
  ShiftPayload,
  TenantRole,
} from '@/features/master-data/types/master.types'
import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'

export const MASTER_QUERY_KEYS = {
  all: ['master'] as const,
  branches: () => ['master', 'branches'] as const,
  departments: () => ['master', 'departments'] as const,
  positions: (departmentId?: string) =>
    ['master', 'positions', { departmentId: departmentId || null }] as const,
  positionsAll: () => ['master', 'positions'] as const,
  shifts: () => ['master', 'shifts'] as const,
  holidays: (year?: number) => ['master', 'holidays', { year: year ?? null }] as const,
  holidaysAll: () => ['master', 'holidays'] as const,
  leaveTypes: () => ['master', 'leave-types'] as const,
  companyUsers: () => ['admin', 'users'] as const,
}

export function getMasterMutationErrorMessage(
  err: unknown,
  entityLabel: string,
  fallback: string,
): string {
  if (err instanceof ApiRequestError && err.status === 409) {
    const code = isApiErrorDetail(err.error) ? err.error.code : undefined
    if (code === 'RESOURCE_IN_USE') {
      return `Cannot delete this ${entityLabel} because it is still referenced by active employees or related records.`
    }
    if (code === 'LAST_COMPANY_ADMIN') {
      return 'At least one Company Admin must remain assigned to this organization.'
    }
    if (code === 'CONFLICT') {
      return `A ${entityLabel} with the same unique details already exists.`
    }
    return err.message || `Conflict: this ${entityLabel} cannot be modified right now.`
  }
  return getApiErrorMessage(err, fallback)
}

// --- Branches ---

export function useBranchesQuery() {
  return useQuery({
    queryKey: MASTER_QUERY_KEYS.branches(),
    queryFn: listBranches,
  })
}

export function useCreateBranchMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: BranchPayload) => createBranch(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.branches() })
      toast.success('Branch created', {
        description: `${created.name} (${created.radius_meters}m geofence) is ready.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create branch', {
        description: getMasterMutationErrorMessage(err, 'branch', 'Unable to create branch.'),
      })
    },
  })
}

export function useUpdateBranchMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: BranchPayload }) =>
      updateBranch(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.branches() })
      toast.success('Branch updated', {
        description: `Saved geofence settings for ${updated.name}.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update branch', {
        description: getMasterMutationErrorMessage(err, 'branch', 'Unable to update branch.'),
      })
    },
  })
}

export function useDeleteBranchMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteBranch(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.branches() })
      toast.success('Branch deleted', {
        description: 'The branch has been removed from this company.',
      })
    },
    onError: (err) => {
      toast.error('Cannot delete branch', {
        description: getMasterMutationErrorMessage(err, 'branch', 'Unable to delete branch.'),
      })
    },
  })
}

// --- Departments ---

export function useDepartmentsQuery() {
  return useQuery({
    queryKey: MASTER_QUERY_KEYS.departments(),
    queryFn: listDepartments,
  })
}

export function useCreateDepartmentMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: DepartmentPayload) => createDepartment(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.departments() })
      toast.success('Department created', {
        description: `Added department "${created.name}".`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create department', {
        description: getMasterMutationErrorMessage(
          err,
          'department',
          'Unable to create department.',
        ),
      })
    },
  })
}

export function useUpdateDepartmentMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: DepartmentPayload }) =>
      updateDepartment(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.departments() })
      // refresh positions too since they carry denormalized department_name
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.positionsAll() })
      toast.success('Department updated', {
        description: `Renamed department to "${updated.name}".`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update department', {
        description: getMasterMutationErrorMessage(
          err,
          'department',
          'Unable to update department.',
        ),
      })
    },
  })
}

export function useDeleteDepartmentMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteDepartment(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.departments() })
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.positionsAll() })
      toast.success('Department deleted', {
        description: 'The department has been permanently removed.',
      })
    },
    onError: (err) => {
      toast.error('Cannot delete department', {
        description: getMasterMutationErrorMessage(
          err,
          'department',
          'Unable to delete department.',
        ),
      })
    },
  })
}

// --- Positions ---

export function usePositionsQuery(departmentId?: string) {
  return useQuery({
    queryKey: MASTER_QUERY_KEYS.positions(departmentId),
    queryFn: () => listPositions(departmentId),
  })
}

export function useCreatePositionMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: PositionPayload) => createPosition(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.positionsAll() })
      toast.success('Position created', {
        description: `Added "${created.name}" under ${created.department_name}.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create position', {
        description: getMasterMutationErrorMessage(err, 'position', 'Unable to create position.'),
      })
    },
  })
}

export function useUpdatePositionMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: PositionPayload }) =>
      updatePosition(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.positionsAll() })
      toast.success('Position updated', {
        description: `Saved "${updated.name}" (${updated.department_name}).`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update position', {
        description: getMasterMutationErrorMessage(err, 'position', 'Unable to update position.'),
      })
    },
  })
}

export function useDeletePositionMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deletePosition(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.positionsAll() })
      toast.success('Position deleted', {
        description: 'The position has been permanently removed.',
      })
    },
    onError: (err) => {
      toast.error('Cannot delete position', {
        description: getMasterMutationErrorMessage(err, 'position', 'Unable to delete position.'),
      })
    },
  })
}

// --- Shifts ---

export function useShiftsQuery() {
  return useQuery({
    queryKey: MASTER_QUERY_KEYS.shifts(),
    queryFn: listShifts,
  })
}

export function useCreateShiftMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: ShiftPayload) => createShift(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.shifts() })
      toast.success('Shift created', {
        description: `${created.name} (${created.start_time} - ${created.end_time}) is ready.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create shift', {
        description: getMasterMutationErrorMessage(err, 'shift', 'Unable to create shift.'),
      })
    },
  })
}

export function useUpdateShiftMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ShiftPayload }) =>
      updateShift(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.shifts() })
      toast.success('Shift updated', {
        description: `Updated "${updated.name}" schedule.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update shift', {
        description: getMasterMutationErrorMessage(err, 'shift', 'Unable to update shift.'),
      })
    },
  })
}

export function useDeleteShiftMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteShift(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.shifts() })
      toast.success('Shift deleted', {
        description: 'The shift has been permanently removed.',
      })
    },
    onError: (err) => {
      toast.error('Cannot delete shift', {
        description: getMasterMutationErrorMessage(err, 'shift', 'Unable to delete shift.'),
      })
    },
  })
}

// --- Holidays ---

export function useHolidaysQuery(year?: number) {
  return useQuery({
    queryKey: MASTER_QUERY_KEYS.holidays(year),
    queryFn: () => listHolidays(year),
  })
}

export function useCreateHolidayMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: HolidayPayload) => createHoliday(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.holidaysAll() })
      toast.success('Holiday created', {
        description: `Added "${created.name}" on ${created.holiday_date}.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create holiday', {
        description: getMasterMutationErrorMessage(err, 'holiday', 'Unable to create holiday.'),
      })
    },
  })
}

export function useUpdateHolidayMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: HolidayPayload }) =>
      updateHoliday(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.holidaysAll() })
      toast.success('Holiday updated', {
        description: `Saved "${updated.name}" (${updated.holiday_date}).`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update holiday', {
        description: getMasterMutationErrorMessage(err, 'holiday', 'Unable to update holiday.'),
      })
    },
  })
}

export function useDeleteHolidayMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteHoliday(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.holidaysAll() })
      toast.success('Holiday deleted', {
        description: 'The holiday has been permanently removed.',
      })
    },
    onError: (err) => {
      toast.error('Cannot delete holiday', {
        description: getMasterMutationErrorMessage(err, 'holiday', 'Unable to delete holiday.'),
      })
    },
  })
}

// --- Leave Types ---

export function useLeaveTypesQuery() {
  return useQuery({
    queryKey: MASTER_QUERY_KEYS.leaveTypes(),
    queryFn: listLeaveTypes,
  })
}

export function useCreateLeaveTypeMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: LeaveTypePayload) => createLeaveType(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.leaveTypes() })
      toast.success('Leave type created', {
        description: `${created.name} (${created.default_quota} days/year) is ready.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create leave type', {
        description: getMasterMutationErrorMessage(
          err,
          'leave type',
          'Unable to create leave type.',
        ),
      })
    },
  })
}

export function useUpdateLeaveTypeMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: LeaveTypePayload }) =>
      updateLeaveType(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.leaveTypes() })
      toast.success('Leave type updated', {
        description: `Saved "${updated.name}" (${updated.default_quota} days/year).`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update leave type', {
        description: getMasterMutationErrorMessage(
          err,
          'leave type',
          'Unable to update leave type.',
        ),
      })
    },
  })
}

export function useDeleteLeaveTypeMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => deleteLeaveType(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.leaveTypes() })
      toast.success('Leave type deleted', {
        description: 'The leave type has been permanently removed.',
      })
    },
    onError: (err) => {
      toast.error('Cannot delete leave type', {
        description: getMasterMutationErrorMessage(
          err,
          'leave type',
          'Unable to delete leave type.',
        ),
      })
    },
  })
}

// --- Company Users & Roles ---

export function useCompanyUsersQuery() {
  return useQuery({
    queryKey: MASTER_QUERY_KEYS.companyUsers(),
    queryFn: listCompanyUsers,
  })
}

export function useAssignCompanyUserMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: AssignCompanyUserPayload) => assignCompanyUser(payload),
    onSuccess: (member) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.companyUsers() })
      toast.success('User access assigned', {
        description: `${member.email} now has ${member.role} access in this company.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to assign user access', {
        description: getMasterMutationErrorMessage(err, 'company member', 'Unable to assign user.'),
      })
    },
  })
}

export function useUpdateCompanyUserRoleMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: TenantRole }) =>
      updateCompanyUserRole(userId, { role }),
    onSuccess: (member) => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.companyUsers() })
      toast.success('Role updated', {
        description: `${member.email} is now ${member.role}.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update role', {
        description: getMasterMutationErrorMessage(
          err,
          'user role',
          'Unable to update user role.',
        ),
      })
    },
  })
}

export function useRemoveCompanyUserMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (userId: string) => removeCompanyUser(userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: MASTER_QUERY_KEYS.companyUsers() })
      toast.success('Access revoked', {
        description: 'The user has been removed from this company.',
      })
    },
    onError: (err) => {
      toast.error('Cannot revoke user access', {
        description: getMasterMutationErrorMessage(
          err,
          'company member',
          'Unable to remove user.',
        ),
      })
    },
  })
}
