import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { ATTENDANCE_QUERY_KEYS } from '@/features/attendance/hooks/useAttendance'
import {
  createEmployee,
  deleteEmployee,
  deleteEmployeeFace,
  deleteMyFace,
  enrollEmployeeFace,
  enrollMyFace,
  getEmployeeById,
  getEmployeeSalary,
  getMyProfile,
  listDirectReports,
  listEmployees,
  updateEmployee,
  upsertEmployeeBankTax,
  upsertEmployeeSalary,
} from '@/features/employees/api/employee.api'
import type {
  CreateEmployeePayload,
  EmployeeListParams,
  FaceEnrollmentPayload,
  UpdateEmployeePayload,
  UpsertBankTaxPayload,
  UpsertSalaryPayload,
} from '@/features/employees/types/employee.types'
import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'

export const EMPLOYEE_QUERY_KEYS = {
  all: ['employees'] as const,
  list: (params: EmployeeListParams) => ['employees', 'list', params] as const,
  lists: () => ['employees', 'list'] as const,
  directReports: () => ['employees', 'direct-reports'] as const,
  details: () => ['employees', 'detail'] as const,
  detail: (id: string) => ['employees', 'detail', id] as const,
  salary: (id: string) => ['employees', 'salary', id] as const,
  me: () => ['employees', 'me'] as const,
}

export function getEmployeeErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiRequestError && err.status === 409) {
    const code = isApiErrorDetail(err.error) ? err.error.code : undefined
    if (code === 'EMPLOYEE_NIK_CONFLICT') {
      return 'An employee with this NIK already exists in this company.'
    }
    if (code === 'EMPLOYEE_USER_CONFLICT') {
      return 'This user account is already linked to another employee profile.'
    }
    if (code === 'USER_EMAIL_CONFLICT') {
      return 'This email belongs to an account in another tenant company.'
    }
    if (code === 'RESOURCE_IN_USE') {
      return 'This employee cannot be deleted because they are still referenced by active records.'
    }
  }
  return getApiErrorMessage(err, fallback)
}

export function useEmployeesQuery(params: EmployeeListParams = {}, enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.list(params),
    queryFn: () => listEmployees(params),
    enabled,
  })
}

export function useDirectReportsQuery(enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.directReports(),
    queryFn: listDirectReports,
    enabled,
  })
}

export function useEmployeeDetailQuery(id: string | undefined, enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.detail(id ?? ''),
    queryFn: () => getEmployeeById(id as string),
    enabled: Boolean(id) && enabled,
  })
}

export function useMyProfileQuery(enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.me(),
    queryFn: getMyProfile,
    enabled,
    retry: (failureCount, error) => {
      if (error instanceof ApiRequestError && error.status === 404) {
        return false
      }
      return failureCount < 2
    },
  })
}

export function useEmployeeSalaryQuery(id: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.salary(id ?? ''),
    queryFn: () => getEmployeeSalary(id as string),
    // strict guard: never fetch salary unless caller confirms HC role
    enabled: Boolean(id) && enabled,
  })
}

export function useCreateEmployeeMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateEmployeePayload) => createEmployee(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.lists() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.details() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.directReports() })
      toast.success('Employee onboarded', {
        description: `${created.full_name} (${created.nik}) has been added to the directory.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create employee', {
        description: getEmployeeErrorMessage(err, 'Unable to create employee profile.'),
      })
    },
  })
}

export function useUpdateEmployeeMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpdateEmployeePayload) => updateEmployee(employeeId, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.lists() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.details() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.directReports() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.me() })
      toast.success('Employee updated', {
        description: `Saved profile changes for ${updated.full_name}.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update employee', {
        description: getEmployeeErrorMessage(err, 'Unable to update employee profile.'),
      })
    },
  })
}

export function useDeleteEmployeeMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (employeeId: string) => deleteEmployee(employeeId),
    onSuccess: (_, employeeId) => {
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.lists() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.details() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.directReports() })
      queryClient.removeQueries({ queryKey: EMPLOYEE_QUERY_KEYS.detail(employeeId) })
      queryClient.removeQueries({ queryKey: EMPLOYEE_QUERY_KEYS.salary(employeeId) })
      toast.success('Employee deleted', {
        description: 'Employee profile and associated records were permanently removed.',
      })
    },
    onError: (err) => {
      toast.error('Failed to delete employee', {
        description: getEmployeeErrorMessage(err, 'Unable to delete employee.'),
      })
    },
  })
}

export function useUpsertBankTaxMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpsertBankTaxPayload) => upsertEmployeeBankTax(employeeId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.detail(employeeId) })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.me() })
      toast.success('Bank & tax settings saved', {
        description: 'Bank account, NPWP, PTKP, and BPJS details have been updated.',
      })
    },
    onError: (err) => {
      toast.error('Failed to update bank & tax', {
        description: getEmployeeErrorMessage(err, 'Unable to save bank and tax details.'),
      })
    },
  })
}

export function useUpsertSalaryMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpsertSalaryPayload) => upsertEmployeeSalary(employeeId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.salary(employeeId) })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.detail(employeeId) })
      toast.success('Salary configuration saved', {
        description: 'Basic salary and fixed allowance have been updated.',
      })
    },
    onError: (err) => {
      toast.error('Failed to update salary', {
        description: getEmployeeErrorMessage(err, 'Unable to save salary configuration.'),
      })
    },
  })
}

// today's attendance card reads face enrollment, so it must refresh alongside profile caches
function invalidateFaceQueries(queryClient: QueryClient, employeeId?: string) {
  void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.lists() })
  void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.me() })
  void queryClient.invalidateQueries({ queryKey: ATTENDANCE_QUERY_KEYS.today() })
  if (employeeId) {
    void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.detail(employeeId) })
  }
}

export function useEnrollEmployeeFaceMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: FaceEnrollmentPayload) => enrollEmployeeFace(employeeId, payload),
    onSuccess: (result) => {
      invalidateFaceQueries(queryClient, employeeId)
      toast.success('Face biometric enrolled', {
        description: `Registered ${result.embedding_dim}-dimension face template and master photo.`,
      })
    },
    onError: (err) => {
      toast.error('Face enrollment failed', {
        description: getEmployeeErrorMessage(err, 'Unable to enroll employee face biometric.'),
      })
    },
  })
}

export function useEnrollMyFaceMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: FaceEnrollmentPayload) => enrollMyFace(payload),
    onSuccess: (result) => {
      invalidateFaceQueries(queryClient, result.employee_id)
      toast.success('Face biometric registered', {
        description: `Saved your ${result.embedding_dim}-dimension face template for attendance.`,
      })
    },
    onError: (err) => {
      toast.error('Face enrollment failed', {
        description: getEmployeeErrorMessage(err, 'Unable to enroll your face biometric.'),
      })
    },
  })
}

export function useDeleteEmployeeFaceMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => deleteEmployeeFace(employeeId),
    onSuccess: (result) => {
      invalidateFaceQueries(queryClient, employeeId)
      toast.success(result.was_enrolled ? 'Face biometric deleted' : 'No face biometric to delete', {
        description: result.was_enrolled
          ? 'Master photo and template removed. A new face must be registered before clock-in.'
          : 'This employee had no master face enrolled.',
      })
    },
    onError: (err) => {
      toast.error('Failed to delete face biometric', {
        description: getEmployeeErrorMessage(err, 'Unable to delete employee face biometric.'),
      })
    },
  })
}

export function useDeleteMyFaceMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => deleteMyFace(),
    onSuccess: (result) => {
      invalidateFaceQueries(queryClient, result.employee_id)
      toast.success(result.was_enrolled ? 'Face biometric deleted' : 'No face biometric to delete', {
        description: result.was_enrolled
          ? 'Your master photo and template were removed. Register a new face before clocking in.'
          : 'You had no master face enrolled.',
      })
    },
    onError: (err) => {
      toast.error('Failed to delete face biometric', {
        description: getEmployeeErrorMessage(err, 'Unable to delete your face biometric.'),
      })
    },
  })
}
