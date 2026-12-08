import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Inbox,
  Info,
  Loader2,
  PencilLine,
  RefreshCw,
  Target,
  Users,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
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
import { useMyProfileQuery } from '@/features/employees/hooks/useEmployees'
import { KpiDetailDialog } from '@/features/kpi/components/KpiDetailDialog'
import {
  formatKpiPeriod,
  formatWeightedScore,
  getCurrentWibPeriod,
  getKpiCategoryLabel,
  getKpiQuarterOptions,
  getKpiScoreCategory,
  getPerformanceBadgeClassName,
  getPerformanceBadgeVariant,
  hasAnyReviewedKpi,
  isKpiItemReviewed,
} from '@/features/kpi/components/kpiUtils'
import {
  getKpiErrorMessage,
  useMyKpisQuery,
  useUpdateKpiActualMutation,
} from '@/features/kpi/hooks/useKpis'
import type { KpiItem } from '@/features/kpi/types/kpi.types'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange, zodMessage } from '@/i18n/zod'
import { formatNumber } from '@/lib/format'
import { parseIntParam, useSearchParamState } from '@/lib/searchParams'
import { cn } from '@/lib/utils'

const parseQuarterParam = parseIntParam(1, 4)
const parseYearParam = parseIntParam(2000, 2100)

const actualFieldName = () => i18n.t('kpi:fields.actualRealization')

const updateActualSchema = z.object({
  actual_metric: z
    .string()
    .trim()
    .min(1, zodMessage('fieldRequired', { field: actualFieldName }))
    .max(2000, zodMessage('fieldMaxLength', { field: actualFieldName, max: 2000 })),
})

type UpdateActualValues = z.infer<typeof updateActualSchema>

function UpdateActualDialog({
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
  const updateActualMutation = useUpdateKpiActualMutation()

  const form = useForm<UpdateActualValues>({
    resolver: zodResolver(updateActualSchema),
    defaultValues: {
      actual_metric: '',
    },
  })

  useRevalidateOnLanguageChange(form.formState.errors, form.trigger)

  useEffect(() => {
    if (open && kpi) {
      form.reset({
        actual_metric: kpi.actual_metric ?? '',
      })
    }
  }, [open, kpi, form])

  const handleSubmit = form.handleSubmit(async (values) => {
    if (!kpi) return
    try {
      await updateActualMutation.mutateAsync({
        id: kpi.id,
        payload: { actual_metric: values.actual_metric },
      })
      onOpenChange(false)
    } catch (err) {
      // toast alone is hidden behind the native dialog top layer
      form.setError('root', {
        message: getKpiErrorMessage(err, t('my.dialog.failed')),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('my.dialog.title')}</DialogTitle>
          <DialogDescription>
            {t('my.dialog.description', {
              quarter: kpi?.quarter ?? '',
              year: kpi?.year ?? '',
            })}
          </DialogDescription>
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
              <p className="mt-1.5 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{t('my.dialog.targetMetric')}</span>{' '}
                {kpi.target_metric}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="kpi-actual-metric">{t('common.actualRealization')}</Label>
              <textarea
                id="kpi-actual-metric"
                rows={4}
                placeholder={t('my.dialog.placeholder')}
                aria-invalid={Boolean(form.formState.errors.actual_metric)}
                className="flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-base sm:text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
                {...form.register('actual_metric')}
              />
              {form.formState.errors.actual_metric ? (
                <p className="text-xs text-destructive-text">
                  {form.formState.errors.actual_metric.message}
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
                disabled={updateActualMutation.isPending}
              >
                {tCommon('actions.cancel')}
              </Button>
              <Button type="submit" disabled={updateActualMutation.isPending}>
                {updateActualMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                )}
                {t('my.dialog.save')}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export function MyKpiPage() {
  const { t } = useTranslation('kpi')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const initialPeriod = useMemo(() => getCurrentWibPeriod(), [])
  const [quarter, setQuarter] = useSearchParamState(
    'quarter',
    parseQuarterParam,
    initialPeriod.quarter,
  )
  const [year, setYear] = useSearchParamState('year', parseYearParam, initialPeriod.year)
  const [editingKpi, setEditingKpi] = useState<KpiItem | null>(null)
  const [detailKpi, setDetailKpi] = useState<KpiItem | null>(null)

  // a deep-linked older year (e.g. latest scored kpi) must stay selectable
  const yearOptions = useMemo(() => {
    const base = [initialPeriod.year - 1, initialPeriod.year, initialPeriod.year + 1]
    return base.includes(year) ? base : [...base, year].sort((a, b) => a - b)
  }, [initialPeriod.year, year])

  const kpiQuery = useMyKpisQuery(quarter, year)
  const profileQuery = useMyProfileQuery()
  const profile = profileQuery.data
  const reviewerName =
    profile?.reports_to_id && profile.reports_to_name ? profile.reports_to_name : null
  const isHC = user?.active_role === 'HC'
  const summary = kpiQuery.data
  const items = useMemo(() => summary?.items ?? [], [summary?.items])
  const totalWeight = summary?.total_weight ?? 0
  const remainingWeight = summary?.remaining_weight ?? 100
  const weightedScore = summary?.weighted_score ?? 0
  const performanceCategory = summary?.performance_category ?? 'No Targets'
  const quarterOptions = getKpiQuarterOptions(t)

  const submittedCount = useMemo(
    () => items.filter((item) => Boolean(item.actual_metric?.trim())).length,
    [items],
  )
  const isAnyReviewed = useMemo(() => hasAnyReviewedKpi(items), [items])
  const isCurrentPeriod = quarter === initialPeriod.quarter && year === initialPeriod.year

  const canManageTeamKpi = user?.active_role === 'HC' || user?.is_manager === true

  return (
    <div className="flex flex-col gap-6 pb-20">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              {t('my.badge')}
            </Badge>
            <Badge variant="outline">{t('period', { quarter, year })}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('my.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('my.description')}</p>
          {profile ? (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span>
                {reviewerName ? (
                  <Trans
                    t={t}
                    i18nKey={isHC ? 'my.reviewer.namedHc' : 'my.reviewer.named'}
                    values={{ name: reviewerName }}
                    components={{ name: <span className="font-medium text-foreground" /> }}
                  />
                ) : isHC ? (
                  t('my.reviewer.noManagerHc')
                ) : (
                  t('my.reviewer.noManager')
                )}
              </span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageTeamKpi ? (
            <Link to="/kpi/team" className={buttonVariants({ variant: 'default' })}>
              <Users className="h-4 w-4" aria-hidden="true" />
              {t('my.teamReview')}
            </Link>
          ) : null}
          <Button
            variant="outline"
            onClick={() => {
              void kpiQuery.refetch()
            }}
            disabled={kpiQuery.isFetching}
          >
            <RefreshCw
              className={cn('h-4 w-4', kpiQuery.isFetching && 'animate-spin')}
              aria-hidden="true"
            />
            {tCommon('actions.refresh')}
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1.5 sm:w-52">
            <Label htmlFor="my-kpi-quarter">{t('fields.quarter')}</Label>
            <Select
              id="my-kpi-quarter"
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

          <div className="flex flex-col gap-1.5 sm:w-36">
            <Label htmlFor="my-kpi-year">{t('fields.year')}</Label>
            <Select
              id="my-kpi-year"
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

      {kpiQuery.isLoading ? (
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
      ) : kpiQuery.isError ? (
        <Card className="border-destructive/50">
          <CardContent className="flex flex-col items-start gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive-text" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-foreground">{t('my.loadFailedTitle')}</p>
                <p className="text-xs text-muted-foreground">
                  {getKpiErrorMessage(kpiQuery.error, t('my.loadFailed'))}
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => void kpiQuery.refetch()}>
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
                  {t('my.cards.totalWeight')}
                </CardTitle>
                <Target className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold tabular-nums text-foreground">
                    {formatNumber(totalWeight)}% / 100%
                  </span>
                  <Badge variant={totalWeight === 100 ? 'success' : 'secondary'}>
                    {remainingWeight === 0
                      ? t('my.cards.complete')
                      : t('my.cards.remaining', { percent: formatNumber(remainingWeight) })}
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
                    {t('my.cards.weightedScore')}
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
                    ? t('my.cards.pendingFormula', { quarter, year })
                    : t('my.cards.formula', { quarter, year })}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {t('my.cards.progress')}
                </CardTitle>
                <ClipboardCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold tabular-nums text-foreground">
                    {formatNumber(submittedCount)} / {formatNumber(items.length)}
                  </span>
                  <Badge variant="outline">{t('my.cards.progressBadge')}</Badge>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {items.length === 0
                    ? t('my.cards.progressEmpty')
                    : t('my.cards.progressSummary', {
                        count: items.length,
                        submitted: submittedCount,
                      })}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t('my.table.title')}</CardTitle>
              <CardDescription>{t('my.table.description', { quarter, year })}</CardDescription>
            </CardHeader>
            <CardContent>
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border px-4 py-12 text-center">
                  <Inbox className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                  <h2 className="mt-3 text-base font-semibold text-foreground">
                    {t('my.table.emptyTitle')}
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-muted-foreground">
                    {reviewerName
                      ? t(isHC ? 'my.table.emptyNamedHc' : 'my.table.emptyNamed', {
                          name: reviewerName,
                          quarter,
                          year,
                        })
                      : profile
                        ? t(isHC ? 'my.table.emptyProfileHc' : 'my.table.emptyProfile', {
                            quarter,
                            year,
                          })
                        : t('my.table.emptyNoProfile', { quarter, year })}
                  </p>
                  {!isCurrentPeriod ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-4"
                      onClick={() => {
                        setQuarter(initialPeriod.quarter)
                        setYear(initialPeriod.year)
                      }}
                    >
                      {t('my.table.jumpToCurrent', {
                        quarter: initialPeriod.quarter,
                        year: initialPeriod.year,
                      })}
                    </Button>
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

                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              onClick={() => setEditingKpi(item)}
                            >
                              <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                              {item.actual_metric
                                ? t('my.table.editRealization')
                                : t('my.table.submitRealization')}
                            </Button>
                            <IconButton
                              label={t('common.viewDetails')}
                              onClick={() => setDetailKpi(item)}
                              icon={<Eye aria-hidden="true" />}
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
                          <TableHead className="w-48 text-right">{t('my.table.action')}</TableHead>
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
                              className="cursor-pointer hover:bg-muted/40"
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
                                <div className="flex items-center justify-end gap-1.5">
                                  <IconButton
                                    label={t('common.viewDetails')}
                                    onClick={() => setDetailKpi(item)}
                                    icon={<Eye aria-hidden="true" />}
                                  />
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setEditingKpi(item)}
                                  >
                                    <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                                    {item.actual_metric
                                      ? t('my.table.editRealization')
                                      : t('my.table.submitRealization')}
                                  </Button>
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

      <KpiDetailDialog
        kpi={detailKpi}
        open={Boolean(detailKpi)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDetailKpi(null)
          }
        }}
        feedbackLabel={t('my.table.managerFeedback')}
        actionSlot={
          detailKpi ? (
            <Button
              onClick={() => {
                const target = detailKpi
                setDetailKpi(null)
                setEditingKpi(target)
              }}
            >
              <PencilLine className="h-4 w-4" aria-hidden="true" />
              {detailKpi.actual_metric
                ? t('my.table.editRealization')
                : t('my.table.submitRealization')}
            </Button>
          ) : null
        }
      />

      <UpdateActualDialog
        kpi={editingKpi}
        open={Boolean(editingKpi)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setEditingKpi(null)
          }
        }}
      />
    </div>
  )
}
