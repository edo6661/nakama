import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'

import { ATTENDANCE_QUERY_KEYS } from '@/features/attendance/hooks/useAttendance'
import {
  createEmployee,
  createEmployeeContract,
  createEmployeeDisciplinary,
  createEmployeeMovement,
  createEmployeeOnboardingTask,
  deleteContractDocument,
  deleteDisciplinaryDocument,
  deleteEmployee,
  deleteEmployeeContract,
  deleteEmployeeDisciplinary,
  deleteEmployeeDocument,
  deleteEmployeeFace,
  deleteEmployeeMovement,
  deleteEmployeeOnboardingTask,
  deleteMovementDocument,
  deleteMyDocument,
  deleteMyFace,
  enrollEmployeeFace,
  enrollMyFace,
  getEmployeeById,
  getEmployeeSalary,
  getMyProfile,
  listAllEmployees,
  listDirectReports,
  listEmployeeContracts,
  listEmployeeDisciplinary,
  listEmployeeDocuments,
  listEmployeeMovements,
  listEmployeeOnboardingTasks,
  listEmployees,
  listExpiringContracts,
  listMyContracts,
  listMyDisciplinary,
  listMyDocuments,
  listMyMovements,
  listMyOnboardingTasks,
  toggleEmployeeOnboardingTask,
  toggleMyOnboardingTask,
  updateEmployee,
  updateEmployeeContract,
  updateEmployeeDisciplinary,
  updateEmployeeMovement,
  uploadContractDocument,
  uploadDisciplinaryDocument,
  uploadEmployeeDocument,
  uploadMovementDocument,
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
  UpsertEmployeeContractPayload,
  UpsertEmployeeMovementPayload,
  UpsertDisciplinaryPayload,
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
  contracts: (id: string) => ['employees', 'contracts', id] as const,
  myContracts: () => ['employees', 'contracts', 'me'] as const,
  movements: (id: string) => ['employees', 'movements', id] as const,
  myMovements: () => ['employees', 'movements', 'me'] as const,
  disciplinary: (id: string) => ['employees', 'disciplinary', id] as const,
  myDisciplinary: () => ['employees', 'disciplinary', 'me'] as const,
  expiringContractsAll: () => ['employees', 'contracts', 'expiring'] as const,
  expiringContracts: (days: number) => ['employees', 'contracts', 'expiring', days] as const,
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

function invalidateContractQueries(queryClient: QueryClient, employeeId?: string) {
  void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.myContracts() })
  void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.expiringContractsAll() })
  if (employeeId) {
    void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.contracts(employeeId) })
  }
}

export function useEmployeeContractsQuery(employeeId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.contracts(employeeId ?? ''),
    queryFn: () => listEmployeeContracts(employeeId as string),
    enabled: Boolean(employeeId) && enabled,
  })
}

export function useMyContractsQuery(enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.myContracts(),
    queryFn: async () => {
      try {
        return await listMyContracts()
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

export function useExpiringContractsQuery(days = 30, enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.expiringContracts(days),
    queryFn: () => listExpiringContracts(days),
    enabled,
  })
}

export function useCreateEmployeeContractMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpsertEmployeeContractPayload) =>
      createEmployeeContract(employeeId, payload),
    onSuccess: () => {
      invalidateContractQueries(queryClient, employeeId)
      notify.success('employees:toast.contracts.createdTitle', {
        description: 'employees:toast.contracts.createdDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.contracts.createFailedTitle', {
        description: 'employees:toast.contracts.createFailedFallback',
        error: err,
      })
    },
  })
}

export function useUpdateEmployeeContractMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      contractId,
      payload,
    }: {
      contractId: string
      payload: UpsertEmployeeContractPayload
    }) => updateEmployeeContract(employeeId, contractId, payload),
    onSuccess: () => {
      invalidateContractQueries(queryClient, employeeId)
      notify.success('employees:toast.contracts.updatedTitle', {
        description: 'employees:toast.contracts.updatedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.contracts.updateFailedTitle', {
        description: 'employees:toast.contracts.updateFailedFallback',
        error: err,
      })
    },
  })
}

export function useUploadContractDocumentMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ contractId, file }: { contractId: string; file: File }) =>
      uploadContractDocument(employeeId, contractId, file),
    onSuccess: () => {
      invalidateContractQueries(queryClient, employeeId)
      notify.success('employees:toast.contracts.documentUploadedTitle', {
        description: 'employees:toast.contracts.documentUploadedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.contracts.documentUploadFailedTitle', {
        description: 'employees:toast.contracts.documentUploadFailedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteContractDocumentMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (contractId: string) => deleteContractDocument(employeeId, contractId),
    onSuccess: () => {
      invalidateContractQueries(queryClient, employeeId)
      notify.success('employees:toast.contracts.documentDeletedTitle', {
        description: 'employees:toast.contracts.documentDeletedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.contracts.documentDeleteFailedTitle', {
        description: 'employees:toast.contracts.documentDeleteFailedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteEmployeeContractMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (contractId: string) => deleteEmployeeContract(employeeId, contractId),
    onSuccess: () => {
      invalidateContractQueries(queryClient, employeeId)
      notify.success('employees:toast.contracts.deletedTitle', {
        description: 'employees:toast.contracts.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.contracts.deleteFailedTitle', {
        description: 'employees:toast.contracts.deleteFailedFallback',
        error: err,
      })
    },
  })
}

function invalidateMovementQueries(queryClient: QueryClient, employeeId?: string) {
  void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.myMovements() })
  if (employeeId) {
    void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.movements(employeeId) })
  }
}

export function useEmployeeMovementsQuery(employeeId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.movements(employeeId ?? ''),
    queryFn: () => listEmployeeMovements(employeeId as string),
    enabled: Boolean(employeeId) && enabled,
  })
}

export function useMyMovementsQuery(enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.myMovements(),
    queryFn: async () => {
      try {
        return await listMyMovements()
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

export function useCreateEmployeeMovementMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpsertEmployeeMovementPayload) =>
      createEmployeeMovement(employeeId, payload),
    onSuccess: () => {
      invalidateMovementQueries(queryClient, employeeId)
      notify.success('employees:toast.movements.createdTitle', {
        description: 'employees:toast.movements.createdDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.movements.createFailedTitle', {
        description: 'employees:toast.movements.createFailedFallback',
        error: err,
      })
    },
  })
}

export function useUpdateEmployeeMovementMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      movementId,
      payload,
    }: {
      movementId: string
      payload: UpsertEmployeeMovementPayload
    }) => updateEmployeeMovement(employeeId, movementId, payload),
    onSuccess: () => {
      invalidateMovementQueries(queryClient, employeeId)
      notify.success('employees:toast.movements.updatedTitle', {
        description: 'employees:toast.movements.updatedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.movements.updateFailedTitle', {
        description: 'employees:toast.movements.updateFailedFallback',
        error: err,
      })
    },
  })
}

export function useUploadMovementDocumentMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ movementId, file }: { movementId: string; file: File }) =>
      uploadMovementDocument(employeeId, movementId, file),
    onSuccess: () => {
      invalidateMovementQueries(queryClient, employeeId)
      notify.success('employees:toast.movements.documentUploadedTitle', {
        description: 'employees:toast.movements.documentUploadedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.movements.documentUploadFailedTitle', {
        description: 'employees:toast.movements.documentUploadFailedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteMovementDocumentMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (movementId: string) => deleteMovementDocument(employeeId, movementId),
    onSuccess: () => {
      invalidateMovementQueries(queryClient, employeeId)
      notify.success('employees:toast.movements.documentDeletedTitle', {
        description: 'employees:toast.movements.documentDeletedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.movements.documentDeleteFailedTitle', {
        description: 'employees:toast.movements.documentDeleteFailedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteEmployeeMovementMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (movementId: string) => deleteEmployeeMovement(employeeId, movementId),
    onSuccess: () => {
      invalidateMovementQueries(queryClient, employeeId)
      notify.success('employees:toast.movements.deletedTitle', {
        description: 'employees:toast.movements.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.movements.deleteFailedTitle', {
        description: 'employees:toast.movements.deleteFailedFallback',
        error: err,
      })
    },
  })
}

export function useEmployeeDisciplinaryQuery(employeeId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.disciplinary(employeeId ?? ''),
    queryFn: () => listEmployeeDisciplinary(employeeId!),
    enabled: Boolean(employeeId) && enabled,
  })
}

export function useMyDisciplinaryQuery(enabled = true) {
  return useQuery({
    queryKey: EMPLOYEE_QUERY_KEYS.myDisciplinary(),
    queryFn: () => listMyDisciplinary(),
    enabled,
  })
}

function invalidateDisciplinaryQueries(queryClient: QueryClient, employeeId?: string) {
  void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.myDisciplinary() })
  if (employeeId) {
    void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.disciplinary(employeeId) })
  }
}

export function useCreateEmployeeDisciplinaryMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpsertDisciplinaryPayload) =>
      createEmployeeDisciplinary(employeeId, payload),
    onSuccess: () => {
      invalidateDisciplinaryQueries(queryClient, employeeId)
      notify.success('employees:toast.disciplinary.createdTitle', {
        description: 'employees:toast.disciplinary.createdDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.disciplinary.createFailedTitle', {
        description: 'employees:toast.disciplinary.createFailedFallback',
        error: err,
      })
    },
  })
}

export function useUpdateEmployeeDisciplinaryMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      recordId,
      payload,
    }: {
      recordId: string
      payload: UpsertDisciplinaryPayload
    }) => updateEmployeeDisciplinary(employeeId, recordId, payload),
    onSuccess: () => {
      invalidateDisciplinaryQueries(queryClient, employeeId)
      notify.success('employees:toast.disciplinary.updatedTitle', {
        description: 'employees:toast.disciplinary.updatedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.disciplinary.updateFailedTitle', {
        description: 'employees:toast.disciplinary.updateFailedFallback',
        error: err,
      })
    },
  })
}

export function useUploadDisciplinaryDocumentMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ recordId, file }: { recordId: string; file: File }) =>
      uploadDisciplinaryDocument(employeeId, recordId, file),
    onSuccess: () => {
      invalidateDisciplinaryQueries(queryClient, employeeId)
      notify.success('employees:toast.disciplinary.documentUploadedTitle', {
        description: 'employees:toast.disciplinary.documentUploadedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.disciplinary.documentUploadFailedTitle', {
        description: 'employees:toast.disciplinary.documentUploadFailedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteDisciplinaryDocumentMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (recordId: string) => deleteDisciplinaryDocument(employeeId, recordId),
    onSuccess: () => {
      invalidateDisciplinaryQueries(queryClient, employeeId)
      notify.success('employees:toast.disciplinary.documentDeletedTitle', {
        description: 'employees:toast.disciplinary.documentDeletedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.disciplinary.documentDeleteFailedTitle', {
        description: 'employees:toast.disciplinary.documentDeleteFailedFallback',
        error: err,
      })
    },
  })
}

export function useDeleteEmployeeDisciplinaryMutation(employeeId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (recordId: string) => deleteEmployeeDisciplinary(employeeId, recordId),
    onSuccess: () => {
      invalidateDisciplinaryQueries(queryClient, employeeId)
      notify.success('employees:toast.disciplinary.deletedTitle', {
        description: 'employees:toast.disciplinary.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('employees:toast.disciplinary.deleteFailedTitle', {
        description: 'employees:toast.disciplinary.deleteFailedFallback',
        error: err,
      })
    },
  })
}
