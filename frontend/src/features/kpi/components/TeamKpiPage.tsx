import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Eye,
  Inbox,
  Info,
  Loader2,
  PencilLine,
  Plus,
  RefreshCw,
  Target,
  Trash2,
  UserCheck,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/features/auth/hooks/useAuth'
import {
  useDirectReportsQuery,
  useEmployeesQuery,
  useMyProfileQuery,
} from '@/features/employees/hooks/useEmployees'
import { KpiDetailDialog } from '@/features/kpi/components/KpiDetailDialog'
import {
  formatKpiPeriod,
  formatWeightedScore,
  getAddTargetState,
  getCurrentWibPeriod,
  getKpiCategoryLabel,
  getKpiQuarterOptions,
  getKpiScoreCategory,
  getPerformanceBadgeClassName,
  getPerformanceBadgeVariant,
  hasAnyReviewedKpi,
  isKpiItemReviewed,
  KPI_PERFORMANCE_CATEGORIES,
} from '@/features/kpi/components/kpiUtils'
import {
  getKpiErrorMessage,
  useCreateKpiMutation,
  useDeleteKpiMutation,
  usePendingTeamKpiReviewsQuery,
  useReviewKpiMutation,
  useTeamKpisQuery,
  useUpdateKpiMutation,
} from '@/features/kpi/hooks/useKpis'
import type { KpiItem } from '@/features/kpi/types/kpi.types'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { formatNumber } from '@/lib/format'
import { parseIntParam, parseUuidParam, useSearchParamState, useSearchParamsPatch } from '@/lib/searchParams'
import { cn } from '@/lib/utils'

const parseQuarterParam = parseIntParam(1, 4)
const parseYearParam = parseIntParam(2000, 2100)

const titleFieldName = () => i18n.t('kpi:fields.title')
const targetMetricFieldName = () => i18n.t('kpi:fields.targetMetric')
const feedbackFieldName = () => i18n.t('kpi:fields.feedback')

// messages are lazy so they follow the active language at validation time
function createKpiTargetSchema(availableWeight: number) {
  return z.object({
    title: z
      .string()
      .trim()
      .min(1, zodMessage('fieldRequired', { field: titleFieldName }))
      .max(200, zodMessage('fieldMaxLength', { field: titleFieldName, max: 200 })),
    weight_percentage: z.coerce
      .number()
      .int(zodMessage('invalidInteger'))
      .min(1, { error: () => i18n.t('kpi:validation.weightMin') })
      .max(availableWeight > 0 ? availableWeight : 100, {
        error: () => i18n.t('kpi:validation.weightMax', { max: availableWeight }),
      }),
    target_metric: z
      .string()
      .trim()
      .min(1, zodMessage('fieldRequired', { field: targetMetricFieldName }))
      .max(2000, zodMessage('fieldMaxLength', { field: targetMetricFieldName, max: 2000 })),
  })
}

const reviewKpiSchema = z.object({
  score: z.coerce
    .number()
    .refine((val) => Number.isFinite(val) && val >= 0 && val <= 100, {
      error: () => i18n.t('validation:range', { min: 0, max: 100 }),
    }),
  feedback: z
    .string()
    .trim()
    .max(2000, zodMessage('fieldMaxLength', { field: feedbackFieldName, max: 2000 })),
})

type ReviewKpiValues = z.infer<typeof reviewKpiSchema>
type ReviewKpiFormInput = z.input<typeof reviewKpiSchema>

function KpiTargetFormBody({
  editingKpi,
  employeeId,
  quarter,
  year,
  availableWeight,
  onClose,
}: {
  editingKpi: KpiItem | null
  employeeId: string
  quarter: number
  year: number
  availableWeight: number
  onClose: () => void
}) {
  const { t } = useTranslation('kpi')
  const { t: tCommon } = useTranslation('common')
  const createMutation = useCreateKpiMutation()
  const updateMutation = useUpdateKpiMutation()
  const isEditing = Boolean(editingKpi)
  const isPending = createMutation.isPending || updateMutation.isPending

  const schema = useMemo(() => createKpiTargetSchema(availableWeight), [availableWeight])
  type TargetValues = z.infer<typeof schema>
  type TargetFormInput = z.input<typeof schema>

  const form = useForm<TargetFormInput, unknown, TargetValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: editingKpi?.title ?? '',
      weight_percentage: editingKpi
        ? editingKpi.weight_percentage
        : Math.min(25, Math.max(availableWeight, 1)),
      target_metric: editingKpi?.target_metric ?? '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  const handleSubmit = form.handleSubmit(async (values) => {
    try {
      if (editingKpi) {
        await updateMutation.mutateAsync({
          id: editingKpi.id,
          payload: {
            title: values.title,
            weight_percentage: values.weight_percentage,
            target_metric: values.target_metric,
          },
        })
      } else {
        await createMutation.mutateAsync({
          employee_id: employeeId,
          quarter,
          year,
          title: values.title,
          weight_percentage: values.weight_percentage,
          target_metric: values.target_metric,
        })
      }
      onClose()
    } catch (err) {
      // toast alone is hidden behind the native dialog top layer
      form.setError('root', {
        message: getKpiErrorMessage(
          err,
          isEditing ? t('team.target.updateFailed') : t('team.target.createFailed'),
        ),
      })
    }
  })

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      onChange={() => {
        if (form.formState.errors.root) form.clearErrors('root')
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
        <span className="text-muted-foreground">
          {isEditing ? t('team.target.budgetEdit') : t('team.target.budgetAdd')}
        </span>
        <Badge variant={availableWeight > 0 ? 'secondary' : 'destructive'} className="tabular-nums">
          {t('percentAvailable', { percent: formatNumber(availableWeight) })}
        </Badge>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="kpi-title">{t('common.kpiTitle')}</Label>
        <Input
          id="kpi-title"
          placeholder={t('team.target.titlePlaceholder')}
          aria-invalid={Boolean(form.formState.errors.title)}
          {...form.register('title')}
        />
        {form.formState.errors.title ? (
          <p className="text-xs text-destructive-text">{form.formState.errors.title.message}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="kpi-weight">{t('team.target.weightLabel')}</Label>
        <Input
          id="kpi-weight"
          type="number"
          min={1}
          max={availableWeight > 0 ? availableWeight : 100}
          aria-invalid={Boolean(form.formState.errors.weight_percentage)}
          {...form.register('weight_percentage')}
        />
        {form.formState.errors.weight_percentage ? (
          <p className="text-xs text-destructive-text">
            {form.formState.errors.weight_percentage.message}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="kpi-target-metric">{t('common.targetMetric')}</Label>
        <textarea
          id="kpi-target-metric"
          rows={3}
          placeholder={t('team.target.metricPlaceholder')}
          aria-invalid={Boolean(form.formState.errors.target_metric)}
          className="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
          {...form.register('target_metric')}
        />
        {form.formState.errors.target_metric ? (
          <p className="text-xs text-destructive-text">
            {form.formState.errors.target_metric.message}
          </p>
        ) : null}
      </div>

      {form.formState.errors.root?.message ? (
        <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          {tCommon('actions.cancel')}
        </Button>
        <Button type="submit" disabled={isPending || availableWeight <= 0}>
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : isEditing ? (
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" aria-hidden="true" />
          )}
          {isEditing ? t('team.target.update') : t('team.target.save')}
        </Button>
      </DialogFooter>
    </form>
  )
}

function KpiTargetDialog({
  open,
  onOpenChange,
  editingKpi,
  employeeId,
  employeeName,
  quarter,
  year,
  remainingWeight,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  editingKpi: KpiItem | null
  employeeId: string
  employeeName: string
  quarter: number
  year: number
  remainingWeight: number
}) {
  const { t } = useTranslation('kpi')
  const availableWeight = remainingWeight + (editingKpi ? editingKpi.weight_percentage : 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editingKpi ? t('team.target.editTitle') : t('team.target.addTitle')}
          </DialogTitle>
          <DialogDescription>
            <Trans
              t={t}
              i18nKey={
                editingKpi ? 'team.target.editDescription' : 'team.target.addDescription'
              }
              values={{ name: employeeName, quarter, year }}
              components={{ name: <span className="font-medium" /> }}
            />
          </DialogDescription>
        </DialogHeader>

        {open ? (
          <KpiTargetFormBody
            key={`${editingKpi?.id ?? 'create'}-${availableWeight}`}
            editingKpi={editingKpi}
            employeeId={employeeId}
            quarter={quarter}
            year={year}
            availableWeight={availableWeight}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function ReviewKpiDialog({
  kpi,
  open,
  onOpenChange,
}: {
  kpi: KpiItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation('kpi')
  const { t: tCommon } = useTranslation('common')
  const reviewMutation = useReviewKpiMutation()

  const form = useForm<ReviewKpiFormInput, unknown, ReviewKpiValues>({
    resolver: zodResolver(reviewKpiSchema),
    defaultValues: {
      score: 0,
      feedback: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (open && kpi) {
      form.reset({
        score: kpi.score,
        feedback: kpi.feedback ?? '',
      })
    }
  }, [open, kpi, form])

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!kpi) return
    const trimmedFeedback = values.feedback.trim()
    try {
      await reviewMutation.mutateAsync({
        id: kpi.id,
        payload: {
          score: values.score,
          feedback: trimmedFeedback ? trimmedFeedback : null,
        },
      })
      onOpenChange(false)
    } catch (err) {
      form.setError('root', {
        message: getKpiErrorMessage(err, t('team.review.failed')),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('team.review.title')}</DialogTitle>
          <DialogDescription>{t('team.review.description')}</DialogDescription>
        </DialogHeader>

        {kpi ? (
          <form
            onSubmit={handleSubmit}
            noValidate
            onChange={() => {
              if (form.formState.errors.root) form.clearErrors('root')
            }}
            className="flex flex-col gap-4"
          >
            <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">{kpi.title}</span>
                <Badge variant="secondary" className="tabular-nums">
                  {t('weightBadge', { percent: formatNumber(kpi.weight_percentage) })}
                </Badge>
              </div>
              <p className="mt-2 text-muted-foreground">
                <span className="font-medium text-foreground">{t('team.review.target')}</span>{' '}
                {kpi.target_metric}
              </p>
              <p className="mt-1.5 text-muted-foreground">
                <span className="font-medium text-foreground">
                  {t('team.review.employeeRealization')}
                </span>{' '}
                {kpi.actual_metric || t('common.notSubmitted')}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="review-kpi-score">{t('team.review.scoreLabel')}</Label>
              <Input
                id="review-kpi-score"
                type="number"
                step="0.01"
                min={0}
                max={100}
                aria-invalid={Boolean(form.formState.errors.score)}
                {...form.register('score')}
              />
              {form.formState.errors.score ? (
                <p className="text-xs text-destructive-text">{form.formState.errors.score.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="review-kpi-feedback">{t('team.review.feedbackLabel')}</Label>
              <textarea
                id="review-kpi-feedback"
                rows={4}
                placeholder={t('team.review.feedbackPlaceholder')}
                aria-invalid={Boolean(form.formState.errors.feedback)}
                className="flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
                {...form.register('feedback')}
              />
              {form.formState.errors.feedback ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.feedback.message}
                </p>
              ) : null}
            </div>

            {form.formState.errors.root?.message ? (
              <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={reviewMutation.isPending}
              >
                {tCommon('actions.cancel')}
              </Button>
              <Button type="submit" disabled={reviewMutation.isPending}>
                {reviewMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                )}
                {t('team.review.submit')}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export function TeamKpiPage() {
  const { t } = useTranslation('kpi')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const isHC = user?.active_role === 'HC'
  const initialPeriod = useMemo(() => getCurrentWibPeriod(), [])

  const [selectedEmployeeId, setSelectedEmployeeId] = useSearchParamState(
    'employee_id',
    parseUuidParam,
    '',
  )
  const [quarter, setQuarter] = useSearchParamState(
    'quarter',
    parseQuarterParam,
    initialPeriod.quarter,
  )
  const [year, setYear] = useSearchParamState('year', parseYearParam, initialPeriod.year)
  const patchSearchParams = useSearchParamsPatch()
  const [isTargetDialogOpen, setIsTargetDialogOpen] = useState(false)
  const [editingKpi, setEditingKpi] = useState<KpiItem | null>(null)
  const [detailKpi, setDetailKpi] = useState<KpiItem | null>(null)
  const [reviewTarget, setReviewTarget] = useState<KpiItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<KpiItem | null>(null)
  const [isGuideOpen, setIsGuideOpen] = useState(false)
  const [highlightedKpiId, setHighlightedKpiId] = useState<string | null>(null)
  const kpiSectionRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!highlightedKpiId) return
    const timer = window.setTimeout(() => setHighlightedKpiId(null), 1800)
    return () => window.clearTimeout(timer)
  }, [highlightedKpiId])

  // a deep-linked older year must stay selectable
  const yearOptions = useMemo(() => {
    const base = [initialPeriod.year - 1, initialPeriod.year, initialPeriod.year + 1]
    return base.includes(year) ? base : [...base, year].sort((a, b) => a - b)
  }, [initialPeriod.year, year])

  const companyEmployeesQuery = useEmployeesQuery({ status: 'ACTIVE', limit: 100 }, isHC)
  const directReportsQuery = useDirectReportsQuery(!isHC)
  const myProfileQuery = useMyProfileQuery()

  const employees = useMemo(() => {
    if (isHC) {
      return companyEmployeesQuery.data?.items ?? []
    }
    return directReportsQuery.data ?? []
  }, [isHC, companyEmployeesQuery.data, directReportsQuery.data])

  const isLoadingEmployees = isHC ? companyEmployeesQuery.isLoading : directReportsQuery.isLoading
  const isErrorEmployees = isHC ? companyEmployeesQuery.isError : directReportsQuery.isError
  const employeeError = isHC ? companyEmployeesQuery.error : directReportsQuery.error

  const activeEmployeeId = useMemo(() => {
    if (employees.length === 0) return ''
    return employees.some((emp) => emp.id === selectedEmployeeId)
      ? selectedEmployeeId
      : employees[0].id
  }, [employees, selectedEmployeeId])

  const selectedEmployee = useMemo(
    () => employees.find((emp) => emp.id === activeEmployeeId) ?? null,
    [employees, activeEmployeeId],
  )

  const teamKpiQuery = useTeamKpisQuery(activeEmployeeId, quarter, year, Boolean(activeEmployeeId))
  const pendingReviewsQuery = usePendingTeamKpiReviewsQuery()
  const pendingReviews = pendingReviewsQuery.data ?? []
  const deleteMutation = useDeleteKpiMutation()

  const summary = teamKpiQuery.data
  const items = useMemo(() => summary?.items ?? [], [summary?.items])
  const totalWeight = summary?.total_weight ?? 0
  const remainingWeight = summary?.remaining_weight ?? 100
  const weightedScore = summary?.weighted_score ?? 0
  const performanceCategory = summary?.performance_category ?? 'No Targets'
  const isAnyReviewed = useMemo(() => hasAnyReviewedKpi(items), [items])
  const hasNoEmployees = !isLoadingEmployees && !isErrorEmployees && employees.length === 0

  const myEmployeeId = myProfileQuery.data?.id ?? user?.employee_id ?? null
  const isSelectedEmployeeSelf = Boolean(
    selectedEmployee && myEmployeeId && selectedEmployee.id === myEmployeeId,
  )
  const isTargetButtonLoading = isLoadingEmployees || teamKpiQuery.isLoading
  const addTargetState = getAddTargetState(
    {
      hasEmployee: Boolean(selectedEmployee),
      isLoading: isTargetButtonLoading,
      isSelf: isSelectedEmployeeSelf,
      remainingWeight,
      isError: teamKpiQuery.isError,
    },
    t,
  )
  const quarterOptions = getKpiQuarterOptions(t)
  const addTargetHelperId = useId()
  const emptyAddTargetHelperId = useId()

  const openCreateDialog = () => {
    setEditingKpi(null)
    setIsTargetDialogOpen(true)
  }

  const openEditDialog = (item: KpiItem) => {
    setEditingKpi(item)
    setIsTargetDialogOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } catch {
      // toast handled by mutation
    }
  }

  return (
    <div className="flex flex-col gap-6 pb-20">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {isHC ? t('team.consoleHc') : t('team.consoleManager')}
            </Badge>
            <Badge variant="outline">{t('period', { quarter, year })}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('team.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('team.description')}</p>
        </div>

        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/kpi" className={buttonVariants({ variant: 'outline' })}>
              <Target className="h-4 w-4" aria-hidden="true" />
              {t('common.myKpis')}
            </Link>
            {!hasNoEmployees ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => {
                    void teamKpiQuery.refetch()
                    void pendingReviewsQuery.refetch()
                  }}
                  disabled={!activeEmployeeId || teamKpiQuery.isFetching}
                >
                  <RefreshCw
                    className={cn('h-4 w-4', teamKpiQuery.isFetching && 'animate-spin')}
                    aria-hidden="true"
                  />
                  {tCommon('actions.refresh')}
                </Button>
                <Button
                  onClick={openCreateDialog}
                  disabled={addTargetState.disabled}
                  aria-describedby={addTargetState.reason ? addTargetHelperId : undefined}
                >
                  {isTargetButtonLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-4 w-4" aria-hidden="true" />
                  )}
                  {t('team.addTarget')}
                </Button>
              </>
            ) : null}
          </div>
          {!hasNoEmployees && addTargetState.reason ? (
            <p
              id={addTargetHelperId}
              className={cn(
                'text-xs sm:text-right',
                teamKpiQuery.isError && addTargetState.disabled
                  ? 'text-destructive-text'
                  : 'text-muted-foreground',
              )}
            >
              {addTargetState.reason}
            </p>
          ) : null}
        </div>
      </div>

      {pendingReviews.length > 0 ? (
        <Card className="border-warning/40 bg-warning/5">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-warning-text" aria-hidden="true" />
              <CardTitle className="text-base">{t('team.pendingReviews.title')}</CardTitle>
              <Badge variant="warning" className="tabular-nums">
                {formatNumber(pendingReviews.length)}
              </Badge>
            </div>
            <CardDescription>{t('team.pendingReviews.description')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {pendingReviews.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {item.employee_name ?? item.employee_id}
                    </span>
                    {item.employee_nik ? (
                      <span className="text-xs text-muted-foreground">({item.employee_nik})</span>
                    ) : null}
                    <Badge variant="outline" className="text-[11px]">
                      {t('period', { quarter: item.quarter, year: item.year })}
                    </Badge>
                    <Badge variant="secondary" className="text-[11px] tabular-nums">
                      {t('weightBadge', { percent: formatNumber(item.weight_percentage) })}
                    </Badge>
                  </div>
                  <p className="text-sm font-medium text-foreground">{item.title}</p>
                  {item.actual_metric ? (
                    <p className="line-clamp-1 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {t('team.pendingReviews.realizationPrefix')}
                      </span>{' '}
                      {item.actual_metric}
                    </p>
                  ) : null}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {employees.some((emp) => emp.id === item.employee_id) ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        patchSearchParams({
                          employee_id: item.employee_id,
                          quarter: item.quarter === initialPeriod.quarter ? null : item.quarter,
                          year: item.year === initialPeriod.year ? null : item.year,
                        })
                        setHighlightedKpiId(item.id)
                        requestAnimationFrame(() => {
                          kpiSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        })
                      }}
                    >
                      {t('team.pendingReviews.open')}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setReviewTarget(item)}
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {t('team.table.review')}
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {!hasNoEmployees ? (
        <Card ref={kpiSectionRef}>
          <CardContent className="grid gap-4 pt-6 sm:grid-cols-4">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label htmlFor="team-kpi-employee">
                {isHC ? t('team.employeeHc') : t('team.employeeManager')}
              </Label>
              <Select
                id="team-kpi-employee"
                value={activeEmployeeId}
                disabled={isLoadingEmployees || employees.length === 0}
                onChange={(e) => setSelectedEmployeeId(e.target.value)}
              >
                {employees.length === 0 ? (
                  <option value="">
                    {isLoadingEmployees
                      ? t('team.loadingEmployees')
                      : t('team.noEligibleEmployees')}
                  </option>
                ) : (
                  employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.nik}) — {emp.position_name}
                    </option>
                  ))
                )}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="team-kpi-quarter">{t('fields.quarter')}</Label>
              <Select
                id="team-kpi-quarter"
                value={String(quarter)}
                onChange={(e) => setQuarter(Number(e.target.value))}
              >
                {quarterOptions.map((q) => (
                  <option key={q.value} value={q.value}>
                    {q.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="team-kpi-year">{t('fields.year')}</Label>
              <Select
                id="team-kpi-year"
                value={String(year)}
                onChange={(e) => setYear(Number(e.target.value))}
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </Select>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {!hasNoEmployees ? (
        <div
          role="note"
          aria-label={t('team.note.title')}
          className="rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-xs text-muted-foreground"
        >
          <button
            type="button"
            onClick={() => setIsGuideOpen((prev) => !prev)}
            aria-expanded={isGuideOpen}
            className="flex w-full items-center justify-between gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-2 font-semibold text-foreground">
              <Info className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {t('team.note.title')}
            </span>
            <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              {isGuideOpen ? t('team.note.toggleHide') : t('team.note.toggleShow')}
              <ChevronDown
                className={cn('h-4 w-4 transition-transform', isGuideOpen && 'rotate-180')}
                aria-hidden="true"
              />
            </span>
          </button>
          {isGuideOpen ? (
            <ul className="mt-2.5 list-disc space-y-1 border-t border-border pt-2.5 pl-5">
              <li>
                <Trans
                  t={t}
                  i18nKey="team.note.targets"
                  components={{ b: <span className="font-medium text-foreground" /> }}
                />
              </li>
              <li>{t('team.note.scoring')}</li>
              <li>
                {t('team.note.categories')}{' '}
                {KPI_PERFORMANCE_CATEGORIES.map((item, index) => (
                  <span key={item.category}>
                    {index > 0 ? ', ' : null}
                    <span className="font-medium text-foreground">
                      {getKpiCategoryLabel(t, item.category)}
                    </span>{' '}
                    ({item.threshold})
                  </span>
                ))}
                .
              </li>
            </ul>
          ) : null}
        </div>
      ) : null}

      {isErrorEmployees ? (
        <Card className="border-destructive/50">
          <CardContent className="flex items-start gap-3 pt-6">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">
                {t('team.membersLoadFailedTitle')}
              </p>
              <p className="text-xs text-muted-foreground">
                {getKpiErrorMessage(employeeError, t('team.membersLoadFailed'))}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : !isLoadingEmployees && employees.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <Inbox className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-foreground">
              {t('team.noEmployeesTitle')}
            </h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              {isHC ? t('team.noEmployeesHc') : t('team.noEmployeesManager')}
            </p>
            {isHC ? (
              <Link to="/employees" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'mt-4')}>
                {t('team.manageEmployees')}
              </Link>
            ) : null}
          </CardContent>
        </Card>
      ) : teamKpiQuery.isLoading || isLoadingEmployees ? (
        <div className="grid gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Card key={idx}>
              <CardHeader className="pb-2">
                <Skeleton className="h-4 w-32" />
              </CardHeader>
              <CardContent>
                <Skeleton className="h-8 w-24" />
                <Skeleton className="mt-3 h-2 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : teamKpiQuery.isError ? (
        <Card className="border-destructive/50">
          <CardContent className="flex flex-col items-start gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-foreground">
                  {t('team.loadFailedTitle')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {getKpiErrorMessage(teamKpiQuery.error, t('team.loadFailed'))}
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => void teamKpiQuery.refetch()}>
              {tCommon('actions.retry')}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {t('team.cards.weightAllocation')}
                </CardTitle>
                <Target className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold tabular-nums text-foreground">
                    {formatNumber(totalWeight)}% / 100%
                  </span>
                  <Badge variant={remainingWeight === 0 ? 'success' : 'secondary'}>
                    {remainingWeight === 0
                      ? t('team.cards.allocated')
                      : t('percentAvailable', { percent: formatNumber(remainingWeight) })}
                  </Badge>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      'h-full w-full origin-left rounded-full transition-transform duration-200 ease-out',
                      totalWeight === 100
                        ? 'bg-success'
                        : totalWeight > 0
                          ? 'bg-warning'
                          : 'bg-muted-foreground/30',
                    )}
                    style={{ transform: `scaleX(${Math.min(Math.max(totalWeight, 0), 100) / 100})` }}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {t('team.cards.weightedScore')}
                  </CardTitle>
                  <Badge variant="outline" className="text-[11px]">
                    {formatKpiPeriod(t, quarter, year)}
                  </Badge>
                </div>
                <Award className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-2xl font-bold tabular-nums text-foreground">
                    {items.length > 0 && !isAnyReviewed ? '—' : formatWeightedScore(weightedScore)}
                    <span className="text-sm font-normal text-muted-foreground"> / 100</span>
                  </span>
                  {items.length > 0 && !isAnyReviewed ? (
                    <Badge variant="secondary">{t('categories.pendingReview')}</Badge>
                  ) : (
                    <Badge
                      variant={getPerformanceBadgeVariant(performanceCategory)}
                      className={getPerformanceBadgeClassName(performanceCategory)}
                    >
                      {getKpiCategoryLabel(t, performanceCategory)}
                    </Badge>
                  )}
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {items.length > 0 && !isAnyReviewed
                    ? t('team.cards.pendingFormula', {
                        count: items.length,
                        period: formatKpiPeriod(t, quarter, year),
                      })
                    : t('team.cards.weightedTotal', {
                        count: items.length,
                        period: formatKpiPeriod(t, quarter, year),
                      })}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {t('team.cards.selectedEmployee')}
                </CardTitle>
                <UserCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <p className="truncate text-base font-semibold text-foreground">
                  {selectedEmployee?.full_name ?? '—'}
                </p>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {selectedEmployee
                    ? `${selectedEmployee.nik} · ${selectedEmployee.department_name} · ${selectedEmployee.position_name}`
                    : ''}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>
                {t('team.table.title', {
                  name: selectedEmployee?.full_name ?? '',
                  quarter,
                  year,
                })}
              </CardTitle>
              <CardDescription>{t('team.table.description')}</CardDescription>
            </CardHeader>
            <CardContent>
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border px-4 py-12 text-center">
                  <Inbox className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                  <h2 className="mt-3 text-base font-semibold text-foreground">
                    {t('team.table.emptyTitle')}
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-muted-foreground">
                    {t('team.table.emptyDescription', {
                      name: selectedEmployee?.full_name ?? '',
                    })}
                  </p>
                  <Button
                    className="mt-4"
                    onClick={openCreateDialog}
                    disabled={addTargetState.disabled}
                    aria-describedby={addTargetState.reason ? emptyAddTargetHelperId : undefined}
                  >
                    {isTargetButtonLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    )}
                    {t('team.addFirstTarget')}
                  </Button>
                  {addTargetState.reason ? (
                    <p
                      id={emptyAddTargetHelperId}
                      className={cn(
                        'mt-2 max-w-md text-xs',
                        teamKpiQuery.isError && addTargetState.disabled
                          ? 'text-destructive-text'
                          : 'text-muted-foreground',
                      )}
                    >
                      {addTargetState.reason}
                    </p>
                  ) : null}
                </div>
              ) : (
                <>
                  <div className="divide-y divide-border md:hidden">
                    {items.map((item) => {
                      const reviewed = isKpiItemReviewed(item)
                      const scoreCategory = getKpiScoreCategory(item.score)
                      return (
                        <div key={item.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailKpi(item)}
                              className="text-left text-sm font-semibold text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {item.title}
                            </button>
                            <Badge variant="secondary" className="shrink-0 tabular-nums">
                              {formatNumber(item.weight_percentage)}%
                            </Badge>
                          </div>

                          <p className="line-clamp-2 text-sm text-muted-foreground">
                            {item.target_metric}
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className="text-xs text-muted-foreground">
                              {item.actual_metric ? (
                                <span className="line-clamp-1 text-foreground">
                                  {item.actual_metric}
                                </span>
                              ) : (
                                <span className="italic">{t('common.notSubmitted')}</span>
                              )}
                            </span>
                            {reviewed ? (
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold tabular-nums text-foreground">
                                  {formatWeightedScore(item.score)}
                                </span>
                                <Badge
                                  variant={getPerformanceBadgeVariant(scoreCategory)}
                                  className={getPerformanceBadgeClassName(scoreCategory)}
                                >
                                  {getKpiCategoryLabel(t, scoreCategory)}
                                </Badge>
                              </div>
                            ) : (
                              <Badge variant="secondary">{t('my.table.pendingReview')}</Badge>
                            )}
                          </div>

                          <div className="flex items-center justify-end gap-1 pt-1">
                            <IconButton
                              label={t('common.viewDetails')}
                              onClick={() => setDetailKpi(item)}
                              icon={<Eye aria-hidden="true" />}
                            />
                            <IconButton
                              label={tCommon('actions.edit')}
                              aria-label={t('team.table.editLabel', { title: item.title })}
                              onClick={() => openEditDialog(item)}
                              icon={<PencilLine aria-hidden="true" />}
                            />
                            <IconButton
                              label={t('team.table.review')}
                              aria-label={t('team.table.reviewLabel', { title: item.title })}
                              onClick={() => setReviewTarget(item)}
                              icon={<ClipboardCheck aria-hidden="true" />}
                            />
                            <IconButton
                              label={tCommon('actions.delete')}
                              aria-label={t('team.table.deleteLabel', { title: item.title })}
                              destructive
                              onClick={() => setDeleteTarget(item)}
                              icon={<Trash2 aria-hidden="true" />}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="min-w-52">{t('common.kpiTitle')}</TableHead>
                          <TableHead className="w-24">{t('common.weight')}</TableHead>
                          <TableHead className="min-w-44">{t('common.actualRealization')}</TableHead>
                          <TableHead className="w-40">{t('common.score')}</TableHead>
                          <TableHead className="w-36 text-right">{t('team.table.actions')}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {items.map((item) => {
                          const reviewed = isKpiItemReviewed(item)
                          const scoreCategory = getKpiScoreCategory(item.score)
                          return (
                            <TableRow
                              key={item.id}
                              onClick={(e) => {
                                if ((e.target as HTMLElement).closest('button, a')) return
                                setDetailKpi(item)
                              }}
                              className={cn(
                                'cursor-pointer transition-colors hover:bg-muted/40',
                                highlightedKpiId === item.id &&
                                  'bg-primary/10 ring-1 ring-inset ring-primary/40',
                              )}
                            >
                              <TableCell className="align-top">
                                <p className="font-medium text-foreground">{item.title}</p>
                                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                                  {item.target_metric}
                                </p>
                              </TableCell>
                              <TableCell className="align-top">
                                <Badge variant="secondary" className="tabular-nums">
                                  {formatNumber(item.weight_percentage)}%
                                </Badge>
                              </TableCell>
                              <TableCell className="align-top text-sm">
                                {item.actual_metric ? (
                                  <p className="line-clamp-2 text-foreground">
                                    {item.actual_metric}
                                  </p>
                                ) : (
                                  <span className="italic text-muted-foreground">
                                    {t('common.notSubmitted')}
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="align-top">
                                {reviewed ? (
                                  <div className="flex flex-col items-start gap-1">
                                    <span className="font-semibold tabular-nums text-foreground">
                                      {formatWeightedScore(item.score)}
                                    </span>
                                    <Badge
                                      variant={getPerformanceBadgeVariant(scoreCategory)}
                                      className={getPerformanceBadgeClassName(scoreCategory)}
                                    >
                                      {getKpiCategoryLabel(t, scoreCategory)}
                                    </Badge>
                                  </div>
                                ) : (
                                  <div className="flex flex-col items-start gap-1">
                                    <span className="font-semibold tabular-nums text-muted-foreground">
                                      —
                                    </span>
                                    <span className="text-xs text-muted-foreground">
                                      {t('my.table.pendingReview')}
                                    </span>
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="align-top text-right">
                                <div className="flex justify-end gap-1">
                                  <IconButton
                                    label={t('common.viewDetails')}
                                    onClick={() => setDetailKpi(item)}
                                    icon={<Eye aria-hidden="true" />}
                                  />
                                  <IconButton
                                    label={tCommon('actions.edit')}
                                    aria-label={t('team.table.editLabel', { title: item.title })}
                                    onClick={() => openEditDialog(item)}
                                    icon={<PencilLine aria-hidden="true" />}
                                  />
                                  <IconButton
                                    label={t('team.table.review')}
                                    aria-label={t('team.table.reviewLabel', { title: item.title })}
                                    onClick={() => setReviewTarget(item)}
                                    icon={<ClipboardCheck aria-hidden="true" />}
                                  />
                                  <IconButton
                                    label={tCommon('actions.delete')}
                                    aria-label={t('team.table.deleteLabel', { title: item.title })}
                                    destructive
                                    onClick={() => setDeleteTarget(item)}
                                    icon={<Trash2 aria-hidden="true" />}
                                  />
                                </div>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {selectedEmployee ? (
        <KpiTargetDialog
          open={isTargetDialogOpen}
          onOpenChange={(nextOpen) => {
            setIsTargetDialogOpen(nextOpen)
            if (!nextOpen) {
              setEditingKpi(null)
            }
          }}
          editingKpi={editingKpi}
          employeeId={selectedEmployee.id}
          employeeName={selectedEmployee.full_name}
          quarter={quarter}
          year={year}
          remainingWeight={remainingWeight}
        />
      ) : null}

      <KpiDetailDialog
        kpi={detailKpi}
        open={Boolean(detailKpi)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDetailKpi(null)
          }
        }}
        feedbackLabel={t('team.table.feedback')}
        actionSlot={
          detailKpi ? (
            <Button
              onClick={() => {
                const target = detailKpi
                setDetailKpi(null)
                setReviewTarget(target)
              }}
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              {t('team.table.review')}
            </Button>
          ) : null
        }
      />

      <ReviewKpiDialog
        kpi={reviewTarget}
        open={Boolean(reviewTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setReviewTarget(null)
          }
        }}
      />

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeleteTarget(null)
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('team.delete.title')}</DialogTitle>
            <DialogDescription>
              {t('team.delete.description', {
                title: deleteTarget?.title ?? '',
                percent: formatNumber(deleteTarget?.weight_percentage ?? 0),
              })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              {tCommon('actions.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                void handleConfirmDelete()
              }}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              )}
              {t('team.delete.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
