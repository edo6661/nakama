export type VerifiableDocumentType = 'PAYSLIP' | 'OFFERING_LETTER'

export interface DocumentVerificationResult {
  valid: boolean
  document_type: VerifiableDocumentType
  company_name: string
  recipient_name: string
  issued_at: string | null
  period_label?: string | null
  position_title?: string | null
}
