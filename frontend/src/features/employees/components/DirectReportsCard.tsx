import { AlertCircle, RefreshCw, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EmployeeAvatar } from '@/features/employees/components/EmployeeAvatar'
import {
  getEmployeeStatusBadgeVariant,
  getEmployeeStatusLabel,
} from '@/features/employees/components/employeeUtils'
import type { Employee } from '@/features/employees/types/employee.types'

export interface DirectReportsCardProps {
  items: Employee[]
  total?: number
  canLinkToDetail: boolean
  isLoading?: boolean
  isError?: boolean
  errorMessage?: string
  onRetry?: () => void
  description?: string
}

export function DirectReportsCard({
  items,
  total,
  canLinkToDetail,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
  description,
}: DirectReportsCardProps) {
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')

  if (!isLoading && !isError && items.length === 0) {
    return null
  }

  const displayTotal = total ?? items.length

  return (
    <Card>
      <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <CardTitle as="h2" className="flex items-center gap-2 text-lg">
            <Users className="h-5 w-5 text-primary" aria-hidden="true" />
            {t('directReports.title')}
          </CardTitle>
          <CardDescription className="mt-1">
            {description ?? t('directReports.defaultDescription')}
          </CardDescription>
        </div>
        {!isLoading && !isError ? (
          <Badge variant="secondary" className="w-fit">
            {t('directReports.count', { count: displayTotal })}
          </Badge>
        ) : null}
      </CardHeader>

      <CardContent>
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 rounded-md border border-border p-3"
              >
                <Skeleton className="h-9 w-9 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            ))}
          </div>
        ) : isError ? (
          <div className="flex flex-col items-start justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive-text"
                aria-hidden="true"
              />
              <p className="text-sm text-destructive-text">
                {errorMessage || t('directReports.loadFailed')}
              </p>
            </div>
            {onRetry ? (
              <Button variant="outline" size="sm" onClick={onRetry}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {tCommon('actions.retry')}
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            <ul className="divide-y divide-border">
              {items.map((emp) => (
                <li
                  key={emp.id}
                  className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <EmployeeAvatar
                      name={emp.full_name}
                      photoUrl={emp.face_photo_url}
                      size="md"
                    />
                    <div className="flex min-w-0 flex-col">
                      {canLinkToDetail ? (
                        <Link
                          to={`/employees/${emp.id}`}
                          className="inline-flex min-h-11 items-center truncate text-sm font-medium text-foreground hover:text-primary hover:underline sm:min-h-0"
                        >
                          {emp.full_name}
                        </Link>
                      ) : (
                        <span className="truncate text-sm font-medium text-foreground">
                          {emp.full_name}
                        </span>
                      )}
                      <span className="truncate text-xs text-muted-foreground">
                        {emp.position_name}
                        {emp.department_name ? ` · ${emp.department_name}` : ''}
                      </span>
                    </div>
                  </div>
                  <Badge variant={getEmployeeStatusBadgeVariant(emp.status)} className="shrink-0">
                    {getEmployeeStatusLabel(t, emp.status)}
                  </Badge>
                </li>
              ))}
            </ul>
            {total !== undefined && total > items.length ? (
              <p className="text-xs text-muted-foreground">
                {t('directReports.showing', { shown: items.length, total })}
              </p>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
