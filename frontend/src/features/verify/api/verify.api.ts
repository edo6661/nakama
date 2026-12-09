import type { DocumentVerificationResult } from '@/features/verify/types/verify.types'
import { apiGet, unwrapApiData } from '@/lib/api'

export async function verifyDocumentByCode(code: string): Promise<DocumentVerificationResult> {
  const res = await apiGet<DocumentVerificationResult>(
    `/public/verify/${encodeURIComponent(code.trim())}`,
  )
  return unwrapApiData(res.data, 'Unable to verify document')
}
