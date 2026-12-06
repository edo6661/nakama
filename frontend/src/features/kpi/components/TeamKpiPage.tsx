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
  Plus,
  RefreshCw,
  Target,
  Trash2,
  UserCheck,
} from 'lucide-react'
import { useEffect, useId, useMemo, useState } from 'react'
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
import {
  formatWeightedScore,
  getAddTargetState,
  getCurrentWibPeriod,
  getPerformanceBadgeVariant,
  KPI_PERFORMANCE_CATEGORIES,
  KPI_QUARTERS,
} from '@/features/kpi/components/kpiUtils'
import {
  getKpiErrorMessage,
  useCreateKpiMutation,
  useDeleteKpiMutation,
  useReviewKpiMutation,
  useTeamKpisQuery,
  useUpdateKpiMutation,
} from '@/features/kpi/hooks/useKpis'
import type { KpiItem } from '@/features/kpi/types/kpi.types'
import { cn } from '@/lib/utils'

function createKpiTargetSchema(availableWeight: number) {
  return z.object({
    title: z
      .string()
      .trim()
      .min(1, 'KPI title is required')
      .max(200, 'KPI title must be at most 200 characters'),
    weight_percentage: z.coerce
      .number()
      .int('Weight must be a whole number')
      .min(1, 'Minimum weight is 1%')
      .max(
        availableWeight > 0 ? availableWeight : 100,
        `Weight cannot exceed available budget of ${availableWeight}%`,
      ),
    target_metric: z
      .string()
      .trim()
      .min(1, 'Target metric is required')
      .max(2000, 'Target metric must be at most 2,000 characters'),
  })
}

const reviewKpiSchema = z.object({
  score: z.coerce
    .number()
    .refine((val) => Number.isFinite(val) && val >= 0 && val <= 100, {
      message: 'Score must be between 0 and 100',
    }),
  feedback: z.string().trim().max(2000, 'Feedback must be at most 2,000 characters'),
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
          isEditing ? 'Unable to update KPI target.' : 'Unable to create KPI target.',
        ),
      })
    }
  })

  return (
    <form
      onSubmit={handleSubmit}
      onChange={() => {
        if (form.formState.errors.root) form.clearErrors('root')
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center justify-between rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
        <span className="text-muted-foreground">
          {isEditing ? 'Maximum weight allowed for this KPI' : 'Available quarterly weight budget'}
        </span>
        <Badge variant={availableWeight > 0 ? 'secondary' : 'destructive'}>
          {availableWeight}% available
        </Badge>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="kpi-title">KPI Title</Label>
        <Input
          id="kpi-title"
          placeholder="e.g. Improve API p95 latency below 150ms"
          aria-invalid={Boolean(form.formState.errors.title)}
          {...form.register('title')}
        />
        {form.formState.errors.title ? (
          <p className="text-xs text-destructive">{form.formState.errors.title.message}</p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="kpi-weight">Weight Percentage (%)</Label>
        <Input
          id="kpi-weight"
          type="number"
          min={1}
          max={availableWeight > 0 ? availableWeight : 100}
          aria-invalid={Boolean(form.formState.errors.weight_percentage)}
          {...form.register('weight_percentage')}
        />
        {form.formState.errors.weight_percentage ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.weight_percentage.message}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="kpi-target-metric">Target Metric</Label>
        <textarea
          id="kpi-target-metric"
          rows={3}
          placeholder="Define clear, measurable success criteria..."
          aria-invalid={Boolean(form.formState.errors.target_metric)}
          className="flex min-h-20 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
          {...form.register('target_metric')}
        />
        {form.formState.errors.target_metric ? (
          <p className="text-xs text-destructive">
            {form.formState.errors.target_metric.message}
          </p>
        ) : null}
      </div>

      {form.formState.errors.root?.message ? (
        <InlineAlert>{form.formState.errors.root.message}</InlineAlert>
      ) : null}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={isPending || availableWeight <= 0}>
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : isEditing ? (
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" aria-hidden="true" />
          )}
          {isEditing ? 'Update KPI Target' : 'Save KPI Target'}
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
  const availableWeight = remainingWeight + (editingKpi ? editingKpi.weight_percentage : 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{editingKpi ? 'Edit KPI Target' : 'Add KPI Target'}</DialogTitle>
          <DialogDescription>
            {editingKpi ? 'Update' : 'Assign'} a quarterly KPI objective for{' '}
            <span className="font-medium">{employeeName}</span> in Q{quarter} {year}.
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
  const reviewMutation = useReviewKpiMutation()

  const form = useForm<ReviewKpiFormInput, unknown, ReviewKpiValues>({
    resolver: zodResolver(reviewKpiSchema),
    defaultValues: {
      score: 0,
      feedback: '',
    },
  })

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
        message: getKpiErrorMessage(err, 'Unable to save KPI review.'),
      })
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Review KPI Performance</DialogTitle>
          <DialogDescription>
            Evaluate actual realization and assign a score from 0 to 100 with constructive
            feedback.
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
            <div className="rounded-md border border-border bg-muted/40 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">{kpi.title}</span>
                <Badge variant="secondary">{kpi.weight_percentage}% Weight</Badge>
              </div>
              <p className="mt-2 text-muted-foreground">
                <span className="font-medium text-foreground">Target:</span> {kpi.target_metric}
              </p>
              <p className="mt-1.5 text-muted-foreground">
                <span className="font-medium text-foreground">Employee Realization:</span>{' '}
                {kpi.actual_metric || 'Not submitted yet'}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="review-kpi-score">Score (0 - 100)</Label>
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
                <p className="text-xs text-destructive">{form.formState.errors.score.message}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="review-kpi-feedback">Manager Feedback</Label>
              <textarea
                id="review-kpi-feedback"
                rows={4}
                placeholder="Provide performance feedback, strengths, and coaching notes..."
                aria-invalid={Boolean(form.formState.errors.feedback)}
                className="flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive"
                {...form.register('feedback')}
              />
              {form.formState.errors.feedback ? (
                <p className="text-xs text-destructive">{form.formState.errors.feedback.message}</p>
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
                Cancel
              </Button>
              <Button type="submit" disabled={reviewMutation.isPending}>
                {reviewMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                )}
                Submit Review
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

export function TeamKpiPage() {
  const { user } = useAuth()
  const isHC = user?.active_role === 'HC'
  const initialPeriod = useMemo(() => getCurrentWibPeriod(), [])

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('')
  const [quarter, setQuarter] = useState<number>(initialPeriod.quarter)
  const [year, setYear] = useState<number>(initialPeriod.year)
  const [isTargetDialogOpen, setIsTargetDialogOpen] = useState(false)
  const [editingKpi, setEditingKpi] = useState<KpiItem | null>(null)
  const [reviewTarget, setReviewTarget] = useState<KpiItem | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<KpiItem | null>(null)

  const yearOptions = useMemo(
    () => [initialPeriod.year - 1, initialPeriod.year, initialPeriod.year + 1],
    [initialPeriod.year],
  )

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
  const deleteMutation = useDeleteKpiMutation()

  const summary = teamKpiQuery.data
  const items = summary?.items ?? []
  const totalWeight = summary?.total_weight ?? 0
  const remainingWeight = summary?.remaining_weight ?? 100
  const weightedScore = summary?.weighted_score ?? 0
  const performanceCategory = summary?.performance_category ?? 'No Targets'

  const myEmployeeId = myProfileQuery.data?.id ?? user?.employee_id ?? null
  const isSelectedEmployeeSelf = Boolean(
    selectedEmployee && myEmployeeId && selectedEmployee.id === myEmployeeId,
  )
  const isTargetButtonLoading = isLoadingEmployees || teamKpiQuery.isLoading
  const addTargetState = getAddTargetState({
    hasEmployee: Boolean(selectedEmployee),
    isLoading: isTargetButtonLoading,
    isSelf: isSelectedEmployeeSelf,
    remainingWeight,
    isError: teamKpiQuery.isError,
  })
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
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {isHC ? 'HC Performance Console' : 'Direct Manager Console'}
            </Badge>
            <Badge variant="outline">
              Q{quarter} {year}
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Team KPI Management &amp; Review
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Set quarterly KPI targets within a 100% weight budget and evaluate team realizations.
          </p>
        </div>

        <div className="flex flex-col items-start gap-1.5 sm:items-end">
          <div className="flex flex-wrap items-center gap-2">
            <Link to="/kpi" className={buttonVariants({ variant: 'outline' })}>
              <Target className="h-4 w-4" aria-hidden="true" />
              My KPIs
            </Link>
            <Button
              variant="outline"
              onClick={() => {
                void teamKpiQuery.refetch()
              }}
              disabled={!activeEmployeeId || teamKpiQuery.isFetching}
            >
              <RefreshCw
                className={cn('h-4 w-4', teamKpiQuery.isFetching && 'animate-spin')}
                aria-hidden="true"
              />
              Refresh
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
              Add KPI Target
            </Button>
          </div>
          {addTargetState.reason ? (
            <p
              id={addTargetHelperId}
              className={cn(
                'text-xs sm:text-right',
                teamKpiQuery.isError && addTargetState.disabled
                  ? 'text-destructive'
                  : 'text-muted-foreground',
              )}
            >
              {addTargetState.reason}
            </p>
          ) : null}
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-4 pt-6 sm:grid-cols-4">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor="team-kpi-employee">
              {isHC ? 'Company Employee' : 'Direct Report'}
            </Label>
            <Select
              id="team-kpi-employee"
              value={activeEmployeeId}
              disabled={isLoadingEmployees || employees.length === 0}
              onChange={(e) => setSelectedEmployeeId(e.target.value)}
            >
              {employees.length === 0 ? (
                <option value="">
                  {isLoadingEmployees ? 'Loading employees...' : 'No eligible employees found'}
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
            <Label htmlFor="team-kpi-quarter">Quarter</Label>
            <Select
              id="team-kpi-quarter"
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

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="team-kpi-year">Year</Label>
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

      <div
        role="note"
        aria-label="How KPIs work"
        className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground"
      >
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold text-foreground">How KPIs work</p>
          <ul className="list-disc space-y-0.5 pl-4">
            <li>
              HC or the employee&apos;s direct manager creates quarterly targets (weights add up to
              100%); <span className="font-medium text-foreground">nobody sets targets for themselves</span>.
            </li>
            <li>
              The employee submits actual realizations; the direct manager or HC reviews and scores
              each KPI (0–100). Weighted score = &Sigma;(score &times; weight / 100).
            </li>
            <li>
              Categories:{' '}
              {KPI_PERFORMANCE_CATEGORIES.map((category, index) => (
                <span key={category.label}>
                  {index > 0 ? ', ' : null}
                  <span className="font-medium text-foreground">{category.label}</span> (
                  {category.threshold})
                </span>
              ))}
              .
            </li>
          </ul>
        </div>
      </div>

      {isErrorEmployees ? (
        <Card className="border-destructive/50">
          <CardContent className="flex items-start gap-3 pt-6">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-foreground">Unable to load team members</p>
              <p className="text-xs text-muted-foreground">
                {getKpiErrorMessage(employeeError, 'Failed to load employee list.')}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : !isLoadingEmployees && employees.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <Inbox className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-foreground">No employees to review</h2>
            <p className="mt-1 max-w-md text-sm text-muted-foreground">
              {isHC
                ? 'There are no active employees in this company yet.'
                : 'You currently have no direct reports assigned under your management.'}
            </p>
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
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-foreground">Unable to load team KPIs</p>
                <p className="text-xs text-muted-foreground">
                  {getKpiErrorMessage(teamKpiQuery.error, 'Failed to fetch employee KPIs.')}
                </p>
              </div>
            </div>
            <Button variant="outline" size="sm" onClick={() => void teamKpiQuery.refetch()}>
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
                  Weight Allocation
                </CardTitle>
                <Target className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </CardHeader>
              <CardContent>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-2xl font-bold text-foreground">{totalWeight}% / 100%</span>
                  <Badge variant={remainingWeight === 0 ? 'success' : 'secondary'}>
                    {remainingWeight === 0 ? '100% Allocated' : `${remainingWeight}% available`}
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
                  Weighted Score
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
                  Weighted total across {items.length} KPI target{items.length === 1 ? '' : 's'}.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Selected Employee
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
                {selectedEmployee?.full_name}&apos;s KPIs — Q{quarter} {year}
              </CardTitle>
              <CardDescription>
                Review submitted realizations, assign scores (0–100), or manage quarterly targets.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {items.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-12 text-center">
                  <Inbox className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
                  <h2 className="mt-3 text-base font-semibold text-foreground">
                    No KPI targets assigned yet
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-muted-foreground">
                    Add quarterly KPI targets for {selectedEmployee?.full_name} up to a total weight
                    of 100%.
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
                    Add First KPI Target
                  </Button>
                  {addTargetState.reason ? (
                    <p
                      id={emptyAddTargetHelperId}
                      className={cn(
                        'mt-2 max-w-md text-xs',
                        teamKpiQuery.isError && addTargetState.disabled
                          ? 'text-destructive'
                          : 'text-muted-foreground',
                      )}
                    >
                      {addTargetState.reason}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-44">KPI Title</TableHead>
                        <TableHead className="w-24">Weight</TableHead>
                        <TableHead className="min-w-48">Target Metric</TableHead>
                        <TableHead className="min-w-48">Actual Realization</TableHead>
                        <TableHead className="w-24">Score</TableHead>
                        <TableHead className="min-w-44">Feedback</TableHead>
                        <TableHead className="w-56 text-right">Actions</TableHead>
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
                              <span className="italic">No feedback yet</span>
                            )}
                          </TableCell>
                          <TableCell className="align-top text-right">
                            <div className="flex justify-end gap-1">
                              <IconButton
                                label="Edit"
                                aria-label={`Edit KPI ${item.title}`}
                                onClick={() => openEditDialog(item)}
                                icon={<PencilLine aria-hidden="true" />}
                              />
                              <IconButton
                                label="Review"
                                aria-label={`Review KPI ${item.title}`}
                                onClick={() => setReviewTarget(item)}
                                icon={<ClipboardCheck aria-hidden="true" />}
                              />
                              <IconButton
                                label="Delete"
                                aria-label={`Delete KPI ${item.title}`}
                                destructive
                                onClick={() => setDeleteTarget(item)}
                                icon={<Trash2 aria-hidden="true" />}
                              />
                            </div>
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
            <DialogTitle>Delete KPI Target</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete &ldquo;{deleteTarget?.title}&rdquo; (
              {deleteTarget?.weight_percentage}%)? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleteMutation.isPending}
            >
              Cancel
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
              Delete KPI
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
