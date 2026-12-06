import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle,
  Award,
  CheckCircle2,
  ClipboardCheck,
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
import {
  formatWeightedScore,
  getCurrentWibPeriod,
  getPerformanceBadgeVariant,
  KPI_QUARTERS,
} from '@/features/kpi/components/kpiUtils'
import {
  getKpiErrorMessage,
  useMyKpisQuery,
  useUpdateKpiActualMutation,
} from '@/features/kpi/hooks/useKpis'
import type { KpiItem } from '@/features/kpi/types/kpi.types'
import { parseIntParam, useSearchParamState } from '@/lib/searchParams'
import { cn } from '@/lib/utils'

const parseQuarterParam = parseIntParam(1, 4)
const parseYearParam = parseIntParam(2000, 2100)

const updateActualSchema = z.object({
  actual_metric: z
    .string()
    .trim()
    .min(1, 'Actual realization is required')
    .max(2000, 'Actual realization must be at most 2,000 characters'),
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
  const updateActualMutation = useUpdateKpiActualMutation()

  const form = useForm<UpdateActualValues>({
    resolver: zodResolver(updateActualSchema),
    defaultValues: {
      actual_metric: '',
    },
  })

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
        message: getKpiErrorMessage(err, 'Unable to update KPI realization.'),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Submit KPI Realization</DialogTitle>
          <DialogDescription>
            Record your measurable achievement against the assigned target for Q{kpi?.quarter}{' '}
            {kpi?.year}.
          </DialogDescription>
        </DialogHeader>

        {kpi ? (
          <form
            onSubmit={handleSubmit}
            onChange={() => {
              if (form.formState.errors.root) form.clearErrors('root')
            }}
            className="flex flex-col gap-4"
          >
            <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">{kpi.title}</span>
                <Badge variant="secondary">{kpi.weight_percentage}% Weight</Badge>
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">Target Metric:</span>{' '}
                {kpi.target_metric}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="kpi-actual-metric">Actual Realization</Label>
              <textarea
                id="kpi-actual-metric"
                rows={4}
                placeholder="Describe your actual output, metrics, and supporting evidence..."
                aria-invalid={Boolean(form.formState.errors.actual_metric)}
                className="flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
                {...form.register('actual_metric')}
              />
              {form.formState.errors.actual_metric ? (
                <p className="text-xs text-destructive">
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
                Cancel
              </Button>
              <Button type="submit" disabled={updateActualMutation.isPending}>
                {updateActualMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                )}
                Save Realization
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export function MyKpiPage() {
  const { user } = useAuth()
  const initialPeriod = useMemo(() => getCurrentWibPeriod(), [])
  const [quarter, setQuarter] = useSearchParamState(
    'quarter',
    parseQuarterParam,
    initialPeriod.quarter,
  )
  const [year, setYear] = useSearchParamState('year', parseYearParam, initialPeriod.year)
  const [editingKpi, setEditingKpi] = useState<KpiItem | null>(null)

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

  const submittedCount = useMemo(
    () => items.filter((item) => Boolean(item.actual_metric?.trim())).length,
    [items],
  )

  const canManageTeamKpi = user?.active_role === 'HC' || user?.is_manager === true

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <Target className="h-3.5 w-3.5" aria-hidden="true" />
              Quarterly KPI
            </Badge>
            <Badge variant="outline">
              Q{quarter} {year}
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">My Quarterly KPIs</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track your quarterly objectives, submit actual realizations, and review manager scores
            and feedback.
          </p>
          {profile ? (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Info className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>
                {reviewerName ? (
                  <>
                    Your KPI targets are set and reviewed by{' '}
                    <span className="font-medium text-foreground">{reviewerName}</span> or{' '}
                    {isHC ? 'another HC reviewer' : 'HC'}.
                  </>
                ) : isHC ? (
                  'No direct manager assigned — another HC reviewer manages your KPIs (you cannot review your own).'
                ) : (
                  'No direct manager assigned — HC manages your KPIs.'
                )}
              </span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManageTeamKpi ? (
            <Link to="/kpi/team" className={buttonVariants({ variant: 'default' })}>
              <Users className="h-4 w-4" aria-hidden="true" />
              Team KPI Review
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
            Refresh
          </Button>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-end">
          <div className="flex flex-col gap-1.5 sm:w-52">
            <Label htmlFor="my-kpi-quarter">Quarter</Label>
            <Select
              id="my-kpi-quarter"
              value={String(quarter)}
              onChange={(e) => setQuarter(Number(e.target.value))}
            >
              {KPI_QUARTERS.map((q) => (
                <option key={q.value} value={q.value}>
                  {q.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="flex flex-col gap-1.5 sm:w-36">
            <Label htmlFor="my-kpi-year">Year</Label>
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
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-foreground">Unable to load KPIs</p>
                <p className="text-xs text-muted-foreground">
                  {getKpiErrorMessage(kpiQuery.error, 'Failed to fetch your quarterly KPIs.')}
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => void kpiQuery.refetch()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Total Weight Allocation
                </CardTitle>
                <Target className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold text-foreground">{totalWeight}% / 100%</span>
                  <Badge variant={totalWeight === 100 ? 'success' : 'secondary'}>
                    {remainingWeight === 0 ? 'Complete' : `${remainingWeight}% remaining`}
                  </Badge>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn(
                      'h-full rounded-full transition-all',
                      totalWeight === 100 ? 'bg-success' : 'bg-primary',
                    )}
                    style={{ width: `${Math.min(totalWeight, 100)}%` }}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Weighted Final Score
                </CardTitle>
                <Award className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-2xl font-bold text-foreground">
                    {formatWeightedScore(weightedScore)}
                    <span className="text-sm font-normal text-muted-foreground"> / 100</span>
                  </span>
                  <Badge variant={getPerformanceBadgeVariant(performanceCategory)}>
                    {performanceCategory}
                  </Badge>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  Calculated as SUM(score &times; weight / 100) across Q{quarter} {year} targets.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Realization Progress
                </CardTitle>
                <ClipboardCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold text-foreground">
                    {submittedCount} / {items.length}
                  </span>
                  <Badge variant="outline">KPI Targets</Badge>
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {items.length === 0
                    ? 'No KPI targets have been assigned for this quarter.'
                    : `${submittedCount} of ${items.length} KPI realizations submitted.`}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Assigned KPI Targets</CardTitle>
              <CardDescription>
                Submit or update your actual realization for each KPI assigned in Q{quarter}{' '}
                {year}.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-12 text-center">
                  <Inbox className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                  <h2 className="mt-3 text-base font-semibold text-foreground">
                    No KPI targets found
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-muted-foreground">
                    {reviewerName
                      ? `${reviewerName} or ${isHC ? 'another HC reviewer' : 'HC'} has not assigned any KPIs for Q${quarter} ${year}.`
                      : profile
                        ? `${isHC ? 'Another HC reviewer' : 'HC'} has not assigned any KPIs for Q${quarter} ${year}.`
                        : `Your Direct Manager or HC has not assigned any KPIs for Q${quarter} ${year}.`}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-48">KPI Title</TableHead>
                        <TableHead className="w-24">Weight</TableHead>
                        <TableHead className="min-w-52">Target Metric</TableHead>
                        <TableHead className="min-w-52">Actual Realization</TableHead>
                        <TableHead className="w-24">Score</TableHead>
                        <TableHead className="min-w-48">Manager Feedback</TableHead>
                        <TableHead className="w-40 text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell className="align-top font-medium text-foreground">
                            {item.title}
                          </TableCell>
                          <TableCell className="align-top">
                            <Badge variant="secondary">{item.weight_percentage}%</Badge>
                          </TableCell>
                          <TableCell className="align-top whitespace-pre-wrap text-sm text-muted-foreground">
                            {item.target_metric}
                          </TableCell>
                          <TableCell className="align-top whitespace-pre-wrap text-sm">
                            {item.actual_metric ? (
                              <span className="text-foreground">{item.actual_metric}</span>
                            ) : (
                              <span className="italic text-muted-foreground">
                                Not submitted yet
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="align-top font-semibold text-foreground">
                            {item.score.toFixed(2)}
                          </TableCell>
                          <TableCell className="align-top whitespace-pre-wrap text-sm text-muted-foreground">
                            {item.feedback ? (
                              <span className="text-foreground">{item.feedback}</span>
                            ) : (
                              <span className="italic">Pending review</span>
                            )}
                          </TableCell>
                          <TableCell className="align-top text-right">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditingKpi(item)}
                            >
                              <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                              {item.actual_metric ? 'Edit Realization' : 'Submit Realization'}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}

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
