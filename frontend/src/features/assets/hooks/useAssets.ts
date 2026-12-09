import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  assignAsset,
  createAsset,
  deleteAsset,
  listAssets,
  listEmployeeAssets,
  listMyAssets,
  returnAsset,
  updateAsset,
} from '@/features/assets/api/assets.api'
import type {
  AssignCompanyAssetPayload,
  CompanyAssetFilter,
  ReturnCompanyAssetPayload,
  UpsertCompanyAssetPayload,
} from '@/features/assets/types/assets.types'

export const assetKeys = {
  all: ['assets'] as const,
  list: (filter?: CompanyAssetFilter) => [...assetKeys.all, 'list', filter ?? {}] as const,
  employee: (employeeId: string) => [...assetKeys.all, 'employee', employeeId] as const,
  me: () => [...assetKeys.all, 'me'] as const,
}

export function useAssets(filter?: CompanyAssetFilter, enabled = true) {
  return useQuery({
    queryKey: assetKeys.list(filter),
    queryFn: () => listAssets(filter),
    enabled,
  })
}

export function useEmployeeAssets(employeeId: string, enabled = true) {
  return useQuery({
    queryKey: assetKeys.employee(employeeId),
    queryFn: () => listEmployeeAssets(employeeId),
    enabled: Boolean(employeeId) && enabled,
  })
}

export function useMyAssets(enabled = true) {
  return useQuery({
    queryKey: assetKeys.me(),
    queryFn: listMyAssets,
    enabled,
  })
}

export function useCreateAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: UpsertCompanyAssetPayload) => createAsset(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: assetKeys.all })
    },
  })
}

export function useUpdateAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ assetId, payload }: { assetId: string; payload: UpsertCompanyAssetPayload }) =>
      updateAsset(assetId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: assetKeys.all })
    },
  })
}

export function useAssignAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ assetId, payload }: { assetId: string; payload: AssignCompanyAssetPayload }) =>
      assignAsset(assetId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: assetKeys.all })
    },
  })
}

export function useReturnAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ assetId, payload }: { assetId: string; payload?: ReturnCompanyAssetPayload }) =>
      returnAsset(assetId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: assetKeys.all })
    },
  })
}

export function useDeleteAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (assetId: string) => deleteAsset(assetId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: assetKeys.all })
    },
  })
}
