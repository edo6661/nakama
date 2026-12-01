import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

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
import { getApiErrorMessage } from '@/lib/api'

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
      toast.success('Tenant company created', {
        description: `${created.name} (${created.code}) and its initial Company Admin are ready.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to create tenant company', {
        description: getApiErrorMessage(err, 'Unable to create tenant company.'),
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
      toast.success('Tenant company updated', {
        description: `Saved profile and policy settings for ${updated.name} (${updated.code}).`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update tenant company', {
        description: getApiErrorMessage(err, 'Unable to update tenant company.'),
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
      toast.success('Tenant company deleted', {
        description: 'The tenant and all cascaded records have been permanently removed.',
      })
    },
    onError: (err) => {
      toast.error('Failed to delete tenant company', {
        description: getApiErrorMessage(err, 'Unable to delete tenant company.'),
      })
    },
  })
}
