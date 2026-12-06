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

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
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

interface ChartTooltipPayloadItem {
  name?: string
  value?: number
  color?: string
  dataKey?: string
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
                  style={{ backgroundColor: entry.color ?? 'var(--primary)' }}
                />
                {entry.name}
              </span>
              <span className="font-medium tabular-nums text-foreground">{formatted}</span>
            </div>
          )
        })}
      </div>
      {hint ? (
        <p className="mt-1.5 border-t border-border pt-1.5 text-[11px] text-muted-foreground">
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
}: {
  data: DailyAttendanceStat[]
  days: number
  onDaysChange: (nextDays: number) => void
  onDateSelect?: (isoDate: string) => void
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
          <CardTitle className="text-base">{t('charts.attendanceTrend.title')}</CardTitle>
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
          <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {t('charts.attendanceTrend.empty')}
          </div>
        ) : (
          <div className={cn('h-72 w-full min-w-0', onDateSelect && 'cursor-pointer')}>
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
                />
                <Area
                  type="monotone"
                  dataKey="late"
                  name={t('attendanceStatus.late')}
                  stroke="var(--warning)"
                  strokeWidth={2}
                  fill="url(#attLateGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="alpha"
                  name={t('attendanceStatus.alpha')}
                  stroke="var(--destructive)"
                  strokeWidth={2}
                  fill="url(#attAlphaGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function DepartmentBreakdownChart({
  data,
  onDepartmentSelect,
}: {
  data: DepartmentStat[]
  onDepartmentSelect?: (item: DepartmentStat) => void
}) {
  const { t } = useTranslation('dashboard')

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('charts.department.title')}</CardTitle>
        <CardDescription>{t('charts.department.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {t('charts.department.empty')}
          </div>
        ) : (
          <div className={cn('h-72 w-full min-w-0', onDepartmentSelect && 'cursor-pointer')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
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
                  width={110}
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
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

const STAGE_FILL_TOKENS: Record<string, string> = {
  APPLIED: 'var(--primary)',
  SCREENING: 'var(--accent-foreground)',
  INTERVIEW: 'var(--warning)',
  OFFERING: 'var(--primary)',
  HIRED: 'var(--success)',
  REJECTED: 'var(--destructive)',
}

export function RecruitmentFunnelChart({
  data,
  onStageSelect,
}: {
  data: StageStat[]
  onStageSelect?: (stage: string) => void
}) {
  const { t } = useTranslation(['dashboard', 'common'])
  const chartData = data.map((item) => ({
    ...item,
    stageLabel: getRecruitmentStageLabel(t, item.stage),
  }))

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('charts.funnel.title')}</CardTitle>
        <CardDescription>{t('charts.funnel.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {t('charts.funnel.empty')}
          </div>
        ) : (
          <div className={cn('h-72 w-full min-w-0', onStageSelect && 'cursor-pointer')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                onClick={selectByIndex(
                  chartData,
                  onStageSelect ? (item) => onStageSelect(item.stage) : undefined,
                )}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="stageLabel"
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
                      valueFormatter={(val) => t('charts.funnel.value', { count: val })}
                      hint={onStageSelect ? t('charts.clickHint.stage') : undefined}
                    />
                  }
                />
                <Bar
                  dataKey="count"
                  name={t('charts.funnel.series')}
                  radius={[6, 6, 0, 0]}
                  barSize={32}
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.stage}
                      fill={STAGE_FILL_TOKENS[entry.stage] ?? 'var(--primary)'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export function PayrollTrendChart({
  data,
  onPeriodSelect,
}: {
  data: PayrollTrendStat[]
  onPeriodSelect?: (item: PayrollTrendStat) => void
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
        <CardTitle className="text-base">{t('charts.payrollTrend.title')}</CardTitle>
        <CardDescription>{t('charts.payrollTrend.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            {t('charts.payrollTrend.empty')}
          </div>
        ) : (
          <div className={cn('h-72 w-full min-w-0', onPeriodSelect && 'cursor-pointer')}>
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
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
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
}: {
  present: number
  late: number
  alpha: number
  onSelect?: () => void
}) {
  const { t } = useTranslation('dashboard')
  const data = [
    { key: 'present', label: t('attendanceStatus.present'), count: present, fill: 'var(--success)' },
    { key: 'late', label: t('attendanceStatus.late'), count: late, fill: 'var(--warning)' },
    { key: 'alpha', label: t('attendanceStatus.alpha'), count: alpha, fill: 'var(--destructive)' },
  ]

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t('charts.personal.title')}</CardTitle>
        <CardDescription>{t('charts.personal.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className={cn('h-64 w-full min-w-0', onSelect && 'cursor-pointer')}>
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
              >
                {data.map((entry) => (
                  <Cell key={entry.key} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}
