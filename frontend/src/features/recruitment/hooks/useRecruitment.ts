import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { EMPLOYEE_QUERY_KEYS } from '@/features/employees/hooks/useEmployees'
import {
  applyPublicJob,
  convertApplicantToEmployee,
  createManpowerRequest,
  generateOfferingLetter,
  getApplicantOfferingLetterUrl,
  getApplicantResumeUrl,
  getPublicCareers,
  listApplicants,
  listManpowerRequests,
  publishManpowerRequest,
  reviewManpowerRequest,
  updateApplicantStage,
} from '@/features/recruitment/api/recruitment.api'
import type {
  ApplicantListParams,
  ApplicantStage,
  ApplyPublicJobPayload,
  ConvertToEmployeePayload,
  CreateManpowerRequestPayload,
  GenerateOfferingPayload,
  ManpowerRequestListParams,
  PublishManpowerRequestPayload,
  ReviewManpowerRequestPayload,
  UpdateApplicantStagePayload,
} from '@/features/recruitment/types/recruitment.types'
import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'
import { openExternalUrl } from '@/lib/utils'

export const RECRUITMENT_QUERY_KEYS = {
  all: ['recruitment'] as const,
  publicCareers: (companyCode: string) =>
    ['recruitment', 'public-careers', companyCode.trim().toLowerCase()] as const,
  manpowerRequests: (params: ManpowerRequestListParams = {}) =>
    ['recruitment', 'manpower-requests', params] as const,
  manpowerRequestsAll: () => ['recruitment', 'manpower-requests'] as const,
  applicants: (params: ApplicantListParams = {}) =>
    ['recruitment', 'applicants', params] as const,
  applicantsAll: () => ['recruitment', 'applicants'] as const,
}

export function getRecruitmentErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiRequestError) {
    const detail = isApiErrorDetail(err.error) ? err.error : undefined
    const code = detail?.code

    if (code === 'VALIDATION_ERROR' && detail?.fields) {
      const fieldMessages = Object.entries(detail.fields)
        .map(([field, message]) => `${field}: ${message}`)
        .join('; ')
      if (fieldMessages) {
        return fieldMessages
      }
    }
    if (code === 'FORBIDDEN_ROLE') {
      return err.message || 'You are not authorized to perform this recruitment action.'
    }
    if (code === 'MANPOWER_STATUS_CONFLICT') {
      return err.message || 'This manpower request status cannot be changed right now.'
    }
    if (code === 'APPLICANT_CONVERSION_CONFLICT') {
      return err.message || 'This applicant is not eligible for this action.'
    }
    if (code === 'NIK_CONFLICT') {
      return 'An employee with this NIK already exists in the company.'
    }
    if (code === 'EMPLOYEE_USER_CONFLICT') {
      return 'An active employee profile already exists for this applicant email in this company.'
    }
    if (code === 'STORAGE_UNAVAILABLE') {
      return 'Object storage service is currently unavailable. Please try again later.'
    }
  }
  return getApiErrorMessage(err, fallback)
}

export function usePublicCareersQuery(companyCode: string | undefined, enabled = true) {
  return useQuery({
    queryKey: RECRUITMENT_QUERY_KEYS.publicCareers(companyCode ?? ''),
    queryFn: () => getPublicCareers(companyCode as string),
    enabled: Boolean(companyCode && companyCode.trim()) && enabled,
    retry: (failureCount, error) => {
      if (error instanceof ApiRequestError && error.status === 404) {
        return false
      }
      return failureCount < 2
    },
  })
}

export function useApplyPublicJobMutation(companyCode: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: ApplyPublicJobPayload) => applyPublicJob(companyCode, payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({
        queryKey: RECRUITMENT_QUERY_KEYS.publicCareers(companyCode),
      })
      toast.success('Application submitted', {
        description: `Thank you, ${created.full_name}. Your application has been received.`,
      })
    },
    onError: (err) => {
      toast.error('Application submission failed', {
        description: getRecruitmentErrorMessage(
          err,
          'Unable to submit your application right now.',
        ),
      })
    },
  })
}

export function useManpowerRequestsQuery(
  params: ManpowerRequestListParams = {},
  enabled = true,
) {
  return useQuery({
    queryKey: RECRUITMENT_QUERY_KEYS.manpowerRequests(params),
    queryFn: () => listManpowerRequests(params),
    enabled,
  })
}

export function useCreateManpowerRequestMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (payload: CreateManpowerRequestPayload) => createManpowerRequest(payload),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({
        queryKey: RECRUITMENT_QUERY_KEYS.manpowerRequestsAll(),
      })
      toast.success('Manpower request submitted', {
        description: `Requested ${created.headcount} headcount for ${created.job_title ?? created.position_name ?? 'position'}.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to submit manpower request', {
        description: getRecruitmentErrorMessage(err, 'Unable to submit manpower request.'),
      })
    },
  })
}

export function useReviewManpowerRequestMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ReviewManpowerRequestPayload }) =>
      reviewManpowerRequest(id, payload),
    onSuccess: (reviewed) => {
      void queryClient.invalidateQueries({
        queryKey: RECRUITMENT_QUERY_KEYS.manpowerRequestsAll(),
      })
      toast.success(
        reviewed.status === 'APPROVED'
          ? 'Manpower request approved'
          : 'Manpower request rejected',
        {
          description: `${reviewed.job_title ?? reviewed.position_name ?? 'Request'} has been ${reviewed.status.toLowerCase()}.`,
        },
      )
    },
    onError: (err) => {
      toast.error('Manpower review failed', {
        description: getRecruitmentErrorMessage(err, 'Unable to review manpower request.'),
      })
    },
  })
}

export function usePublishManpowerRequestMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: PublishManpowerRequestPayload }) =>
      publishManpowerRequest(id, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({
        queryKey: RECRUITMENT_QUERY_KEYS.manpowerRequestsAll(),
      })
      toast.success(updated.is_published ? 'Vacancy published' : 'Vacancy moved to draft', {
        description: updated.is_published
          ? 'This position is now visible on the Public Careers portal.'
          : 'This position has been hidden from the Public Careers portal.',
      })
    },
    onError: (err) => {
      toast.error('Failed to update publication status', {
        description: getRecruitmentErrorMessage(err, 'Unable to update vacancy publication.'),
      })
    },
  })
}

export function useApplicantsQuery(params: ApplicantListParams = {}, enabled = true) {
  return useQuery({
    queryKey: RECRUITMENT_QUERY_KEYS.applicants(params),
    queryFn: () => listApplicants(params),
    enabled,
  })
}

export function useOpenApplicantResumeMutation() {
  return useMutation({
    mutationFn: (applicantId: string) => getApplicantResumeUrl(applicantId),
    onSuccess: (res) => {
      if (!openExternalUrl(res.url)) {
        toast.info('Pop-up blocked by browser', {
          description: 'Click Open CV to view the candidate resume.',
          action: {
            label: 'Open CV',
            onClick: () => openExternalUrl(res.url),
          },
        })
      }
    },
    onError: (err) => {
      toast.error('Unable to open resume PDF', {
        description: getRecruitmentErrorMessage(err, 'Failed to generate resume download link.'),
      })
    },
  })
}

export function useOpenOfferingLetterMutation() {
  return useMutation({
    mutationFn: (applicantId: string) => getApplicantOfferingLetterUrl(applicantId),
    onSuccess: (res) => {
      if (!openExternalUrl(res.url)) {
        toast.info('Pop-up blocked by browser', {
          description: 'Click Open PDF to view the offering letter.',
          action: {
            label: 'Open PDF',
            onClick: () => openExternalUrl(res.url),
          },
        })
      }
    },
    onError: (err) => {
      toast.error('Unable to open offering letter PDF', {
        description: getRecruitmentErrorMessage(
          err,
          'Failed to generate offering letter download link.',
        ),
      })
    },
  })
}

export function useUpdateApplicantStageMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      applicantId,
      payload,
    }: {
      applicantId: string
      payload: UpdateApplicantStagePayload
    }) => updateApplicantStage(applicantId, payload),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: RECRUITMENT_QUERY_KEYS.applicantsAll() })
      void queryClient.invalidateQueries({
        queryKey: RECRUITMENT_QUERY_KEYS.manpowerRequestsAll(),
      })
      const stageLabels: Record<ApplicantStage, string> = {
        APPLIED: 'Applied',
        SCREENING: 'Screening',
        INTERVIEW: 'Interview',
        OFFERING: 'Offering',
        HIRED: 'Hired',
        REJECTED: 'Rejected',
      }
      toast.success('Candidate stage updated', {
        description: `${updated.full_name} moved to ${stageLabels[updated.stage]}.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to update stage', {
        description: getRecruitmentErrorMessage(err, 'Unable to update candidate stage.'),
      })
    },
  })
}

export function useGenerateOfferingLetterMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      applicantId,
      payload,
    }: {
      applicantId: string
      payload: GenerateOfferingPayload
    }) => generateOfferingLetter(applicantId, payload),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: RECRUITMENT_QUERY_KEYS.applicantsAll() })
      const opened = openExternalUrl(result.offering_letter_url)
      toast.success('Offering letter generated', {
        description: opened
          ? `PDF offering letter for ${result.applicant.full_name} is ready.`
          : `Offering letter for ${result.applicant.full_name} is ready (pop-up blocked).`,
        action: opened
          ? undefined
          : {
              label: 'Open PDF',
              onClick: () => openExternalUrl(result.offering_letter_url),
            },
      })
    },
    onError: (err) => {
      toast.error('Failed to generate offering letter', {
        description: getRecruitmentErrorMessage(
          err,
          'Unable to generate offering letter PDF.',
        ),
      })
    },
  })
}

export function useConvertApplicantToEmployeeMutation() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      applicantId,
      payload,
    }: {
      applicantId: string
      payload: ConvertToEmployeePayload
    }) => convertApplicantToEmployee(applicantId, payload),
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: RECRUITMENT_QUERY_KEYS.applicantsAll() })
      void queryClient.invalidateQueries({
        queryKey: RECRUITMENT_QUERY_KEYS.manpowerRequestsAll(),
      })
      void queryClient.invalidateQueries({ queryKey: EMPLOYEE_QUERY_KEYS.lists() })
      toast.success('Candidate onboarded as employee', {
        description: `${result.employee.full_name} (${result.employee.nik}) is now an active employee.`,
      })
    },
    onError: (err) => {
      toast.error('Failed to convert candidate to employee', {
        description: getRecruitmentErrorMessage(
          err,
          'Unable to complete employee onboarding.',
        ),
      })
    },
  })
}
