import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type MouseHandlerDataParam,
} from 'recharts'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button, buttonVariants } from '@/components/ui/button'
import { getRecruitmentStageLabel } from '@/features/dashboard/components/dashboardLabels'
import type {
  DailyAttendanceStat,
  DepartmentStat,
  PayrollTrendStat,
  StageStat,
} from '@/features/dashboard/types/dashboard.types'
import { formatDate, formatMonthYear } from '@/lib/format'
import { formatCompactIDR, formatIDR } from '@/lib/money'
import { cn } from '@/lib/utils'

const ATTENDANCE_RANGE_OPTIONS = [14, 30] as const
// keep screen-reader drill-down buttons hidden until a keyboard user tabs into them
const CHART_A11Y_LIST_CLASS =
  'sr-only focus-within:not-sr-only focus-within:mt-2 focus-within:flex focus-within:flex-wrap focus-within:gap-1.5'
const CHART_A11Y_BUTTON_CLASS =
  'rounded-sm border border-border bg-background px-2 py-1 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

// chart-level click resolves the hovered category, so zero-height bars stay clickable
function getActiveIndex(state: MouseHandlerDataParam): number | null {
  const raw = state.activeTooltipIndex
  if (typeof raw === 'number') {
    return Number.isInteger(raw) ? raw : null
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    return Number(raw)
  }
  return null
}

function selectByIndex<T>(items: ReadonlyArray<T>, onSelect: ((item: T) => void) | undefined) {
  if (!onSelect) {
    return undefined
  }
  return (state: MouseHandlerDataParam) => {
    const index = getActiveIndex(state)
    const item = index === null ? undefined : items[index]
    if (item !== undefined) {
      onSelect(item)
    }
  }
}

interface ChartEmptyAction {
  label: string
  href: string
}

function ChartEmptyState({
  message,
  action,
  heightClass = 'h-72',
}: {
  message: string
  action?: ChartEmptyAction
  heightClass?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 rounded-md border border-dashed border-border px-4 text-center text-sm text-muted-foreground',
        heightClass,
      )}
    >
      <p>{message}</p>
      {action ? (
        <Link to={action.href} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          {action.label}
        </Link>
      ) : null}
    </div>
  )
}

interface ChartTooltipPayloadItem {
  name?: string
  value?: number
  color?: string
  dataKey?: string
  payload?: { fill?: string }
}

interface CustomTooltipProps {
  active?: boolean
  payload?: ChartTooltipPayloadItem[]
  label?: string
  valueFormatter?: (value: number, name?: string) => string
  labelFormatter?: (label: string) => string
  /** drill-down hint shown only when the chart is clickable */
  hint?: string
}

function SemanticChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
  labelFormatter,
  hint,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null
  }

  const displayLabel = label && labelFormatter ? labelFormatter(label) : label

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {displayLabel ? <p className="mb-1.5 font-semibold text-foreground">{displayLabel}</p> : null}
      <div className="flex flex-col gap-1">
        {payload.map((entry, idx) => {
          const numericVal = typeof entry.value === 'number' ? entry.value : 0
          const formatted = valueFormatter
            ? valueFormatter(numericVal, entry.name)
            : String(numericVal)
          return (
            <div key={`${entry.dataKey ?? entry.name ?? idx}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.payload?.fill ?? entry.color ?? 'var(--primary)' }}
                />
                {entry.name}
              </span>
              <span className="font-medium tabular-nums text-foreground">{formatted}</span>
            </div>
          )
        })}
      </div>
      {hint ? (
        <p className="mt-1.5 border-t border-border pt-1.5 text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-')
  if (parts.length !== 3) {
    return isoDate
  }
  return `${parts[2]}/${parts[1]}`
}

export function AttendanceTrendChart({
  data,
  days,
  onDaysChange,
  onDateSelect,
  emptyAction,
}: {
  data: DailyAttendanceStat[]
  days: number
  onDaysChange: (nextDays: number) => void
  onDateSelect?: (isoDate: string) => void
  emptyAction?: ChartEmptyAction
}) {
  const { t } = useTranslation('dashboard')
  const chartData = data.map((item) => ({
    ...item,
    shortDate: formatShortDate(item.date),
  }))
  const fullDateByShortDate = new Map(
    data.map((item) => [formatShortDate(item.date), formatDate(item.date, { weekday: 'short' })]),
  )

  return (
    <Card className="col-span-full lg:col-span-2">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle as="h2" className="text-base">{t('charts.attendanceTrend.title')}</CardTitle>
          <CardDescription>
            {t('charts.attendanceTrend.description', { count: days })}
          </CardDescription>
        </div>
        <div className="flex items-center gap-1.5">
          {ATTENDANCE_RANGE_OPTIONS.map((option) => (
            <Button
              key={option}
              type="button"
              size="sm"
              variant={days === option ? 'default' : 'outline'}
              aria-pressed={days === option}
              onClick={() => onDaysChange(option)}
            >
              {t('charts.attendanceTrend.range', { count: option })}
            </Button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <ChartEmptyState message={t('charts.attendanceTrend.empty')} action={emptyAction} />
        ) : (
          <div
            role="region"
            aria-label={t('charts.attendanceTrend.title')}
            className={cn('h-72 w-full min-w-0', onDateSelect && 'cursor-pointer')}
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                onClick={selectByIndex(
                  chartData,
                  onDateSelect ? (item) => onDateSelect(item.date) : undefined,
                )}
              >
                <defs>
                  <linearGradient id="attPresentGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--success)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--success)" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="attLateGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--warning)" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="var(--warning)" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="attAlphaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--destructive)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="var(--destructive)" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={{ stroke: 'var(--border)' }}
                  tickLine={false}
                  minTickGap={16}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <SemanticChartTooltip
                      valueFormatter={(val) => t('charts.attendanceTrend.value', { count: val })}
                      labelFormatter={(label) => fullDateByShortDate.get(label) ?? label}
                      hint={onDateSelect ? t('charts.clickHint.attendanceDay') : undefined}
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--muted-foreground)' }} />
                <Area
                  type="monotone"
                  dataKey="present"
                  name={t('attendanceStatus.present')}
                  stroke="var(--success)"
                  strokeWidth={2}
                  fill="url(#attPresentGrad)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="late"
                  name={t('attendanceStatus.late')}
                  stroke="var(--warning)"
                  strokeWidth={2}
                  fill="url(#attLateGrad)"
                  isAnimationActive={false}
                />
                <Area
                  type="monotone"
                  dataKey="alpha"
                  name={t('attendanceStatus.alpha')}
                  stroke="var(--destructive)"
                  strokeWidth={2}
                  fill="url(#attAlphaGrad)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
            <ul className={CHART_A11Y_LIST_CLASS}>
              {chartData.map((item) => {
                const summaryText = `${fullDateByShortDate.get(item.shortDate) ?? item.date}: ${t('attendanceStatus.present')} ${item.present}, ${t('attendanceStatus.late')} ${item.late}, ${t('attendanceStatus.alpha')} ${item.alpha}`
                return (
                  <li key={item.date}>
                    {onDateSelect ? (
                      <button type="button" onClick={() => onDateSelect(item.date)} className={CHART_A11Y_BUTTON_CLASS}>
                        {summaryText}
                      </button>
                    ) : (
                      summaryText
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function DepartmentBreakdownChart({
  data,
  onDepartmentSelect,
  emptyAction,
}: {
  data: DepartmentStat[]
  onDepartmentSelect?: (item: DepartmentStat) => void
  emptyAction?: ChartEmptyAction
}) {
  const { t } = useTranslation('dashboard')

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="text-base">{t('charts.department.title')}</CardTitle>
        <CardDescription>{t('charts.department.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <ChartEmptyState message={t('charts.department.empty')} action={emptyAction} />
        ) : (
          <div
            role="region"
            aria-label={t('charts.department.title')}
            className={cn('h-72 w-full min-w-0', onDepartmentSelect && 'cursor-pointer')}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                onClick={selectByIndex(data, onDepartmentSelect)}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={{ stroke: 'var(--border)' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="department_name"
                  width={92}
                  tickFormatter={(value: string) =>
                    value.length > 12 ? `${value.slice(0, 11)}…` : value
                  }
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <SemanticChartTooltip
                      valueFormatter={(val) => t('charts.department.value', { count: val })}
                      hint={onDepartmentSelect ? t('charts.clickHint.department') : undefined}
                    />
                  }
                />
                <Bar
                  dataKey="employee_count"
                  name={t('charts.department.series')}
                  fill="var(--primary)"
                  radius={[0, 6, 6, 0]}
                  barSize={20}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
            <ul className={CHART_A11Y_LIST_CLASS}>
              {data.map((item) => {
                const summaryText = `${item.department_name}: ${t('charts.department.value', { count: item.employee_count })}`
                return (
                  <li key={item.department_id}>
                    {onDepartmentSelect ? (
                      <button type="button" onClick={() => onDepartmentSelect(item)} className={CHART_A11Y_BUTTON_CLASS}>
                        {summaryText}
                      </button>
                    ) : (
                      summaryText
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const STAGE_FILL_TOKENS: Record<string, string> = {
  APPLIED: 'var(--muted-foreground)',
  SCREENING: 'color-mix(in oklch, var(--primary) 65%, var(--card))',
  INTERVIEW: 'var(--warning)',
  OFFERING: 'var(--primary)',
  HIRED: 'var(--success)',
  REJECTED: 'var(--destructive)',
}

export function RecruitmentFunnelChart({
  data,
  onStageSelect,
  emptyAction,
}: {
  data: StageStat[]
  onStageSelect?: (stage: string) => void
  emptyAction?: ChartEmptyAction
}) {
  const { t } = useTranslation(['dashboard', 'common'])
  const chartData = data.map((item) => ({
    ...item,
    stageLabel: getRecruitmentStageLabel(t, item.stage),
    fill: STAGE_FILL_TOKENS[item.stage] ?? 'var(--primary)',
  }))

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="text-base">{t('charts.funnel.title')}</CardTitle>
        <CardDescription>{t('charts.funnel.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <ChartEmptyState message={t('charts.funnel.empty')} action={emptyAction} />
        ) : (
          <div
            role="region"
            aria-label={t('charts.funnel.title')}
            className={cn('h-72 w-full min-w-0', onStageSelect && 'cursor-pointer')}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 0, bottom: 4 }}
                onClick={selectByIndex(
                  chartData,
                  onStageSelect ? (item) => onStageSelect(item.stage) : undefined,
                )}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={{ stroke: 'var(--border)' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="stageLabel"
                  width={92}
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <SemanticChartTooltip
                      valueFormatter={(val) => t('charts.funnel.value', { count: val })}
                      hint={onStageSelect ? t('charts.clickHint.stage') : undefined}
                    />
                  }
                />
                <Bar
                  dataKey="count"
                  name={t('charts.funnel.series')}
                  radius={[0, 6, 6, 0]}
                  barSize={20}
                  isAnimationActive={false}
                >
                  {chartData.map((entry) => (
                    <Cell key={entry.stage} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <ul className={CHART_A11Y_LIST_CLASS}>
              {chartData.map((item) => {
                const summaryText = `${item.stageLabel}: ${t('charts.funnel.value', { count: item.count })}`
                return (
                  <li key={item.stage}>
                    {onStageSelect ? (
                      <button type="button" onClick={() => onStageSelect(item.stage)} className={CHART_A11Y_BUTTON_CLASS}>
                        {summaryText}
                      </button>
                    ) : (
                      summaryText
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function PayrollTrendChart({
  data,
  onPeriodSelect,
  emptyAction,
}: {
  data: PayrollTrendStat[]
  onPeriodSelect?: (item: PayrollTrendStat) => void
  emptyAction?: ChartEmptyAction
}) {
  const { t } = useTranslation('dashboard')
  // backend label is english-only, so derive the period label from month/year per language
  const chartData = data.map((item) => ({
    ...item,
    periodLabel: formatMonthYear(item.period_month, item.period_year, {
      month: 'short',
      fallback: item.label,
    }),
  }))

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="text-base">{t('charts.payrollTrend.title')}</CardTitle>
        <CardDescription>{t('charts.payrollTrend.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <ChartEmptyState message={t('charts.payrollTrend.empty')} action={emptyAction} />
        ) : (
          <div
            role="region"
            aria-label={t('charts.payrollTrend.title')}
            className={cn('h-72 w-full min-w-0', onPeriodSelect && 'cursor-pointer')}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 12, left: 8, bottom: 0 }}
                onClick={selectByIndex(chartData, onPeriodSelect)}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="periodLabel"
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={{ stroke: 'var(--border)' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactIDR}
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={74}
                />
                <Tooltip
                  content={
                    <SemanticChartTooltip
                      valueFormatter={(val) => formatIDR(val)}
                      hint={onPeriodSelect ? t('charts.clickHint.payrollPeriod') : undefined}
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--muted-foreground)' }} />
                <Bar
                  dataKey="total_gross"
                  name={t('charts.payrollTrend.gross')}
                  fill="var(--primary)"
                  radius={[6, 6, 0, 0]}
                  barSize={28}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="total_net"
                  name={t('charts.payrollTrend.net')}
                  fill="var(--success)"
                  radius={[6, 6, 0, 0]}
                  barSize={28}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
            <ul className={CHART_A11Y_LIST_CLASS}>
              {chartData.map((item) => {
                const summaryText = `${item.periodLabel}: ${t('charts.payrollTrend.gross')} ${formatIDR(item.total_gross)}, ${t('charts.payrollTrend.net')} ${formatIDR(item.total_net)}`
                return (
                  <li key={item.period_id}>
                    {onPeriodSelect ? (
                      <button type="button" onClick={() => onPeriodSelect(item)} className={CHART_A11Y_BUTTON_CLASS}>
                        {summaryText}
                      </button>
                    ) : (
                      summaryText
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function PersonalMonthlyAttendanceChart({
  present,
  late,
  alpha,
  onSelect,
  emptyAction,
}: {
  present: number
  late: number
  alpha: number
  onSelect?: () => void
  emptyAction?: ChartEmptyAction
}) {
  const { t } = useTranslation('dashboard')
  const hasData = present > 0 || late > 0 || alpha > 0
  const data = [
    { key: 'present', label: t('attendanceStatus.present'), count: present, fill: 'var(--success)' },
    { key: 'late', label: t('attendanceStatus.late'), count: late, fill: 'var(--warning)' },
    { key: 'alpha', label: t('attendanceStatus.alpha'), count: alpha, fill: 'var(--destructive)' },
  ]

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="text-base">{t('charts.personal.title')}</CardTitle>
        <CardDescription>{t('charts.personal.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {!hasData ? (
          <ChartEmptyState
            message={t('charts.personal.empty')}
            action={emptyAction}
            heightClass="h-64"
          />
        ) : (
          <div
            role="region"
            aria-label={t('charts.personal.title')}
            className={cn('h-64 w-full min-w-0', onSelect && 'cursor-pointer')}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                onClick={selectByIndex(data, onSelect ? () => onSelect() : undefined)}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={{ stroke: 'var(--border)' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={
                    <SemanticChartTooltip
                      valueFormatter={(val) => t('charts.personal.value', { count: val })}
                      hint={onSelect ? t('charts.clickHint.myAttendance') : undefined}
                    />
                  }
                />
                <Bar
                  dataKey="count"
                  name={t('charts.personal.series')}
                  radius={[6, 6, 0, 0]}
                  barSize={44}
                  isAnimationActive={false}
                >
                  {data.map((entry) => (
                    <Cell key={entry.key} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <ul className={CHART_A11Y_LIST_CLASS}>
              {data.map((item) => {
                const summaryText = `${item.label}: ${t('charts.personal.value', { count: item.count })}`
                return (
                  <li key={item.key}>
                    {onSelect ? (
                      <button type="button" onClick={onSelect} className={CHART_A11Y_BUTTON_CLASS}>
                        {summaryText}
                      </button>
                    ) : (
                      summaryText
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
