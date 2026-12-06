import { Building2, RefreshCw, ScanFace, UserCheck } from 'lucide-react'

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
              My Profile &amp; Face Enrollment
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Review your employment profile and manage your biometric face registration.
            </p>
          </div>
          <MasterEmptyState
            icon={<UserCheck className="h-6 w-6" aria-hidden="true" />}
            title="No Employee Profile Linked"
            description="Your current user account is not linked to an employee profile in this company. Contact Human Capital (HC) to provision an employee record before enrolling face biometrics."
          />
        </div>
      )
    }

    return (
      <MasterErrorState
        title="Unable to load your profile"
        message={getApiErrorMessage(profileQuery.error, 'Failed to fetch your employee profile.')}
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
              Self-Service Profile
            </Badge>
            <Badge variant={getEmployeeStatusBadgeVariant(profile.status)}>{profile.status}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            My Profile &amp; Face Biometric
          </h1>
          <p className="text-sm text-muted-foreground">
            Verify your workspace assignment and register your face biometric for geofence webcam
            attendance.
          </p>
          <ReportsToLabel
            reportsToId={profile.reports_to_id}
            reportsToName={profile.reports_to_name}
            canLinkToDetail={canLinkToDetail}
            unassignedHint={
              isHC
                ? 'Set your Reports To in your employee profile'
                : 'Ask HC to assign your direct manager'
            }
            unassignedAction={
              isHC ? { label: 'Open employee profile', to: `/employees/${profile.id}` } : undefined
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
          Refresh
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
              {profile.has_face_enrolled ? 'Attendance Face Ready' : 'Face Enrollment Required'}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ProfileRow label="Branch Office" value={profile.branch.name} />
          <ProfileRow label="Department" value={profile.department_name} />
          <ProfileRow label="Position" value={profile.position_name} />
          <ProfileRow
            label="Work Shift"
            value={`${profile.shift_name} (${profile.shift_start_time} - ${profile.shift_end_time})`}
          />
          <ProfileRow
            label="Employment Type"
            value={getEmploymentTypeLabel(profile.employment_status)}
          />
          <ProfileRow label="Join Date" value={formatEmployeeDate(profile.join_date)} />
          <ProfileRow label="Direct Manager" value={profile.reports_to_name ?? 'Not assigned'} />
          <ProfileRow label="PTKP Tax Status" value={profile.bank_tax?.ptkp_status ?? 'TK/0'} />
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
              ? getApiErrorMessage(directReportsQuery.error, 'Failed to load your direct reports.')
              : undefined
          }
          onRetry={() => {
            void directReportsQuery.refetch()
          }}
          description="Employees who report directly to you for leave, attendance corrections, and KPI reviews."
        />
      ) : null}

      <FaceEnrollmentWidget
        isEnrolled={profile.has_face_enrolled}
        currentPhotoUrl={profile.face_photo_url}
        employeeName={profile.full_name}
        isSubmitting={enrollMyFaceMutation.isPending}
        title="Self-Service Face Enrollment"
        description="Position only your face inside the camera frame. Once 1 face is detected, click Register Face to save your template."
        onEnroll={(payload) => enrollMyFaceMutation.mutateAsync(payload)}
        onDelete={() => deleteMyFaceMutation.mutateAsync()}
        isDeleting={deleteMyFaceMutation.isPending}
      />
    </div>
  )
}
