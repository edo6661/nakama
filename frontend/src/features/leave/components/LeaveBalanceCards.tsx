import { AlertCircle, CalendarCheck2, RefreshCw } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { LeaveBalance } from '@/features/leave/types/leave.types'
import { cn } from '@/lib/utils'

interface LeaveBalanceCardsProps {
  balances: LeaveBalance[]
  isLoading: boolean
  isError?: boolean
  errorMessage?: string
  onRetry?: () => void
  pendingDaysByType?: Record<string, number>
}

export function LeaveBalanceCards({
  balances,
  isLoading,
  isError = false,
  errorMessage,
  onRetry,
  pendingDaysByType = {},
}: LeaveBalanceCardsProps) {
  if (isLoading) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Card key={index}>
            <CardHeader className="pb-2">
              <Skeleton className="h-4 w-32" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-2 w-full" />
              <Skeleton className="h-3.5 w-40" />
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  if (isError) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="flex flex-col items-start justify-between gap-4 py-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                Unable to load leave balances
              </p>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {errorMessage || 'Please try refreshing your leave quota ledger.'}
              </p>
            </div>
          </div>
          {onRetry ? (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry
            </Button>
          ) : null}
        </CardContent>
      </Card>
    )
  }

  if (balances.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-10 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <CalendarCheck2 className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold text-foreground">No leave quotas configured</p>
          <p className="mt-1 max-w-md text-xs text-muted-foreground">
            No leave types or annual balance allocations were found for this period. Contact HC or
            your company administrator to configure leave types.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {balances.map((item) => {
        const pendingDays = pendingDaysByType[item.leave_type_id] ?? 0
        const usedPercent =
          item.balance > 0 ? Math.min(100, Math.round((item.used / item.balance) * 100)) : 0
        const isExhausted = item.remaining === 0
        const isLow = !isExhausted && item.balance > 0 && item.remaining / item.balance <= 0.25

        return (
          <Card key={item.id} className="flex flex-col justify-between">
            <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
              <div className="min-w-0">
                <CardTitle className="truncate text-sm font-medium text-muted-foreground">
                  {item.leave_type_name || 'Leave Quota'}
                </CardTitle>
              </div>
              <Badge variant="outline" className="shrink-0">
                {item.period_year}
              </Badge>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-baseline gap-1.5">
                  <span
                    className={cn(
                      'text-3xl font-bold tracking-tight',
                      isExhausted ? 'text-destructive' : 'text-foreground',
                    )}
                  >
                    {item.remaining}
                  </span>
                  <span className="text-xs font-medium text-muted-foreground">
                    {item.remaining === 1 ? 'day remaining' : 'days remaining'}
                  </span>
                </div>
                {pendingDays > 0 ? (
                  <Badge variant="warning" className="shrink-0">
                    {pendingDays} pending
                  </Badge>
                ) : null}
              </div>

              <div
                role="progressbar"
                aria-label={`${item.leave_type_name || 'Leave'} usage`}
                aria-valuenow={item.used}
                aria-valuemin={0}
                aria-valuemax={item.balance}
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className={cn(
                    'h-full rounded-full transition-all',
                    isExhausted ? 'bg-destructive' : isLow ? 'bg-warning' : 'bg-primary',
                  )}
                  style={{ width: `${usedPercent}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>
                  Used <span className="font-medium text-foreground">{item.used}</span> of{' '}
                  <span className="font-medium text-foreground">{item.balance}</span> days
                </span>
                <span>{usedPercent}% used</span>
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
