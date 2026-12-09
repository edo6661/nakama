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
  UpdateEmployeePayload,
  UploadEmployeeDocumentPayload,
  UpsertBankTaxPayload,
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
