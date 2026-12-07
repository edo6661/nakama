import { useQuery } from '@tanstack/react-query'

import { getAIStatus } from '@/features/ai/api/ai.api'

export const AI_QUERY_KEYS = {
  status: ['ai', 'status'] as const,
}

export function useAIStatusQuery(enabled = true) {
  return useQuery({
    queryKey: AI_QUERY_KEYS.status,
    queryFn: getAIStatus,
    enabled,
    staleTime: 60_000,
    retry: false,
  })
}
