import type {
  CreateEmployeePayload,
  Employee,
  EmployeeBankTax,
  EmployeeDetail,
  EmployeeDocument,
  EmployeeListParams,
  EmployeeListResult,
  EmployeeSalary,
  FaceClearResult,
  FaceEnrollmentPayload,
  FaceEnrollmentResult,
  CreateOnboardingTaskPayload,
  DisciplinaryRecord,
  EmployeeContract,
  EmployeeMovement,
  OnboardingTask,
  UpdateEmployeePayload,
  UploadEmployeeDocumentPayload,
  UpsertBankTaxPayload,
  UpsertDisciplinaryPayload,
  UpsertEmployeeContractPayload,
  UpsertEmployeeMovementPayload,
  UpsertSalaryPayload,
} from '@/features/employees/types/employee.types'
import { apiClient, unwrapApiData } from '@/lib/api'
import type { ApiEnvelope } from '@/types/api'

function buildFaceEnrollmentFormData(payload: FaceEnrollmentPayload): FormData {
  const formData = new FormData()
  formData.append('photo', payload.photo, 'face-enrollment.jpg')
  formData.append('face_embedding', JSON.stringify(payload.descriptor))
  return formData
}

export async function listEmployees(params: EmployeeListParams = {}): Promise<EmployeeListResult> {
  const queryParams: Record<string, string | number> = {}
  if (params.search?.trim()) {
    queryParams.search = params.search.trim()
  }
  if (params.department_id?.trim()) {
    queryParams.department_id = params.department_id.trim()
  }
  if (params.branch_id?.trim()) {
    queryParams.branch_id = params.branch_id.trim()
  }
  if (params.reports_to_id?.trim()) {
    queryParams.reports_to_id = params.reports_to_id.trim()
  }
  if (params.status?.trim()) {
    queryParams.status = params.status.trim()
  }
  if (typeof params.limit === 'number') {
    queryParams.limit = params.limit
  }
  if (typeof params.offset === 'number') {
    queryParams.offset = params.offset
  }

  const response = await apiClient.get<ApiEnvelope<EmployeeListResult>>('/employees', {
    params: queryParams,
  })
  return unwrapApiData(response.data.data, 'Empty employees response from server')
}

const ORG_CHART_BATCH_LIMIT = 100
const ORG_CHART_MAX_ITEMS = 500

export interface AllEmployeesResult {
  items: Employee[]
  total: number
  truncated: boolean
}

export async function listAllEmployees(
  params: Omit<EmployeeListParams, 'limit' | 'offset'> = {},
): Promise<AllEmployeesResult> {
  const first = await listEmployees({
    ...params,
    limit: ORG_CHART_BATCH_LIMIT,
    offset: 0,
  })

  if (first.total <= first.items.length || first.items.length === 0) {
    return {
      items: first.items,
      total: first.total,
      truncated: false,
    }
  }

  const targetTotal = Math.min(first.total, ORG_CHART_MAX_ITEMS)
  const seenIds = new Set(first.items.map((item) => item.id))
  const collected = [...first.items]
  let offset = first.items.length

  while (offset < targetTotal) {
    const page = await listEmployees({
      ...params,
      limit: ORG_CHART_BATCH_LIMIT,
      offset,
    })
    if (page.items.length === 0) {
      break
    }
    for (const item of page.items) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id)
        collected.push(item)
      }
    }
    offset += page.items.length
  }

  return {
    items: collected,
    total: first.total,
    truncated: first.total > collected.length,
  }
}

export async function listDirectReports(): Promise<Employee[]> {
  const response = await apiClient.get<ApiEnvelope<Employee[]>>('/employees/direct-reports')
  return unwrapApiData(response.data.data, 'Empty direct reports response from server')
}

export async function getMyProfile(): Promise<EmployeeDetail> {
  const response = await apiClient.get<ApiEnvelope<EmployeeDetail>>('/employees/me')
  return unwrapApiData(response.data.data, 'Empty profile response from server')
}

export async function getEmployeeById(id: string): Promise<EmployeeDetail> {
  const response = await apiClient.get<ApiEnvelope<EmployeeDetail>>(`/employees/${id}`)
  return unwrapApiData(response.data.data, 'Empty employee detail response from server')
}

export async function createEmployee(payload: CreateEmployeePayload): Promise<EmployeeDetail> {
  const response = await apiClient.post<ApiEnvelope<EmployeeDetail>>('/employees', payload)
  return unwrapApiData(response.data.data, 'Empty create employee response from server')
}

export async function updateEmployee(
  id: string,
  payload: UpdateEmployeePayload,
): Promise<EmployeeDetail> {
  const response = await apiClient.put<ApiEnvelope<EmployeeDetail>>(`/employees/${id}`, payload)
  return unwrapApiData(response.data.data, 'Empty update employee response from server')
}

export async function deleteEmployee(id: string): Promise<void> {
  await apiClient.delete<ApiEnvelope<null>>(`/employees/${id}`)
}

export async function upsertEmployeeBankTax(
  id: string,
  payload: UpsertBankTaxPayload,
): Promise<EmployeeBankTax> {
  const response = await apiClient.put<ApiEnvelope<EmployeeBankTax>>(
    `/employees/${id}/bank-tax`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty bank & tax response from server')
}

export async function getEmployeeSalary(id: string): Promise<EmployeeSalary> {
  const response = await apiClient.get<ApiEnvelope<EmployeeSalary>>(`/employees/${id}/salary`)
  return unwrapApiData(response.data.data, 'Empty employee salary response from server')
}

export async function upsertEmployeeSalary(
  id: string,
  payload: UpsertSalaryPayload,
): Promise<EmployeeSalary> {
  const response = await apiClient.put<ApiEnvelope<EmployeeSalary>>(
    `/employees/${id}/salary`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty update salary response from server')
}

export async function enrollEmployeeFace(
  id: string,
  payload: FaceEnrollmentPayload,
): Promise<FaceEnrollmentResult> {
  const formData = buildFaceEnrollmentFormData(payload)
  const response = await apiClient.post<ApiEnvelope<FaceEnrollmentResult>>(
    `/employees/${id}/face-enrollment`,
    formData,
  )
  return unwrapApiData(response.data.data, 'Empty face enrollment response from server')
}

export async function enrollMyFace(payload: FaceEnrollmentPayload): Promise<FaceEnrollmentResult> {
  const formData = buildFaceEnrollmentFormData(payload)
  const response = await apiClient.post<ApiEnvelope<FaceEnrollmentResult>>(
    '/employees/me/face-enrollment',
    formData,
  )
  return unwrapApiData(response.data.data, 'Empty face enrollment response from server')
}

export async function deleteEmployeeFace(id: string): Promise<FaceClearResult> {
  const response = await apiClient.delete<ApiEnvelope<FaceClearResult>>(
    `/employees/${id}/face-enrollment`,
  )
  return unwrapApiData(response.data.data, 'Empty face deletion response from server')
}

export async function deleteMyFace(): Promise<FaceClearResult> {
  const response = await apiClient.delete<ApiEnvelope<FaceClearResult>>(
    '/employees/me/face-enrollment',
  )
  return unwrapApiData(response.data.data, 'Empty face deletion response from server')
}

export async function listEmployeeDocuments(employeeId: string): Promise<EmployeeDocument[]> {
  const response = await apiClient.get<ApiEnvelope<EmployeeDocument[]>>(
    `/employees/${employeeId}/documents`,
  )
  return response.data.data ?? []
}

export async function listMyDocuments(): Promise<EmployeeDocument[]> {
  const response = await apiClient.get<ApiEnvelope<EmployeeDocument[]>>('/employees/me/documents')
  return response.data.data ?? []
}

function buildDocumentFormData(payload: UploadEmployeeDocumentPayload): FormData {
  const formData = new FormData()
  formData.append('doc_type', payload.doc_type)
  formData.append('title', payload.title)
  formData.append('file', payload.file)
  return formData
}

export async function uploadEmployeeDocument(
  employeeId: string,
  payload: UploadEmployeeDocumentPayload,
): Promise<EmployeeDocument> {
  const response = await apiClient.post<ApiEnvelope<EmployeeDocument>>(
    `/employees/${employeeId}/documents`,
    buildDocumentFormData(payload),
  )
  return unwrapApiData(response.data.data, 'Empty document upload response from server')
}

export async function uploadMyDocument(
  payload: UploadEmployeeDocumentPayload,
): Promise<EmployeeDocument> {
  const response = await apiClient.post<ApiEnvelope<EmployeeDocument>>(
    '/employees/me/documents',
    buildDocumentFormData(payload),
  )
  return unwrapApiData(response.data.data, 'Empty document upload response from server')
}

export async function deleteEmployeeDocument(employeeId: string, docId: string): Promise<void> {
  await apiClient.delete(`/employees/${employeeId}/documents/${docId}`)
}

export async function deleteMyDocument(docId: string): Promise<void> {
  await apiClient.delete(`/employees/me/documents/${docId}`)
}

export async function listMyOnboardingTasks(): Promise<OnboardingTask[]> {
  const response = await apiClient.get<ApiEnvelope<OnboardingTask[]>>(
    '/employees/me/onboarding-tasks',
  )
  return response.data.data ?? []
}

export async function toggleMyOnboardingTask(
  taskId: string,
  isDone: boolean,
): Promise<OnboardingTask> {
  const response = await apiClient.patch<ApiEnvelope<OnboardingTask>>(
    `/employees/me/onboarding-tasks/${taskId}`,
    { is_done: isDone },
  )
  return unwrapApiData(response.data.data, 'Empty onboarding task response from server')
}

export async function listEmployeeOnboardingTasks(employeeId: string): Promise<OnboardingTask[]> {
  const response = await apiClient.get<ApiEnvelope<OnboardingTask[]>>(
    `/employees/${employeeId}/onboarding-tasks`,
  )
  return response.data.data ?? []
}

export async function createEmployeeOnboardingTask(
  employeeId: string,
  payload: CreateOnboardingTaskPayload,
): Promise<OnboardingTask> {
  const response = await apiClient.post<ApiEnvelope<OnboardingTask>>(
    `/employees/${employeeId}/onboarding-tasks`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty create onboarding task response from server')
}

export async function toggleEmployeeOnboardingTask(
  employeeId: string,
  taskId: string,
  isDone: boolean,
): Promise<OnboardingTask> {
  const response = await apiClient.patch<ApiEnvelope<OnboardingTask>>(
    `/employees/${employeeId}/onboarding-tasks/${taskId}`,
    { is_done: isDone },
  )
  return unwrapApiData(response.data.data, 'Empty onboarding task response from server')
}

export async function deleteEmployeeOnboardingTask(
  employeeId: string,
  taskId: string,
): Promise<void> {
  await apiClient.delete(`/employees/${employeeId}/onboarding-tasks/${taskId}`)
}

export async function listEmployeeContracts(employeeId: string): Promise<EmployeeContract[]> {
  const response = await apiClient.get<ApiEnvelope<EmployeeContract[]>>(
    `/employees/${employeeId}/contracts`,
  )
  return response.data.data ?? []
}

export async function listMyContracts(): Promise<EmployeeContract[]> {
  const response = await apiClient.get<ApiEnvelope<EmployeeContract[]>>('/employees/me/contracts')
  return response.data.data ?? []
}

export async function listExpiringContracts(days = 30): Promise<EmployeeContract[]> {
  const response = await apiClient.get<ApiEnvelope<EmployeeContract[]>>('/contracts/expiring', {
    params: { days },
  })
  return response.data.data ?? []
}

function buildContractRequestBody(payload: UpsertEmployeeContractPayload): FormData | Record<string, string | null> {
  if (payload.file) {
    const formData = new FormData()
    formData.append('contract_type', payload.contract_type)
    formData.append('contract_number', payload.contract_number)
    formData.append('start_date', payload.start_date)
    if (payload.end_date) {
      formData.append('end_date', payload.end_date)
    }
    formData.append('status', payload.status)
    if (payload.notes) {
      formData.append('notes', payload.notes)
    }
    formData.append('file', payload.file)
    return formData
  }

  return {
    contract_type: payload.contract_type,
    contract_number: payload.contract_number,
    start_date: payload.start_date,
    end_date: payload.end_date || null,
    status: payload.status,
    notes: payload.notes || null,
  }
}

export async function createEmployeeContract(
  employeeId: string,
  payload: UpsertEmployeeContractPayload,
): Promise<EmployeeContract> {
  const response = await apiClient.post<ApiEnvelope<EmployeeContract>>(
    `/employees/${employeeId}/contracts`,
    buildContractRequestBody(payload),
  )
  return unwrapApiData(response.data.data, 'Empty create contract response from server')
}

export async function updateEmployeeContract(
  employeeId: string,
  contractId: string,
  payload: UpsertEmployeeContractPayload,
): Promise<EmployeeContract> {
  const response = await apiClient.put<ApiEnvelope<EmployeeContract>>(
    `/employees/${employeeId}/contracts/${contractId}`,
    buildContractRequestBody(payload),
  )
  return unwrapApiData(response.data.data, 'Empty update contract response from server')
}

export async function uploadContractDocument(
  employeeId: string,
  contractId: string,
  file: File,
): Promise<EmployeeContract> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiClient.post<ApiEnvelope<EmployeeContract>>(
    `/employees/${employeeId}/contracts/${contractId}/document`,
    formData,
  )
  return unwrapApiData(response.data.data, 'Empty contract document upload response from server')
}

export async function deleteContractDocument(
  employeeId: string,
  contractId: string,
): Promise<EmployeeContract> {
  const response = await apiClient.delete<ApiEnvelope<EmployeeContract>>(
    `/employees/${employeeId}/contracts/${contractId}/document`,
  )
  return unwrapApiData(response.data.data, 'Empty contract document deletion response from server')
}

export async function deleteEmployeeContract(
  employeeId: string,
  contractId: string,
): Promise<void> {
  await apiClient.delete(`/employees/${employeeId}/contracts/${contractId}`)
}

export async function listEmployeeMovements(employeeId: string): Promise<EmployeeMovement[]> {
  const response = await apiClient.get<ApiEnvelope<EmployeeMovement[]>>(
    `/employees/${employeeId}/movements`,
  )
  return response.data.data ?? []
}

export async function listMyMovements(): Promise<EmployeeMovement[]> {
  const response = await apiClient.get<ApiEnvelope<EmployeeMovement[]>>('/employees/me/movements')
  return response.data.data ?? []
}

function buildMovementRequestBody(
  payload: UpsertEmployeeMovementPayload,
): FormData | Record<string, string | null> {
  if (payload.file) {
    const formData = new FormData()
    formData.append('movement_type', payload.movement_type)
    formData.append('effective_date', payload.effective_date)
    formData.append('from_label', payload.from_label)
    formData.append('to_label', payload.to_label)
    if (payload.notes) {
      formData.append('notes', payload.notes)
    }
    formData.append('file', payload.file)
    return formData
  }

  return {
    movement_type: payload.movement_type,
    effective_date: payload.effective_date,
    from_label: payload.from_label,
    to_label: payload.to_label,
    notes: payload.notes || null,
  }
}

export async function createEmployeeMovement(
  employeeId: string,
  payload: UpsertEmployeeMovementPayload,
): Promise<EmployeeMovement> {
  const response = await apiClient.post<ApiEnvelope<EmployeeMovement>>(
    `/employees/${employeeId}/movements`,
    buildMovementRequestBody(payload),
  )
  return unwrapApiData(response.data.data, 'Empty create movement response from server')
}

export async function updateEmployeeMovement(
  employeeId: string,
  movementId: string,
  payload: UpsertEmployeeMovementPayload,
): Promise<EmployeeMovement> {
  const response = await apiClient.put<ApiEnvelope<EmployeeMovement>>(
    `/employees/${employeeId}/movements/${movementId}`,
    buildMovementRequestBody(payload),
  )
  return unwrapApiData(response.data.data, 'Empty update movement response from server')
}

export async function uploadMovementDocument(
  employeeId: string,
  movementId: string,
  file: File,
): Promise<EmployeeMovement> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiClient.post<ApiEnvelope<EmployeeMovement>>(
    `/employees/${employeeId}/movements/${movementId}/document`,
    formData,
  )
  return unwrapApiData(response.data.data, 'Empty movement document upload response from server')
}

export async function deleteMovementDocument(
  employeeId: string,
  movementId: string,
): Promise<EmployeeMovement> {
  const response = await apiClient.delete<ApiEnvelope<EmployeeMovement>>(
    `/employees/${employeeId}/movements/${movementId}/document`,
  )
  return unwrapApiData(response.data.data, 'Empty movement document deletion response from server')
}

export async function deleteEmployeeMovement(
  employeeId: string,
  movementId: string,
): Promise<void> {
  await apiClient.delete(`/employees/${employeeId}/movements/${movementId}`)
}

export async function listEmployeeDisciplinary(employeeId: string): Promise<DisciplinaryRecord[]> {
  const response = await apiClient.get<ApiEnvelope<DisciplinaryRecord[]>>(
    `/employees/${employeeId}/disciplinary`,
  )
  return response.data.data ?? []
}

export async function listMyDisciplinary(): Promise<DisciplinaryRecord[]> {
  const response = await apiClient.get<ApiEnvelope<DisciplinaryRecord[]>>(
    '/employees/me/disciplinary',
  )
  return response.data.data ?? []
}

function buildDisciplinaryRequestBody(
  payload: UpsertDisciplinaryPayload,
): FormData | Record<string, string | null> {
  if (payload.file) {
    const formData = new FormData()
    formData.append('level', payload.level)
    formData.append('issued_date', payload.issued_date)
    if (payload.valid_until) {
      formData.append('valid_until', payload.valid_until)
    }
    formData.append('reason', payload.reason)
    formData.append('file', payload.file)
    return formData
  }

  return {
    level: payload.level,
    issued_date: payload.issued_date,
    valid_until: payload.valid_until || null,
    reason: payload.reason,
  }
}

export async function createEmployeeDisciplinary(
  employeeId: string,
  payload: UpsertDisciplinaryPayload,
): Promise<DisciplinaryRecord> {
  const response = await apiClient.post<ApiEnvelope<DisciplinaryRecord>>(
    `/employees/${employeeId}/disciplinary`,
    buildDisciplinaryRequestBody(payload),
  )
  return unwrapApiData(response.data.data, 'Empty create disciplinary record response from server')
}

export async function updateEmployeeDisciplinary(
  employeeId: string,
  recordId: string,
  payload: UpsertDisciplinaryPayload,
): Promise<DisciplinaryRecord> {
  const response = await apiClient.put<ApiEnvelope<DisciplinaryRecord>>(
    `/employees/${employeeId}/disciplinary/${recordId}`,
    buildDisciplinaryRequestBody(payload),
  )
  return unwrapApiData(response.data.data, 'Empty update disciplinary record response from server')
}

export async function uploadDisciplinaryDocument(
  employeeId: string,
  recordId: string,
  file: File,
): Promise<DisciplinaryRecord> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiClient.post<ApiEnvelope<DisciplinaryRecord>>(
    `/employees/${employeeId}/disciplinary/${recordId}/document`,
    formData,
  )
  return unwrapApiData(
    response.data.data,
    'Empty disciplinary document upload response from server',
  )
}

export async function deleteDisciplinaryDocument(
  employeeId: string,
  recordId: string,
): Promise<DisciplinaryRecord> {
  const response = await apiClient.delete<ApiEnvelope<DisciplinaryRecord>>(
    `/employees/${employeeId}/disciplinary/${recordId}/document`,
  )
  return unwrapApiData(
    response.data.data,
    'Empty disciplinary document deletion response from server',
  )
}

export async function deleteEmployeeDisciplinary(
  employeeId: string,
  recordId: string,
): Promise<void> {
  await apiClient.delete(`/employees/${employeeId}/disciplinary/${recordId}`)
}
