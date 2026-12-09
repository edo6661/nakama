import { useQuery } from '@tanstack/react-query'

import { verifyDocumentByCode } from '@/features/verify/api/verify.api'

export function useVerifyDocumentQuery(code: string) {
  const trimmed = code.trim()
  return useQuery({
    queryKey: ['public-verify', trimmed],
    queryFn: () => verifyDocumentByCode(trimmed),
    enabled: trimmed.length > 0,
    retry: false,
    staleTime: 60_000,
  })
}
