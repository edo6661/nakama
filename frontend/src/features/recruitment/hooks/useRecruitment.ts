import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { DASHBOARD_QUERY_KEYS } from '@/features/dashboard/hooks/useDashboard'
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
  parsePublicCV,
  publishManpowerRequest,
  reviewManpowerRequest,
  updateApplicantStage,
} from '@/features/recruitment/api/recruitment.api'
import { getApplicantStageLabel } from '@/features/recruitment/components/recruitmentUtils'
import type {
  ApplicantListParams,
  ApplyPublicJobPayload,
  ConvertToEmployeePayload,
  CreateManpowerRequestPayload,
  GenerateOfferingPayload,
  ManpowerRequestListParams,
  PublishManpowerRequestPayload,
  ReviewManpowerRequestPayload,
  UpdateApplicantStagePayload,
} from '@/features/recruitment/types/recruitment.types'
import i18n from '@/i18n'
import { ApiRequestError, getApiErrorMessage } from '@/lib/api'
import { notify } from '@/lib/notify'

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

export function useParsePublicCVMutation(companyCode: string) {
  return useMutation({
    mutationFn: ({
      file,
      lang,
      signal,
    }: {
      file: File
      lang: 'en' | 'id'
      signal?: AbortSignal
    }) => parsePublicCV(companyCode, { file, lang }, signal),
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
      notify.success('careers:toast.submitted.title', {
        description: 'careers:toast.submitted.description',
        descriptionValues: { name: created.full_name },
      })
    },
    onError: (err) => {
      notify.error('careers:toast.failed', {
        description: 'careers:error.submitToast',
        error: err,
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
      void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
      notify.success('recruitment:toast.manpowerSubmitted.title', {
        description: 'recruitment:toast.manpowerSubmitted.description',
        descriptionValues: {
          headcount: created.headcount,
          title:
            created.job_title ?? created.position_name ?? i18n.t('recruitment:fallback.position'),
        },
      })
    },
    onError: (err) => {
      notify.error('recruitment:toast.manpowerSubmitFailed', {
        description: 'recruitment:error.submitManpower',
        error: err,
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
      void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
      const approved = reviewed.status === 'APPROVED'
      notify.success(
        approved
          ? 'recruitment:toast.reviewApproved.title'
          : 'recruitment:toast.reviewRejected.title',
        {
          description: approved
            ? 'recruitment:toast.reviewApproved.description'
            : 'recruitment:toast.reviewRejected.description',
          descriptionValues: {
            title:
              reviewed.job_title ??
              reviewed.position_name ??
              i18n.t('recruitment:fallback.request'),
          },
        },
      )
    },
    onError: (err) => {
      notify.error('recruitment:toast.reviewFailed', {
        description: 'recruitment:error.reviewManpower',
        error: err,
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
      if (updated.is_published) {
        notify.success('recruitment:toast.published.title', {
          description: 'recruitment:toast.published.description',
        })
        return
      }
      notify.success('recruitment:toast.unpublished.title', {
        description: 'recruitment:toast.unpublished.description',
      })
    },
    onError: (err) => {
      notify.error('recruitment:toast.publishFailed', {
        description: 'recruitment:error.publishVacancy',
        error: err,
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
  })
}

export function useOpenOfferingLetterMutation() {
  return useMutation({
    mutationFn: (applicantId: string) => getApplicantOfferingLetterUrl(applicantId),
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
      void queryClient.invalidateQueries({ queryKey: DASHBOARD_QUERY_KEYS.sidebarCountsRoot() })
      notify.success('recruitment:toast.stageUpdated.title', {
        description: 'recruitment:toast.stageUpdated.description',
        descriptionValues: {
          name: updated.full_name,
          stage: getApplicantStageLabel(i18n.getFixedT(null, 'recruitment'), updated.stage),
        },
      })
    },
    onError: (err) => {
      notify.error('recruitment:toast.stageFailed', {
        description: 'recruitment:error.updateStage',
        error: err,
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
      notify.success('recruitment:toast.offerGenerated.title', {
        description: 'recruitment:toast.offerGenerated.description',
        descriptionValues: { name: result.applicant.full_name },
      })
    },
    onError: (err) => {
      notify.error('recruitment:toast.offerFailed', {
        description: 'recruitment:error.generateOffer',
        error: err,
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
      notify.success('recruitment:toast.converted.title', {
        description: 'recruitment:toast.converted.description',
        descriptionValues: { name: result.employee.full_name, nik: result.employee.nik },
      })
    },
    onError: (err) => {
      notify.error('recruitment:toast.convertFailed', {
        description: 'recruitment:error.convert',
        error: err,
      })
    },
  })
}
