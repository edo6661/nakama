import { UserCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { EmployeeAvatar } from '@/features/employees/components/EmployeeAvatar'

export interface ReportsToLabelProps {
  reportsToId: string | null
  reportsToName: string | null
  canLinkToDetail: boolean
  unassignedHint?: string
  unassignedAction?: {
    label: string
    to: string
  }
}

export function ReportsToLabel({
  reportsToId,
  reportsToName,
  canLinkToDetail,
  unassignedHint,
  unassignedAction,
}: ReportsToLabelProps) {
  const { t } = useTranslation('employees')
  const hasManager = Boolean(reportsToId && reportsToName)

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
        <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {t('reportsTo.label')}
      </span>

      {hasManager && reportsToId && reportsToName ? (
        <span className="inline-flex items-center gap-1.5">
          <EmployeeAvatar
            name={reportsToName}
            photoUrl={null}
            size="sm"
            previewable={false}
            className="h-6 w-6 text-[10px]"
          />
          {canLinkToDetail ? (
            <Link
              to={`/employees/${reportsToId}`}
              className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline sm:min-h-0"
            >
              {reportsToName}
            </Link>
          ) : (
            <span className="font-semibold text-foreground">{reportsToName}</span>
          )}
        </span>
      ) : (
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-muted-foreground">{t('reportsTo.notAssigned')}</span>
          {unassignedHint ? (
            <span className="text-xs text-muted-foreground">&middot; {unassignedHint}</span>
          ) : null}
          {unassignedAction ? (
            <Link
              to={unassignedAction.to}
              className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline sm:min-h-0"
            >
              {unassignedAction.label}
            </Link>
          ) : null}
        </span>
      )}
    </div>
  )
}
