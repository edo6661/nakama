import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  deleteCompanyLogo,
  fetchCompanyProfile,
  updateCompanyProfile,
  uploadCompanyLogo,
} from '@/features/company-settings/api/companySettings.api'
import type { UpdateCompanyProfilePayload } from '@/features/company-settings/types/companySettings.types'
import { notify } from '@/lib/notify'

export const COMPANY_SETTINGS_QUERY_KEYS = {
  all: ['company-settings'] as const,
  profile: () => ['company-settings', 'profile'] as const,
}

export function useCompanyProfileQuery() {
  return useQuery({
    queryKey: COMPANY_SETTINGS_QUERY_KEYS.profile(),
    queryFn: fetchCompanyProfile,
  })
}

export function useUpdateCompanyProfileMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: UpdateCompanyProfilePayload) => updateCompanyProfile(payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(COMPANY_SETTINGS_QUERY_KEYS.profile(), updated)
      notify.success('companySettings:toast.profileUpdated')
    },
  })
}

export function useUploadCompanyLogoMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (file: File) => uploadCompanyLogo(file),
    onSuccess: (updated) => {
      queryClient.setQueryData(COMPANY_SETTINGS_QUERY_KEYS.profile(), updated)
      notify.success('companySettings:toast.logoUploaded')
    },
  })
}

export function useDeleteCompanyLogoMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: deleteCompanyLogo,
    onSuccess: (updated) => {
      queryClient.setQueryData(COMPANY_SETTINGS_QUERY_KEYS.profile(), updated)
      notify.success('companySettings:toast.logoDeleted')
    },
  })
}
