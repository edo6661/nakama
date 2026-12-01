import type {
  AssignCompanyUserPayload,
  Branch,
  BranchPayload,
  CompanyUser,
  Department,
  DepartmentPayload,
  Holiday,
  HolidayPayload,
  LeaveType,
  LeaveTypePayload,
  Position,
  PositionPayload,
  Shift,
  ShiftPayload,
  UpdateCompanyUserRolePayload,
} from '@/features/master-data/types/master.types'
import { apiClient, unwrapApiData } from '@/lib/api'
import type { ApiEnvelope } from '@/types/api'

// --- Branches ---

export async function listBranches(): Promise<Branch[]> {
  const response = await apiClient.get<ApiEnvelope<Branch[]>>('/master/branches')
  return unwrapApiData(response.data.data, 'Empty branches response from server')
}

export async function createBranch(payload: BranchPayload): Promise<Branch> {
  const response = await apiClient.post<ApiEnvelope<Branch>>('/master/branches', payload)
  return unwrapApiData(response.data.data, 'Empty create branch response from server')
}

export async function updateBranch(id: string, payload: BranchPayload): Promise<Branch> {
  const response = await apiClient.put<ApiEnvelope<Branch>>(`/master/branches/${id}`, payload)
  return unwrapApiData(response.data.data, 'Empty update branch response from server')
}

export async function deleteBranch(id: string): Promise<void> {
  await apiClient.delete<ApiEnvelope<null>>(`/master/branches/${id}`)
}

// --- Departments ---

export async function listDepartments(): Promise<Department[]> {
  const response = await apiClient.get<ApiEnvelope<Department[]>>('/master/departments')
  return unwrapApiData(response.data.data, 'Empty departments response from server')
}

export async function createDepartment(payload: DepartmentPayload): Promise<Department> {
  const response = await apiClient.post<ApiEnvelope<Department>>('/master/departments', payload)
  return unwrapApiData(response.data.data, 'Empty create department response from server')
}

export async function updateDepartment(
  id: string,
  payload: DepartmentPayload,
): Promise<Department> {
  const response = await apiClient.put<ApiEnvelope<Department>>(
    `/master/departments/${id}`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty update department response from server')
}

export async function deleteDepartment(id: string): Promise<void> {
  await apiClient.delete<ApiEnvelope<null>>(`/master/departments/${id}`)
}

// --- Positions ---

export async function listPositions(departmentId?: string): Promise<Position[]> {
  const trimmedDeptId = departmentId?.trim()
  const response = await apiClient.get<ApiEnvelope<Position[]>>('/master/positions', {
    params: trimmedDeptId ? { department_id: trimmedDeptId } : undefined,
  })
  return unwrapApiData(response.data.data, 'Empty positions response from server')
}

export async function createPosition(payload: PositionPayload): Promise<Position> {
  const response = await apiClient.post<ApiEnvelope<Position>>('/master/positions', payload)
  return unwrapApiData(response.data.data, 'Empty create position response from server')
}

export async function updatePosition(id: string, payload: PositionPayload): Promise<Position> {
  const response = await apiClient.put<ApiEnvelope<Position>>(`/master/positions/${id}`, payload)
  return unwrapApiData(response.data.data, 'Empty update position response from server')
}

export async function deletePosition(id: string): Promise<void> {
  await apiClient.delete<ApiEnvelope<null>>(`/master/positions/${id}`)
}

// --- Shifts ---

export async function listShifts(): Promise<Shift[]> {
  const response = await apiClient.get<ApiEnvelope<Shift[]>>('/master/shifts')
  return unwrapApiData(response.data.data, 'Empty shifts response from server')
}

export async function createShift(payload: ShiftPayload): Promise<Shift> {
  const response = await apiClient.post<ApiEnvelope<Shift>>('/master/shifts', payload)
  return unwrapApiData(response.data.data, 'Empty create shift response from server')
}

export async function updateShift(id: string, payload: ShiftPayload): Promise<Shift> {
  const response = await apiClient.put<ApiEnvelope<Shift>>(`/master/shifts/${id}`, payload)
  return unwrapApiData(response.data.data, 'Empty update shift response from server')
}

export async function deleteShift(id: string): Promise<void> {
  await apiClient.delete<ApiEnvelope<null>>(`/master/shifts/${id}`)
}

// --- Holidays ---

export async function listHolidays(year?: number): Promise<Holiday[]> {
  const response = await apiClient.get<ApiEnvelope<Holiday[]>>('/master/holidays', {
    params: year ? { year } : undefined,
  })
  return unwrapApiData(response.data.data, 'Empty holidays response from server')
}

export async function createHoliday(payload: HolidayPayload): Promise<Holiday> {
  const response = await apiClient.post<ApiEnvelope<Holiday>>('/master/holidays', payload)
  return unwrapApiData(response.data.data, 'Empty create holiday response from server')
}

export async function updateHoliday(id: string, payload: HolidayPayload): Promise<Holiday> {
  const response = await apiClient.put<ApiEnvelope<Holiday>>(`/master/holidays/${id}`, payload)
  return unwrapApiData(response.data.data, 'Empty update holiday response from server')
}

export async function deleteHoliday(id: string): Promise<void> {
  await apiClient.delete<ApiEnvelope<null>>(`/master/holidays/${id}`)
}

// --- Leave Types ---

export async function listLeaveTypes(): Promise<LeaveType[]> {
  const response = await apiClient.get<ApiEnvelope<LeaveType[]>>('/master/leave-types')
  return unwrapApiData(response.data.data, 'Empty leave types response from server')
}

export async function createLeaveType(payload: LeaveTypePayload): Promise<LeaveType> {
  const response = await apiClient.post<ApiEnvelope<LeaveType>>('/master/leave-types', payload)
  return unwrapApiData(response.data.data, 'Empty create leave type response from server')
}

export async function updateLeaveType(id: string, payload: LeaveTypePayload): Promise<LeaveType> {
  const response = await apiClient.put<ApiEnvelope<LeaveType>>(
    `/master/leave-types/${id}`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty update leave type response from server')
}

export async function deleteLeaveType(id: string): Promise<void> {
  await apiClient.delete<ApiEnvelope<null>>(`/master/leave-types/${id}`)
}

// --- Company Users & Roles ---

export async function listCompanyUsers(): Promise<CompanyUser[]> {
  const response = await apiClient.get<ApiEnvelope<CompanyUser[]>>('/admin/users')
  return unwrapApiData(response.data.data, 'Empty company users response from server')
}

export async function assignCompanyUser(payload: AssignCompanyUserPayload): Promise<CompanyUser> {
  const response = await apiClient.post<ApiEnvelope<CompanyUser>>('/admin/users', payload)
  return unwrapApiData(response.data.data, 'Empty assign user response from server')
}

export async function updateCompanyUserRole(
  userId: string,
  payload: UpdateCompanyUserRolePayload,
): Promise<CompanyUser> {
  const response = await apiClient.put<ApiEnvelope<CompanyUser>>(
    `/admin/users/${userId}/role`,
    payload,
  )
  return unwrapApiData(response.data.data, 'Empty update user role response from server')
}

export async function removeCompanyUser(userId: string): Promise<void> {
  await apiClient.delete<ApiEnvelope<null>>(`/admin/users/${userId}`)
}
