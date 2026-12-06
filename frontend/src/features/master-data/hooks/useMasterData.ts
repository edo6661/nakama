import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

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
import { getTenantRoleLabel } from '@/features/master-data/components/masterFormUtils'
import i18n from '@/i18n'
import { getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'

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
  _entityLabel: string,
  fallback: string,
): string {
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
      notify.success('masterData:toast.branch.created', {
        description: 'masterData:toast.branch.createdDescription',
        descriptionValues: { name: created.name, radius: created.radius_meters },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.branch.createFailed', {
        error: err,
        description: 'masterData:toast.branch.createFallback',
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
      notify.success('masterData:toast.branch.updated', {
        description: 'masterData:toast.branch.updatedDescription',
        descriptionValues: { name: updated.name },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.branch.updateFailed', {
        error: err,
        description: 'masterData:toast.branch.updateFallback',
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
      notify.success('masterData:toast.branch.deleted', {
        description: 'masterData:toast.branch.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.branch.deleteFailed', {
        error: err,
        description: 'masterData:toast.branch.deleteFallback',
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
      notify.success('masterData:toast.department.created', {
        description: 'masterData:toast.department.createdDescription',
        descriptionValues: { name: created.name },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.department.createFailed', {
        error: err,
        description: 'masterData:toast.department.createFallback',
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
      notify.success('masterData:toast.department.updated', {
        description: 'masterData:toast.department.updatedDescription',
        descriptionValues: { name: updated.name },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.department.updateFailed', {
        error: err,
        description: 'masterData:toast.department.updateFallback',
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
      notify.success('masterData:toast.department.deleted', {
        description: 'masterData:toast.department.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.department.deleteFailed', {
        error: err,
        description: 'masterData:toast.department.deleteFallback',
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
      notify.success('masterData:toast.position.created', {
        description: 'masterData:toast.position.createdDescription',
        descriptionValues: { name: created.name, department: created.department_name },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.position.createFailed', {
        error: err,
        description: 'masterData:toast.position.createFallback',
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
      notify.success('masterData:toast.position.updated', {
        description: 'masterData:toast.position.updatedDescription',
        descriptionValues: { name: updated.name, department: updated.department_name },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.position.updateFailed', {
        error: err,
        description: 'masterData:toast.position.updateFallback',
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
      notify.success('masterData:toast.position.deleted', {
        description: 'masterData:toast.position.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.position.deleteFailed', {
        error: err,
        description: 'masterData:toast.position.deleteFallback',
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
      notify.success('masterData:toast.shift.created', {
        description: 'masterData:toast.shift.createdDescription',
        descriptionValues: { name: created.name, start: created.start_time, end: created.end_time },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.shift.createFailed', {
        error: err,
        description: 'masterData:toast.shift.createFallback',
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
      notify.success('masterData:toast.shift.updated', {
        description: 'masterData:toast.shift.updatedDescription',
        descriptionValues: { name: updated.name },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.shift.updateFailed', {
        error: err,
        description: 'masterData:toast.shift.updateFallback',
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
      notify.success('masterData:toast.shift.deleted', {
        description: 'masterData:toast.shift.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.shift.deleteFailed', {
        error: err,
        description: 'masterData:toast.shift.deleteFallback',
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
      notify.success('masterData:toast.holiday.created', {
        description: 'masterData:toast.holiday.createdDescription',
        descriptionValues: { name: created.name, date: created.holiday_date },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.holiday.createFailed', {
        error: err,
        description: 'masterData:toast.holiday.createFallback',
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
      notify.success('masterData:toast.holiday.updated', {
        description: 'masterData:toast.holiday.updatedDescription',
        descriptionValues: { name: updated.name, date: updated.holiday_date },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.holiday.updateFailed', {
        error: err,
        description: 'masterData:toast.holiday.updateFallback',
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
      notify.success('masterData:toast.holiday.deleted', {
        description: 'masterData:toast.holiday.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.holiday.deleteFailed', {
        error: err,
        description: 'masterData:toast.holiday.deleteFallback',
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
      notify.success('masterData:toast.leaveType.created', {
        description: 'masterData:toast.leaveType.createdDescription',
        descriptionValues: { name: created.name, quota: created.default_quota },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.leaveType.createFailed', {
        error: err,
        description: 'masterData:toast.leaveType.createFallback',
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
      notify.success('masterData:toast.leaveType.updated', {
        description: 'masterData:toast.leaveType.updatedDescription',
        descriptionValues: { name: updated.name, quota: updated.default_quota },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.leaveType.updateFailed', {
        error: err,
        description: 'masterData:toast.leaveType.updateFallback',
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
      notify.success('masterData:toast.leaveType.deleted', {
        description: 'masterData:toast.leaveType.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.leaveType.deleteFailed', {
        error: err,
        description: 'masterData:toast.leaveType.deleteFallback',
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
      notify.success('masterData:toast.users.assigned', {
        description: 'masterData:toast.users.assignedDescription',
        descriptionValues: {
          email: member.email,
          role: getTenantRoleLabel(i18n.getFixedT(null, 'masterData'), member.role),
        },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.users.assignFailed', {
        error: err,
        description: 'masterData:toast.users.assignFallback',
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
      notify.success('masterData:toast.users.roleUpdated', {
        description: 'masterData:toast.users.roleUpdatedDescription',
        descriptionValues: {
          email: member.email,
          role: getTenantRoleLabel(i18n.getFixedT(null, 'masterData'), member.role),
        },
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.users.roleUpdateFailed', {
        error: err,
        description: 'masterData:toast.users.roleUpdateFallback',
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
      notify.success('masterData:toast.users.revoked', {
        description: 'masterData:toast.users.revokedDescription',
      })
    },
    onError: (err) => {
      notify.error('masterData:toast.users.revokeFailed', {
        error: err,
        description: 'masterData:toast.users.revokeFallback',
      })
    },
  })
}
