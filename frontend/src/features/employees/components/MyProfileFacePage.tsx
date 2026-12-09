import { Building2, FileText, History, Laptop, RefreshCw, ScanFace, ScrollText, ShieldAlert, User, UserCheck } from 'lucide-react'
import { type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EmployeeAssetsPanel } from '@/features/assets/components/EmployeeAssetsPanel'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { DirectReportsCard } from '@/features/employees/components/DirectReportsCard'
import { EmployeeAvatar } from '@/features/employees/components/EmployeeAvatar'
import { EmployeeContractsPanel } from '@/features/employees/components/EmployeeContractsPanel'
import {
  EmployeeDisciplinaryPanel,
  isDisciplinaryRecordActive,
} from '@/features/employees/components/EmployeeDisciplinaryPanel'
import { EmployeeDocumentsPanel } from '@/features/employees/components/EmployeeDocumentsPanel'
import { EmployeeMovementsPanel } from '@/features/employees/components/EmployeeMovementsPanel'
import {
  formatEmployeeDate,
  getEmployeeStatusBadgeVariant,
  getEmployeeStatusLabel,
  getEmploymentTypeLabel,
} from '@/features/employees/components/employeeUtils'
import { FaceEnrollmentWidget } from '@/features/employees/components/FaceEnrollmentWidget'
import { OnboardingProgressWidget } from '@/features/employees/components/OnboardingProgressWidget'
import { ReportsToLabel } from '@/features/employees/components/ReportsToLabel'
import {
  useDeleteMyFaceMutation,
  useDirectReportsQuery,
  useEnrollMyFaceMutation,
  useMyDisciplinaryQuery,
  useMyProfileQuery,
} from '@/features/employees/hooks/useEmployees'
import { EmptyState, ErrorState } from '@/components/ui/state-views'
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
  const [searchParams, setSearchParams] = useSearchParams()
  const profileQuery = useMyProfileQuery()
  const profile = profileQuery.data
  const myDisciplinaryQuery = useMyDisciplinaryQuery(Boolean(profile))
  const directReportsQuery = useDirectReportsQuery(Boolean(profile?.is_manager))
  const enrollMyFaceMutation = useEnrollMyFaceMutation()
  const deleteMyFaceMutation = useDeleteMyFaceMutation()

  const isHC = user?.active_role === 'HC'
  const canLinkToDetail = user?.active_role === 'HC' || user?.active_role === 'ADMIN'
  const rawTab = searchParams.get('tab')
  const hasActiveDisciplinary = (myDisciplinaryQuery.data ?? []).some((rec) =>
    isDisciplinaryRecordActive(rec.valid_until),
  )

  const profileTabs = [
    { id: 'profile' as const, label: t('detail.tabs.profile'), icon: User },
    { id: 'documents' as const, label: t('detail.tabs.documents'), icon: FileText },
    { id: 'contracts' as const, label: t('detail.tabs.contracts'), icon: ScrollText },
    { id: 'movements' as const, label: t('detail.tabs.movements'), icon: History },
    { id: 'assets' as const, label: t('detail.tabs.assets'), icon: Laptop },
    ...(hasActiveDisciplinary || rawTab === 'disciplinary'
      ? [{ id: 'disciplinary' as const, label: t('detail.tabs.disciplinary'), icon: ShieldAlert }]
      : []),
  ]
  const activeTab: 'profile' | 'documents' | 'contracts' | 'movements' | 'assets' | 'disciplinary' =
    rawTab === 'documents'
      ? 'documents'
      : rawTab === 'contracts'
        ? 'contracts'
        : rawTab === 'movements'
          ? 'movements'
          : rawTab === 'assets'
            ? 'assets'
            : rawTab === 'disciplinary'
              ? 'disciplinary'
              : 'profile'

  const handleSelectTab = (
    tabId: 'profile' | 'documents' | 'contracts' | 'movements' | 'assets' | 'disciplinary',
  ) => {
    setSearchParams({ tab: tabId }, { replace: true })
  }

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') {
      nextIndex = (index + 1) % profileTabs.length
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (index - 1 + profileTabs.length) % profileTabs.length
    } else if (e.key === 'Home') {
      nextIndex = 0
    } else if (e.key === 'End') {
      nextIndex = profileTabs.length - 1
    }
    if (nextIndex !== null) {
      e.preventDefault()
      const nextTab = profileTabs[nextIndex]
      handleSelectTab(nextTab.id)
      document.getElementById(`my-profile-tab-${nextTab.id}`)?.focus()
    }
  }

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
          <EmptyState
            icon={<UserCheck className="h-6 w-6" aria-hidden="true" />}
            title={t('profile.notLinked.title')}
            description={t('profile.notLinked.description')}
          />
        </div>
      )
    }

    return (
      <ErrorState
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
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {t('profile.title')}
            </h1>
            <Badge variant={getEmployeeStatusBadgeVariant(profile.status)}>
              {getEmployeeStatusLabel(t, profile.status)}
            </Badge>
          </div>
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

      <div
        role="tablist"
        aria-label={t('detail.tabsLabel')}
        className="flex gap-1.5 overflow-x-auto rounded-lg border border-border bg-muted/50 p-1.5"
      >
        {profileTabs.map((tab, index) => {
          const Icon = tab.icon
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`my-profile-tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`my-profile-panel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => handleSelectTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, index)}
              className={cn(
                'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                isActive
                  ? 'border border-border bg-card text-foreground'
                  : 'border border-transparent text-muted-foreground hover:bg-accent/60 hover:text-accent-foreground',
              )}
            >
              <Icon
                className={cn('h-4 w-4', isActive ? 'text-primary' : 'text-muted-foreground')}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
            </button>
          )
        })}
      </div>

      <div
        role="tabpanel"
        id={`my-profile-panel-${activeTab}`}
        aria-labelledby={`my-profile-tab-${activeTab}`}
      >
        {activeTab === 'profile' ? (
          <div className="flex flex-col gap-6">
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
              />
            ) : null}

            <FaceEnrollmentWidget
              isEnrolled={profile.has_face_enrolled}
              currentPhotoUrl={profile.face_photo_url}
              employeeName={profile.full_name}
              isSubmitting={enrollMyFaceMutation.isPending}
              title={t('profile.faceTitle')}
              onEnroll={(payload) => enrollMyFaceMutation.mutateAsync(payload)}
              onDelete={() => deleteMyFaceMutation.mutateAsync()}
              isDeleting={deleteMyFaceMutation.isPending}
            />

            <OnboardingProgressWidget />
          </div>
        ) : activeTab === 'documents' ? (
          <EmployeeDocumentsPanel mode="me" canManage />
        ) : activeTab === 'contracts' ? (
          <EmployeeContractsPanel mode="me" canManage={false} />
        ) : activeTab === 'movements' ? (
          <EmployeeMovementsPanel mode="me" canManage={false} />
        ) : activeTab === 'disciplinary' ? (
          <EmployeeDisciplinaryPanel mode="me" canManage={false} />
        ) : (
          <EmployeeAssetsPanel mode="me" />
        )}
      </div>
    </div>
  )
}
