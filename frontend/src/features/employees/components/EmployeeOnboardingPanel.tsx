import { zodResolver } from '@hookform/resolvers/zod'
import { CheckCircle2, Circle, ListChecks, Loader2, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { IconButton } from '@/components/ui/icon-button'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/state-views'
import { applyEmployeeServerErrors, employeeFieldName } from '@/features/employees/components/employeeUtils'
import {
  useCreateEmployeeOnboardingTaskMutation,
  useDeleteEmployeeOnboardingTaskMutation,
  useEmployeeOnboardingTasksQuery,
  useToggleEmployeeOnboardingTaskMutation,
} from '@/features/employees/hooks/useEmployees'
import type { OnboardingTask } from '@/features/employees/types/employee.types'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

const createOnboardingTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, zodMessage('fieldRequired', { field: employeeFieldName('fieldNames.onboardingTitle') }))
    .max(
      150,
      zodMessage('fieldMaxLength', { field: employeeFieldName('fieldNames.onboardingTitle'), max: 150 }),
    ),
  description: z
    .string()
    .trim()
    .max(
      1000,
      zodMessage('fieldMaxLength', {
        field: employeeFieldName('fieldNames.onboardingDescription'),
        max: 1000,
      }),
    ),
})

type CreateOnboardingTaskFormValues = z.infer<typeof createOnboardingTaskSchema>

export function EmployeeOnboardingPanel({
  employeeId,
  canManage,
}: {
  employeeId: string
  canManage: boolean
}) {
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')

  const tasksQuery = useEmployeeOnboardingTasksQuery(employeeId)
  const createMutation = useCreateEmployeeOnboardingTaskMutation(employeeId)
  const toggleMutation = useToggleEmployeeOnboardingTaskMutation(employeeId)
  const deleteMutation = useDeleteEmployeeOnboardingTaskMutation(employeeId)

  const [addOpen, setAddOpen] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<OnboardingTask | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const form = useForm<CreateOnboardingTaskFormValues>({
    resolver: zodResolver(createOnboardingTaskSchema),
    defaultValues: {
      title: '',
      description: '',
    },
  })
  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  const tasks = tasksQuery.data ?? []
  const totalCount = tasks.length
  const completedCount = tasks.filter((task) => task.is_done).length
  const progressPercent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0

  const openAddDialog = () => {
    form.reset({ title: '', description: '' })
    form.clearErrors()
    setAddOpen(true)
  }

  const handleCreateSubmit = async (values: CreateOnboardingTaskFormValues) => {
    form.clearErrors('root')
    try {
      await createMutation.mutateAsync({
        title: values.title.trim(),
        description: values.description.trim() || undefined,
      })
      setAddOpen(false)
    } catch (err) {
      applyEmployeeServerErrors(
        err,
        form.setError,
        ['title', 'description'],
        t('onboarding.addDialog.saveFallback'),
      )
    }
  }

  const handleToggle = async (task: OnboardingTask) => {
    if (!canManage) return
    setTogglingId(task.id)
    try {
      await toggleMutation.mutateAsync({ taskId: task.id, isDone: !task.is_done })
    } finally {
      setTogglingId(null)
    }
  }

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return
    setDeleteError(null)
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, t('onboarding.deleteDialog.failedFallback')))
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle as="h2" className="flex items-center gap-2 text-lg">
                <ListChecks className="h-5 w-5 text-primary" aria-hidden="true" />
                {t('onboarding.panel.title')}
              </CardTitle>
              <CardDescription className="mt-1">{t('onboarding.panel.subtitle')}</CardDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {totalCount > 0 ? (
                <Badge variant={completedCount === totalCount ? 'success' : 'secondary'}>
                  {t('onboarding.widget.progressBadge', {
                    done: completedCount,
                    total: totalCount,
                    percent: progressPercent,
                  })}
                </Badge>
              ) : null}
              {canManage ? (
                <Button size="sm" onClick={openAddDialog}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('onboarding.panel.addButton')}
                </Button>
              ) : null}
            </div>
          </div>

          {totalCount > 0 ? (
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
          ) : null}
        </CardHeader>

        <CardContent>
          {tasksQuery.isLoading ? (
            <div className="flex flex-col gap-2">
              {[1, 2, 3].map((item) => (
                <Skeleton key={item} className="h-14 w-full" />
              ))}
            </div>
          ) : tasksQuery.isError ? (
            <ErrorState
              title={t('onboarding.panel.loadErrorTitle')}
              message={getApiErrorMessage(tasksQuery.error, t('onboarding.panel.loadErrorFallback'))}
              onRetry={() => {
                void tasksQuery.refetch()
              }}
            />
          ) : tasks.length === 0 ? (
            <EmptyState
              icon={<ListChecks className="h-6 w-6" aria-hidden="true" />}
              title={t('onboarding.panel.emptyTitle')}
              description={t('onboarding.panel.emptyDescription')}
              actionLabel={canManage ? t('onboarding.panel.addButton') : undefined}
              actionVariant="outline"
              onAction={canManage ? openAddDialog : undefined}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {tasks.map((task) => {
                const isToggling = togglingId === task.id && toggleMutation.isPending
                return (
                  <div
                    key={task.id}
                    className={cn(
                      'flex items-start justify-between gap-3 rounded-lg border p-3 transition-colors',
                      task.is_done ? 'border-border/60 bg-muted/25' : 'border-border bg-card',
                    )}
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={task.is_done}
                      disabled={!canManage || isToggling}
                      onClick={() => {
                        void handleToggle(task)
                      }}
                      className={cn(
                        'flex min-h-11 flex-1 items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        canManage ? 'cursor-pointer' : 'cursor-default',
                        isToggling && 'opacity-60',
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

                    {canManage ? (
                      <IconButton
                        label={t('onboarding.panel.deleteAction', { title: task.title })}
                        icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                        destructive
                        onClick={() => {
                          setDeleteError(null)
                          setDeleteTarget(task)
                        }}
                      />
                    ) : null}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('onboarding.addDialog.title')}</DialogTitle>
            <DialogDescription>{t('onboarding.addDialog.description')}</DialogDescription>
          </DialogHeader>

          <form
            onSubmit={form.handleSubmit(handleCreateSubmit)}
            noValidate
            className="flex flex-col gap-4"
          >
            {form.formState.errors.root?.message ? (
              <InlineAlert variant="destructive">
                {form.formState.errors.root.message}
              </InlineAlert>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="onboarding-task-title">{t('onboarding.addDialog.titleLabel')}</Label>
              <Input
                id="onboarding-task-title"
                placeholder={t('onboarding.addDialog.titlePlaceholder')}
                disabled={createMutation.isPending}
                aria-invalid={Boolean(form.formState.errors.title)}
                {...form.register('title', {
                  onChange: () => form.clearErrors('root'),
                })}
              />
              {form.formState.errors.title?.message ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.title.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="onboarding-task-desc">
                {t('onboarding.addDialog.descriptionLabel')}
              </Label>
              <textarea
                id="onboarding-task-desc"
                rows={3}
                placeholder={t('onboarding.addDialog.descriptionPlaceholder')}
                disabled={createMutation.isPending}
                aria-invalid={Boolean(form.formState.errors.description)}
                className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                {...form.register('description', {
                  onChange: () => form.clearErrors('root'),
                })}
              />
              {form.formState.errors.description?.message ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.description.message}
                </p>
              ) : null}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAddOpen(false)}
                disabled={createMutation.isPending}
              >
                {tCommon('actions.cancel')}
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    {t('onboarding.addDialog.saving')}
                  </>
                ) : (
                  t('onboarding.addDialog.submit')
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null)
            setDeleteError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('onboarding.deleteDialog.title')}</DialogTitle>
            <DialogDescription>
              {t('onboarding.deleteDialog.description', { title: deleteTarget?.title ?? '' })}
            </DialogDescription>
          </DialogHeader>

          {deleteError ? <InlineAlert variant="destructive">{deleteError}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                void handleDeleteConfirm()
              }}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('onboarding.deleteDialog.deleting')}
                </>
              ) : (
                tCommon('actions.delete')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
