import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  createCompany,
  deleteCompany,
  listCompanies,
  updateCompany,
} from '@/features/superadmin/api/superadmin.api'
import type {
  CreateCompanyPayload,
  UpdateCompanyPayload,
} from '@/features/superadmin/types/superadmin.types'
import { notify } from '@/lib/notify'

const COMPANIES_QUERY_KEY = ['superadmin', 'companies'] as const

export function useCompaniesQuery(search: string) {
  const normalizedSearch = search.trim()

  return useQuery({
    queryKey: [...COMPANIES_QUERY_KEY, { search: normalizedSearch }] as const,
    queryFn: () => listCompanies({ search: normalizedSearch, limit: 100 }),
  })
}

export function useCreateCompanyMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: CreateCompanyPayload) => createCompany(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: [...COMPANIES_QUERY_KEY] })
      notify.success('superadmin:toast.created', {
        description: 'superadmin:toast.createdDescription',
        descriptionValues: { name: created.name, code: created.code },
      })
    },
    onError: (err) => {
      notify.error('superadmin:toast.createFailed', {
        error: err,
        description: 'superadmin:toast.createFallback',
      })
    },
  })
}

export interface UpdateCompanyVariables {
  id: string
  payload: UpdateCompanyPayload
}

export function useUpdateCompanyMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ id, payload }: UpdateCompanyVariables) => updateCompany(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: [...COMPANIES_QUERY_KEY] })
      notify.success('superadmin:toast.updated', {
        description: 'superadmin:toast.updatedDescription',
        descriptionValues: { name: updated.name, code: updated.code },
      })
    },
    onError: (err) => {
      notify.error('superadmin:toast.updateFailed', {
        error: err,
        description: 'superadmin:toast.updateFallback',
      })
    },
  })
}

export function useDeleteCompanyMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (id: string) => deleteCompany(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [...COMPANIES_QUERY_KEY] })
      notify.success('superadmin:toast.deleted', {
        description: 'superadmin:toast.deletedDescription',
      })
    },
    onError: (err) => {
      notify.error('superadmin:toast.deleteFailed', {
        error: err,
        description: 'superadmin:toast.deleteFallback',
      })
    },
  })
}
