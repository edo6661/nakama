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

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import type {
  DailyAttendanceStat,
  DepartmentStat,
  PayrollTrendStat,
  StageStat,
} from '@/features/dashboard/types/dashboard.types'
import { formatCompactIDR, formatIDR } from '@/lib/money'
import { cn } from '@/lib/utils'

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
  /** drill-down hint shown only when the chart is clickable */
  hint?: string
}

function SemanticChartTooltip({
  active,
  payload,
  label,
  valueFormatter,
  hint,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null
  }

  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {label ? <p className="mb-1.5 font-semibold text-foreground">{label}</p> : null}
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

function formatStageLabel(stage: string): string {
  switch (stage) {
    case 'APPLIED':
      return 'Applied'
    case 'SCREENING':
      return 'Screening'
    case 'INTERVIEW':
      return 'Interview'
    case 'OFFERING':
      return 'Offering'
    case 'HIRED':
      return 'Hired'
    case 'REJECTED':
      return 'Rejected'
    default:
      return stage
  }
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
  const chartData = data.map((item) => ({
    ...item,
    shortDate: formatShortDate(item.date),
  }))

  return (
    <Card className="col-span-full lg:col-span-2">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">Daily Attendance Trend</CardTitle>
          <CardDescription>
            Company-wide attendance breakdown over the last {days} days (WIB)
          </CardDescription>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={days === 14 ? 'default' : 'outline'}
            onClick={() => onDaysChange(14)}
          >
            14 Days
          </Button>
          <Button
            type="button"
            size="sm"
            variant={days === 30 ? 'default' : 'outline'}
            onClick={() => onDaysChange(30)}
          >
            30 Days
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            No attendance records found for this period.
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
                      valueFormatter={(val) => `${val} employee(s)`}
                      hint={onDateSelect ? "Click to open this day's recap" : undefined}
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--muted-foreground)' }} />
                <Area
                  type="monotone"
                  dataKey="present"
                  name="Present"
                  stroke="var(--success)"
                  strokeWidth={2}
                  fill="url(#attPresentGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="late"
                  name="Late"
                  stroke="var(--warning)"
                  strokeWidth={2}
                  fill="url(#attLateGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="alpha"
                  name="Alpha"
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
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Headcount by Department</CardTitle>
        <CardDescription>Active employees distributed across company departments</CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            No departments configured yet.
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
                      valueFormatter={(val) => `${val} active`}
                      hint={onDepartmentSelect ? 'Click to view these employees' : undefined}
                    />
                  }
                />
                <Bar
                  dataKey="employee_count"
                  name="Active Employees"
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
  const chartData = data.map((item) => ({
    ...item,
    stageLabel: formatStageLabel(item.stage),
  }))

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Recruitment Pipeline Funnel</CardTitle>
        <CardDescription>Applicant distribution across hiring stages</CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            No applicants recorded yet.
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
                      valueFormatter={(val) => `${val} applicant(s)`}
                      hint={onStageSelect ? 'Click to open this stage in the pipeline' : undefined}
                    />
                  }
                />
                <Bar dataKey="count" name="Applicants" radius={[6, 6, 0, 0]} barSize={32}>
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
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Monthly Payroll Trend</CardTitle>
        <CardDescription>
          Gross earnings vs net take-home pay across finalized periods (up to 6 periods)
        </CardDescription>
      </CardHeader>
      <CardContent>
        {data.length === 0 ? (
          <div className="flex h-72 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground">
            No finalized payroll periods available yet.
          </div>
        ) : (
          <div className={cn('h-72 w-full min-w-0', onPeriodSelect && 'cursor-pointer')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                margin={{ top: 8, right: 12, left: 8, bottom: 0 }}
                onClick={selectByIndex(data, onPeriodSelect)}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis
                  dataKey="label"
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
                      hint={onPeriodSelect ? 'Click to open this payroll period' : undefined}
                    />
                  }
                />
                <Legend wrapperStyle={{ fontSize: '12px', color: 'var(--muted-foreground)' }} />
                <Bar
                  dataKey="total_gross"
                  name="Total Gross"
                  fill="var(--primary)"
                  radius={[6, 6, 0, 0]}
                  barSize={28}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="total_net"
                  name="Total Net (THP)"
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
  const data = [
    { status: 'Present', count: present, fill: 'var(--success)' },
    { status: 'Late', count: late, fill: 'var(--warning)' },
    { status: 'Alpha', count: alpha, fill: 'var(--destructive)' },
  ]

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">My Attendance This Month</CardTitle>
        <CardDescription>Monthly summary of your recorded workdays</CardDescription>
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
                dataKey="status"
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
                    valueFormatter={(val) => `${val} day(s)`}
                    hint={onSelect ? 'Click to open my attendance' : undefined}
                  />
                }
              />
              <Bar dataKey="count" name="Days" radius={[6, 6, 0, 0]} barSize={44}>
                {data.map((entry) => (
                  <Cell key={entry.status} fill={entry.fill} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}
