import { AlertTriangle, ChevronRight, ScrollText } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/state-views'
import { useExpiringContractsQuery } from '@/features/employees/hooks/useEmployees'
import { getApiErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'

export function ExpiringContractsWidget({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation('employees')
  const query = useExpiringContractsQuery(30, enabled)

  if (!enabled) {
    return null
  }

  const items = query.data ?? []

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle as="h2" className="flex items-center gap-2 text-base">
            <ScrollText className="h-4 w-4 text-primary" aria-hidden="true" />
            {t('contracts.expiringWidget.title')}
          </CardTitle>
          <CardDescription className="mt-1">
            {t('contracts.expiringWidget.subtitle')}
          </CardDescription>
        </div>
        <Badge variant={items.length > 0 ? 'warning' : 'secondary'}>
          {items.length > 0 ? <AlertTriangle className="h-3 w-3" aria-hidden="true" /> : null}
          {t('contracts.expiringWidget.countBadge', { count: items.length })}
        </Badge>
      </CardHeader>

      <CardContent>
        {query.isLoading ? (
          <div className="space-y-2.5">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : query.isError ? (
          <ErrorState
            title={t('contracts.expiringWidget.loadErrorTitle')}
            message={getApiErrorMessage(query.error, t('contracts.expiringWidget.loadErrorFallback'))}
            onRetry={() => {
              void query.refetch()
            }}
          />
        ) : items.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {t('contracts.expiringWidget.empty')}
          </p>
        ) : (
          <div className="divide-y divide-border">
            {items.map((contract) => {
              const daysRemaining = contract.days_remaining ?? 0
              const isOverdue = daysRemaining < 0
              const endFormatted = contract.end_date
                ? formatDate(contract.end_date, {
                    fallback: contract.end_date,
                    day: 'numeric',
                    englishLocale: 'en-US',
                  })
                : '-'

              return (
                <Link
                  key={contract.id}
                  to={`/employees/${contract.employee_id}?tab=contracts`}
                  className="group -mx-2 flex flex-wrap items-center justify-between gap-3 rounded-md px-2 py-3 transition-colors first:pt-1 last:pb-1 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium text-foreground">
                        {contract.employee_name ?? contract.employee_id}
                      </p>
                      {contract.employee_code ? (
                        <span className="font-mono text-xs text-muted-foreground">
                          {contract.employee_code}
                        </span>
                      ) : null}
                      <Badge variant="outline" className="text-xs">
                        {t(`contracts.types.${contract.contract_type}`)}
                      </Badge>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      <span className="font-mono">{contract.contract_number}</span>
                      {' · '}
                      {t('contracts.expiringWidget.endsOn', { date: endFormatted })}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge variant={isOverdue || daysRemaining <= 7 ? 'destructive' : 'warning'}>
                      {isOverdue
                        ? t('contracts.overdueBadge')
                        : t('contracts.expiringBadge', { count: daysRemaining })}
                    </Badge>
                    <ChevronRight
                      className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
