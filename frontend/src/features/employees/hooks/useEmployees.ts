import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import { ATTENDANCE_QUERY_KEYS } from '@/features/attendance/hooks/useAttendance'
import {
  createEmployee,
  createEmployeeOnboardingTask,
  deleteEmployee,
  deleteEmployeeDocument,
  deleteEmployeeFace,
  deleteEmployeeOnboardingTask,
  deleteMyDocument,
  deleteMyFace,
  enrollEmployeeFace,
  enrollMyFace,
  getEmployeeById,
  getEmployeeSalary,
  getMyProfile,
  listAllEmployees,
  listDirectReports,
  listEmployeeDocuments,
  listEmployeeOnboardingTasks,
  listEmployees,
  listMyDocuments,
  listMyOnboardingTasks,
  toggleEmployeeOnboardingTask,
  toggleMyOnboardingTask,
  updateEmployee,
  uploadEmployeeDocument,
  uploadMyDocument,
  upsertEmployeeBankTax,
  upsertEmployeeSalary,
} from '@/features/employees/api/employee.api'
import type {
  CreateEmployeePayload,
  CreateOnboardingTaskPayload,
  EmployeeListParams,
  FaceEnrollmentPayload,
  UpdateEmployeePayload,
  UploadEmployeeDocumentPayload,
  UpsertBankTaxPayload,
  UpsertSalaryPayload,
} from '@/features/employees/types/employee.types'
import { ApiRequestError, getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'

export const EMPLOYEE_QUERY_KEYS = {
  all: ['employees'] as const,
  list: (params: EmployeeListParams) => ['employees', 'list', params] as const,
  orgChart: (params: Omit<EmployeeListParams, 'limit' | 'offset'>) =>
    ['employees', 'org-chart', params] as const,
  orgCharts: () => ['employees', 'org-chart'] as const,
  lists: () => ['employees', 'list'] as const,
  directReports: () => ['employees', 'direct-reports'] as const,
  details: () => ['employees', 'detail'] as const,
  detail: (id: string) => ['employees', 'detail', id] as const,
  salary: (id: string) => ['employees', 'salary', id] as const,
  me: () => ['employees', 'me'] as const,
  documents: (id: string) => ['employees', 'documents', id] as const,
  myDocuments: () => ['employees', 'documents', 'me'] as const,
  onboarding: (id: string) => ['employees', 'onboarding', id] as const,
  myOnboarding: () => ['employees', 'onboarding', 'me'] as const,
}

export function getEmployeeErrorMessage(err: unknown, fallback: string): string {
  return getApiErrorMessage(err, fallback)
}

export function useEmployeesQuery(params: EmployeeListParams = {}, enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.list(params),
    queryFn: () => listEmployees(params),
    enabled,
  })
}

export function useOrgChartEmployeesQuery(
  params: Omit<EmployeeListParams, 'limit' | 'offset'> = {},
  enabled = true,
) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.orgChart(params),
    queryFn: () => listAllEmployees(params),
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
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.orgCharts() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.details() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.directReports() })
      notify.success('employees:toast.created.title', {
        description: 'employees:toast.created.description',
        descriptionValues: { name: created.full_name, nik: created.nik },
      })
    },
    onError: (err) => {
      notify.error('employees:toast.created.failedTitle', {
        description: 'employees:toast.created.failedFallback',
        error: err,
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
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.orgCharts() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.details() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.directReports() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.me() })
      notify.success('employees:toast.updated.title', {
        description: 'employees:toast.updated.description',
        descriptionValues: { name: updated.full_name },
      })
    },
    onError: (err) => {
      notify.error('employees:toast.updated.failedTitle', {
        description: 'employees:toast.updated.failedFallback',
        error: err,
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
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.orgCharts() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.details() })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.directReports() })
      queryClient.removeQueries({ queryKey: EMPLOYEE_QUERY_KEYS.detail(employeeId) })
      queryClient.removeQueries({ queryKey: EMPLOYEE_QUERY_KEYS.salary(employeeId) })
      notify.success('employees:toast.deleted.title', {
        description: 'employees:toast.deleted.description',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.deleted.failedTitle', {
        description: 'employees:toast.deleted.failedFallback',
        error: err,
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
      notify.success('employees:toast.bankTax.title', {
        description: 'employees:toast.bankTax.description',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.bankTax.failedTitle', {
        description: 'employees:toast.bankTax.failedFallback',
        error: err,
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
      notify.success('employees:toast.salary.title', {
        description: 'employees:toast.salary.description',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.salary.failedTitle', {
        description: 'employees:toast.salary.failedFallback',
        error: err,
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
      notify.success('employees:toast.face.enrolledTitle', {
        description: 'employees:toast.face.enrolledDescription',
        descriptionValues: { dim: result.embedding_dim },
      })
    },
    onError: (err) => {
      notify.error('employees:toast.face.enrollFailedTitle', {
        description: 'employees:toast.face.enrollFailedFallback',
        error: err,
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
      notify.success('employees:toast.face.selfRegisteredTitle', {
        description: 'employees:toast.face.selfRegisteredDescription',
        descriptionValues: { dim: result.embedding_dim },
      })
    },
    onError: (err) => {
      notify.error('employees:toast.face.enrollFailedTitle', {
        description: 'employees:toast.face.selfEnrollFailedFallback',
        error: err,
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
      notify.success(
        result.was_enrolled ? 'employees:toast.face.deletedTitle' : 'employees:toast.face.noneTitle',
        {
          description: result.was_enrolled
            ? 'employees:toast.face.deletedDescription'
            : 'employees:toast.face.noneDescription',
        },
      )
    },
    onError: (err) => {
      notify.error('employees:toast.face.deleteFailedTitle', {
        description: 'employees:toast.face.deleteFailedFallback',
        error: err,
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
      notify.success(
        result.was_enrolled ? 'employees:toast.face.deletedTitle' : 'employees:toast.face.noneTitle',
        {
          description: result.was_enrolled
            ? 'employees:toast.face.selfDeletedDescription'
            : 'employees:toast.face.selfNoneDescription',
        },
      )
    },
    onError: (err) => {
      notify.error('employees:toast.face.deleteFailedTitle', {
        description: 'employees:toast.face.selfDeleteFailedFallback',
        error: err,
      })
    },
  })
}

export function useEmployeeDocumentsQuery(employeeId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.documents(employeeId ?? ''),
    queryFn: () => listEmployeeDocuments(employeeId!),
    enabled: Boolean(employeeId) && enabled,
  })
}

export function useMyDocumentsQuery(enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.myDocuments(),
    queryFn: () => listMyDocuments(),
    enabled,
  })
}

function invalidateDocumentQueries(queryClient: QueryClient, employeeId?: string) {
  void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.myDocuments() })
  if (employeeId) {
    void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.documents(employeeId) })
  }
}

export function useUploadEmployeeDocumentMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UploadEmployeeDocumentPayload) =>
      uploadEmployeeDocument(employeeId, payload),
    onSuccess: () => {
      invalidateDocumentQueries(queryClient, employeeId)
      notify.success('employees:toast.documents.uploadedTitle', {
        description: 'employees:toast.documents.uploadedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.documents.uploadFailedTitle', {
        description: 'employees:toast.documents.uploadFailedFallback',
        error: err,
      })
    },
  })
}

export function useUploadMyDocumentMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UploadEmployeeDocumentPayload) => uploadMyDocument(payload),
    onSuccess: (doc) => {
      invalidateDocumentQueries(queryClient, doc.employee_id)
      notify.success('employees:toast.documents.uploadedTitle', {
        description: 'employees:toast.documents.uploadedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.documents.uploadFailedTitle', {
        description: 'employees:toast.documents.uploadFailedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteEmployeeDocumentMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (docId: string) => deleteEmployeeDocument(employeeId, docId),
    onSuccess: () => {
      invalidateDocumentQueries(queryClient, employeeId)
      notify.success('employees:toast.documents.deletedTitle', {
        description: 'employees:toast.documents.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.documents.deleteFailedTitle', {
        description: 'employees:toast.documents.deleteFailedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteMyDocumentMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (docId: string) => deleteMyDocument(docId),
    onSuccess: () => {
      invalidateDocumentQueries(queryClient)
      notify.success('employees:toast.documents.deletedTitle', {
        description: 'employees:toast.documents.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.documents.deleteFailedTitle', {
        description: 'employees:toast.documents.deleteFailedFallback',
        error: err,
      })
    },
  })
}

function invalidateOnboardingQueries(queryClient: QueryClient, employeeId?: string) {
  void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.myOnboarding() })
  if (employeeId) {
    void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.onboarding(employeeId) })
  }
}

export function useMyOnboardingTasksQuery(enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.myOnboarding(),
    queryFn: async () => {
      try {
        return await listMyOnboardingTasks()
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 404) {
          return []
        }
        throw err
      }
    },
    enabled,
    retry: (failureCount, error) => {
      if (error instanceof ApiRequestError && error.status === 404) {
        return false
      }
      return failureCount < 2
    },
  })
}

export function useEmployeeOnboardingTasksQuery(employeeId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.onboarding(employeeId ?? ''),
    queryFn: () => listEmployeeOnboardingTasks(employeeId as string),
    enabled: Boolean(employeeId) && enabled,
  })
}

export function useToggleMyOnboardingTaskMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, isDone }: { taskId: string; isDone: boolean }) =>
      toggleMyOnboardingTask(taskId, isDone),
    onSuccess: (updated) => {
      invalidateOnboardingQueries(queryClient, updated.employee_id)
      notify.success(
        updated.is_done
          ? 'employees:toast.onboarding.completedTitle'
          : 'employees:toast.onboarding.reopenedTitle',
      )
    },
    onError: (err) => {
      notify.error('employees:toast.onboarding.toggleFailedTitle', {
        description: 'employees:toast.onboarding.toggleFailedFallback',
        error: err,
      })
    },
  })
}

export function useCreateEmployeeOnboardingTaskMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateOnboardingTaskPayload) =>
      createEmployeeOnboardingTask(employeeId, payload),
    onSuccess: () => {
      invalidateOnboardingQueries(queryClient, employeeId)
      notify.success('employees:toast.onboarding.createdTitle', {
        description: 'employees:toast.onboarding.createdDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.onboarding.createFailedTitle', {
        description: 'employees:toast.onboarding.createFailedFallback',
        error: err,
      })
    },
  })
}

export function useToggleEmployeeOnboardingTaskMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ taskId, isDone }: { taskId: string; isDone: boolean }) =>
      toggleEmployeeOnboardingTask(employeeId, taskId, isDone),
    onSuccess: (updated) => {
      invalidateOnboardingQueries(queryClient, employeeId)
      notify.success(
        updated.is_done
          ? 'employees:toast.onboarding.completedTitle'
          : 'employees:toast.onboarding.reopenedTitle',
      )
    },
    onError: (err) => {
      notify.error('employees:toast.onboarding.toggleFailedTitle', {
        description: 'employees:toast.onboarding.toggleFailedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteEmployeeOnboardingTaskMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (taskId: string) => deleteEmployeeOnboardingTask(employeeId, taskId),
    onSuccess: () => {
      invalidateOnboardingQueries(queryClient, employeeId)
      notify.success('employees:toast.onboarding.deletedTitle', {
        description: 'employees:toast.onboarding.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.onboarding.deleteFailedTitle', {
        description: 'employees:toast.onboarding.deleteFailedFallback',
        error: err,
      })
    },
  })
}
