import type { AIStatusResponse } from '@/features/ai/types/ai.types'
import { apiGet, unwrapApiData } from '@/lib/api'

export async function getAIStatus(): Promise<AIStatusResponse> {
  const res = await apiGet<AIStatusResponse>('/ai/status')
  return unwrapApiData(res.data, 'Unable to load AI status')
}
