import { Building2, RefreshCw, ScanFace, UserCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { DirectReportsCard } from '@/features/employees/components/DirectReportsCard'
import { EmployeeAvatar } from '@/features/employees/components/EmployeeAvatar'
import {
  formatEmployeeDate,
  getEmployeeStatusBadgeVariant,
  getEmployeeStatusLabel,
  getEmploymentTypeLabel,
} from '@/features/employees/components/employeeUtils'
import { FaceEnrollmentWidget } from '@/features/employees/components/FaceEnrollmentWidget'
import { ReportsToLabel } from '@/features/employees/components/ReportsToLabel'
import {
  useDeleteMyFaceMutation,
  useDirectReportsQuery,
  useEnrollMyFaceMutation,
  useMyProfileQuery,
} from '@/features/employees/hooks/useEmployees'
import { MasterEmptyState, MasterErrorState } from '@/features/master-data/components/MasterStateViews'
import { ApiRequestError, getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'

function ProfileRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border bg-muted/20 p-3">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground">{value || '-'}</span>
    </div>
  )
}

export function MyProfileFacePage() {
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const profileQuery = useMyProfileQuery()
  const profile = profileQuery.data
  const directReportsQuery = useDirectReportsQuery(Boolean(profile?.is_manager))
  const enrollMyFaceMutation = useEnrollMyFaceMutation()
  const deleteMyFaceMutation = useDeleteMyFaceMutation()

  const isHC = user?.active_role === 'HC'
  const canLinkToDetail = user?.active_role === 'HC' || user?.active_role === 'ADMIN'

  if (profileQuery.isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    )
  }

  if (profileQuery.isError) {
    const isNotFound =
      profileQuery.error instanceof ApiRequestError && profileQuery.error.status === 404

    if (isNotFound) {
      return (
        <div className="flex flex-col gap-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {t('profile.notLinked.pageTitle')}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t('profile.notLinked.pageSubtitle')}
            </p>
          </div>
          <MasterEmptyState
            icon={<UserCheck className="h-6 w-6" aria-hidden="true" />}
            title={t('profile.notLinked.title')}
            description={t('profile.notLinked.description')}
          />
        </div>
      )
    }

    return (
      <MasterErrorState
        title={t('profile.loadErrorTitle')}
        message={getApiErrorMessage(profileQuery.error, t('profile.loadErrorFallback'))}
        onRetry={() => {
          void profileQuery.refetch()
        }}
      />
    )
  }

  if (!profile) {
    return null
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <Badge variant="secondary">
              <UserCheck className="h-3 w-3" aria-hidden="true" />
              {t('profile.badge')}
            </Badge>
            <Badge variant={getEmployeeStatusBadgeVariant(profile.status)}>
              {getEmployeeStatusLabel(t, profile.status)}
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('profile.title')}
          </h1>
          <p className="text-sm text-muted-foreground">{t('profile.subtitle')}</p>
          <ReportsToLabel
            reportsToId={profile.reports_to_id}
            reportsToName={profile.reports_to_name}
            canLinkToDetail={canLinkToDetail}
            unassignedHint={
              isHC ? t('profile.unassignedHintHc') : t('profile.unassignedHintEmployee')
            }
            unassignedAction={
              isHC
                ? { label: t('profile.openProfile'), to: `/employees/${profile.id}` }
                : undefined
            }
          />
        </div>

        <Button
          variant="outline"
          onClick={() => {
            void profileQuery.refetch()
          }}
          disabled={profileQuery.isFetching}
        >
          <RefreshCw
            className={cn('h-4 w-4', profileQuery.isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          {tCommon('actions.refresh')}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <EmployeeAvatar
                name={profile.full_name}
                photoUrl={profile.face_photo_url}
                size="lg"
              />
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
                  {profile.full_name}
                </CardTitle>
                <CardDescription className="mt-1">
                  <span className="font-mono">{profile.nik}</span> &middot; {profile.email}
                </CardDescription>
              </div>
            </div>
            <Badge variant={profile.has_face_enrolled ? 'success' : 'warning'}>
              <ScanFace className="h-3.5 w-3.5" aria-hidden="true" />
              {profile.has_face_enrolled ? t('profile.faceReady') : t('profile.faceRequired')}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ProfileRow label={t('profile.fields.branch')} value={profile.branch.name} />
          <ProfileRow label={t('profile.fields.department')} value={profile.department_name} />
          <ProfileRow label={t('profile.fields.position')} value={profile.position_name} />
          <ProfileRow
            label={t('profile.fields.shift')}
            value={`${profile.shift_name} (${profile.shift_start_time} - ${profile.shift_end_time})`}
          />
          <ProfileRow
            label={t('profile.fields.employmentType')}
            value={getEmploymentTypeLabel(t, profile.employment_status)}
          />
          <ProfileRow
            label={t('profile.fields.joinDate')}
            value={formatEmployeeDate(profile.join_date)}
          />
          <ProfileRow
            label={t('profile.fields.directManager')}
            value={profile.reports_to_name ?? t('profile.fields.notAssigned')}
          />
          <ProfileRow
            label={t('profile.fields.ptkp')}
            value={profile.bank_tax?.ptkp_status ?? 'TK/0'}
          />
        </CardContent>
      </Card>

      {profile.is_manager ? (
        <DirectReportsCard
          items={directReportsQuery.data ?? []}
          canLinkToDetail={canLinkToDetail}
          isLoading={directReportsQuery.isLoading}
          isError={directReportsQuery.isError}
          errorMessage={
            directReportsQuery.error
              ? getApiErrorMessage(
                  directReportsQuery.error,
                  t('profile.directReportsLoadFailed'),
                )
              : undefined
          }
          onRetry={() => {
            void directReportsQuery.refetch()
          }}
          description={t('profile.directReportsDescription')}
        />
      ) : null}

      <FaceEnrollmentWidget
        isEnrolled={profile.has_face_enrolled}
        currentPhotoUrl={profile.face_photo_url}
        employeeName={profile.full_name}
        isSubmitting={enrollMyFaceMutation.isPending}
        title={t('profile.faceTitle')}
        description={t('profile.faceDescription')}
        onEnroll={(payload) => enrollMyFaceMutation.mutateAsync(payload)}
        onDelete={() => deleteMyFaceMutation.mutateAsync()}
        isDeleting={deleteMyFaceMutation.isPending}
      />
    </div>
  )
}
