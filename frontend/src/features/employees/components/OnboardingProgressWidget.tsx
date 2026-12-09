import { CheckCircle2, Circle, ListChecks, Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  useMyOnboardingTasksQuery,
  useToggleMyOnboardingTaskMutation,
} from '@/features/employees/hooks/useEmployees'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

export function OnboardingProgressWidget({ enabled = true }: { enabled?: boolean }) {
  const { t } = useTranslation('employees')
  const tasksQuery = useMyOnboardingTasksQuery(enabled)
  const toggleMutation = useToggleMyOnboardingTaskMutation()
  const [togglingId, setTogglingId] = useState<string | null>(null)

  const tasks = tasksQuery.data ?? []
  const totalCount = tasks.length
  const completedCount = tasks.filter((task) => task.is_done).length
  const hasPending = totalCount > 0 && completedCount < totalCount

  if (tasksQuery.isLoading || tasksQuery.isError || !hasPending) {
    return null
  }

  const progressPercent = Math.round((completedCount / totalCount) * 100)

  const handleToggle = async (taskId: string, nextDone: boolean) => {
    setTogglingId(taskId)
    try {
      await toggleMutation.mutateAsync({ taskId, isDone: nextDone })
    } finally {
      setTogglingId(null)
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle as="h2" className="flex items-center gap-2 text-lg">
              <ListChecks className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('onboarding.widget.title')}
            </CardTitle>
            <CardDescription className="mt-1">{t('onboarding.widget.subtitle')}</CardDescription>
          </div>
          <Badge variant="secondary">
            {t('onboarding.widget.progressBadge', {
              done: completedCount,
              total: totalCount,
              percent: progressPercent,
            })}
          </Badge>
        </div>

        <div
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t('onboarding.widget.progressLabel')}
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-primary transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-2">
        {tasks.map((task) => {
          const isToggling = togglingId === task.id && toggleMutation.isPending
          return (
            <button
              key={task.id}
              type="button"
              role="checkbox"
              aria-checked={task.is_done}
              disabled={isToggling}
              onClick={() => {
                void handleToggle(task.id, !task.is_done)
              }}
              className={cn(
                'flex min-h-11 w-full cursor-pointer items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60',
                task.is_done
                  ? 'border-border/60 bg-muted/25'
                  : 'border-border bg-card hover:bg-accent/40',
              )}
            >
              <span className="mt-0.5 shrink-0">
                {isToggling ? (
                  <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
                ) : task.is_done ? (
                  <CheckCircle2 className="h-5 w-5 text-success-text" aria-hidden="true" />
                ) : (
                  <Circle className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                )}
              </span>

              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className={cn(
                    'text-sm font-medium',
                    task.is_done ? 'text-muted-foreground line-through' : 'text-foreground',
                  )}
                >
                  {task.title}
                </span>
                {task.description ? (
                  <span className="text-xs text-muted-foreground">{task.description}</span>
                ) : null}
                {task.is_done && task.completed_at ? (
                  <span className="mt-0.5 text-[11px] text-muted-foreground">
                    {t('onboarding.completedAt', {
                      date: formatDateTime(task.completed_at),
                    })}
                  </span>
                ) : null}
              </span>
            </button>
          )
        })}
      </CardContent>
    </Card>
  )
}
