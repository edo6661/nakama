export type AssetCategory = 'LAPTOP' | 'PHONE' | 'ACCESS_CARD' | 'OTHER'

export type AssetStatus = 'AVAILABLE' | 'ASSIGNED' | 'MAINTENANCE' | 'RETIRED'

export interface CompanyAsset {
  id: string
  company_id: string
  asset_code: string
  name: string
  category: AssetCategory
  serial_number: string | null
  status: AssetStatus
  assigned_to_employee_id: string | null
  assigned_to_employee_name?: string | null
  assigned_to_employee_code?: string | null
  assigned_at: string | null
  returned_at: string | null
  notes: string | null
  created_at: string
  updated_at: string
}

export interface CompanyAssetFilter {
  search?: string
  category?: AssetCategory | 'ALL'
  status?: AssetStatus | 'ALL'
  assigned_to_employee_id?: string
}

export interface UpsertCompanyAssetPayload {
  asset_code: string
  name: string
  category: AssetCategory
  serial_number?: string | null
  status?: Exclude<AssetStatus, 'ASSIGNED'> | AssetStatus
  notes?: string | null
}

export interface AssignCompanyAssetPayload {
  employee_id: string
  notes?: string | null
}

export interface ReturnCompanyAssetPayload {
  status?: 'AVAILABLE' | 'MAINTENANCE' | 'RETIRED'
  notes?: string | null
}
