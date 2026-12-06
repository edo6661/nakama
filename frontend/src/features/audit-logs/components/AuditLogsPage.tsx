import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  FileJson,
  FilterX,
  RefreshCw,
  ScrollText,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'

import { Badge, type BadgeProps } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
import { useAuditLogsQuery } from '@/features/audit-logs/hooks/useAuditLogs'
import type { AuditLog } from '@/features/audit-logs/types/audit.types'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'

const AUDIT_ENTITY_OPTIONS = [
  { value: 'branches', label: 'branches' },
  { value: 'departments', label: 'departments' },
  { value: 'positions', label: 'positions' },
  { value: 'shifts', label: 'shifts' },
  { value: 'holidays', label: 'holidays' },
  { value: 'leave_types', label: 'leave_types' },
  { value: 'user_companies', label: 'user_companies' },
  { value: 'employees', label: 'employees' },
  { value: 'employee_bank_tax', label: 'employee_bank_tax' },
  { value: 'employee_salaries', label: 'employee_salaries' },
  { value: 'attendances', label: 'attendances' },
  { value: 'attendance_corrections', label: 'attendance_corrections' },
  { value: 'employee_schedules', label: 'employee_schedules' },
  { value: 'leave_requests', label: 'leave_requests' },
  { value: 'leave_balances', label: 'leave_balances' },
  { value: 'payroll_periods', label: 'payroll_periods' },
  { value: 'kpis', label: 'kpis' },
  { value: 'manpower_requests', label: 'manpower_requests' },
  { value: 'applicants', label: 'applicants' },
  { value: 'companies', label: 'companies' },
] as const

const AUDIT_ACTION_OPTIONS = [
  'CREATE_BRANCH',
  'UPDATE_BRANCH',
  'DELETE_BRANCH',
  'CREATE_DEPARTMENT',
  'UPDATE_DEPARTMENT',
  'DELETE_DEPARTMENT',
  'CREATE_POSITION',
  'UPDATE_POSITION',
  'DELETE_POSITION',
  'CREATE_SHIFT',
  'UPDATE_SHIFT',
  'DELETE_SHIFT',
  'CREATE_HOLIDAY',
  'UPDATE_HOLIDAY',
  'DELETE_HOLIDAY',
  'CREATE_LEAVE_TYPE',
  'UPDATE_LEAVE_TYPE',
  'DELETE_LEAVE_TYPE',
  'ASSIGN_USER_ROLE',
  'UPDATE_USER_ROLE',
  'REMOVE_USER_ROLE',
  'CREATE_EMPLOYEE',
  'UPDATE_EMPLOYEE',
  'DELETE_EMPLOYEE',
  'UPSERT_EMPLOYEE_BANK_TAX',
  'UPSERT_EMPLOYEE_SALARY',
  'ENROLL_FACE',
  'CLOCK_IN',
  'CLOCK_OUT',
  'CREATE_ATTENDANCE_CORRECTION',
  'REVIEW_ATTENDANCE_CORRECTION',
  'UPSERT_ATTENDANCE_SCHEDULES',
  'ALLOCATE_LEAVE_BALANCES',
  'SUBMIT_LEAVE_REQUEST',
  'REVIEW_LEAVE_REQUEST',
  'CANCEL_LEAVE_REQUEST',
  'CREATE_PAYROLL_PERIOD',
  'CALCULATE_PAYROLL_PERIOD',
  'REVIEW_PAYROLL_PERIOD',
  'FINALIZE_PAYROLL_PERIOD',
  'DELETE_PAYROLL_PERIOD',
  'CREATE_MANPOWER_REQUEST',
  'REVIEW_MANPOWER_REQUEST',
  'PUBLISH_MANPOWER_REQUEST',
  'UPDATE_APPLICANT_STAGE',
  'GENERATE_OFFERING_LETTER',
  'CONVERT_APPLICANT_TO_EMPLOYEE',
  'CREATE_KPI',
  'UPDATE_KPI',
  'UPDATE_KPI_ACTUAL',
  'REVIEW_KPI',
  'DELETE_KPI',
  'CREATE_COMPANY',
  'UPDATE_COMPANY',
] as const

function getActionBadgeVariant(action: string): NonNullable<BadgeProps['variant']> {
  const upper = action.toUpperCase()
  if (upper.startsWith('CREATE_') || upper.startsWith('ASSIGN_')) {
    return 'success'
  }
  if (upper.startsWith('UPDATE_')) {
    return 'warning'
  }
  if (upper.startsWith('DELETE_') || upper.startsWith('REMOVE_')) {
    return 'destructive'
  }
  return 'secondary'
}

function formatAuditTimestamp(isoDate: string): string {
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) {
    return '-'
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(parsed)
}

function shortenUuid(id: string | null | undefined): string {
  if (!id) return '-'
  if (id.length <= 13) return id
  return `${id.slice(0, 8)}...${id.slice(-4)}`
}

// fallback chain: employee name -> email -> super admin -> system (user_id null)
function resolveActorLabel(log: AuditLog): { primary: string; secondary: string | null } {
  const name = log.actor_name?.trim() || null
  const email = log.actor_email?.trim() || null
  if (name) return { primary: name, secondary: email }
  if (email) return { primary: email, secondary: null }
  if (log.actor_is_super_admin) return { primary: 'Super Admin', secondary: null }
  if (log.user_id) return { primary: 'Unknown user', secondary: null }
  return { primary: 'System / Automated', secondary: null }
}

function AuditActorCell({ log }: { log: AuditLog }) {
  const { primary, secondary } = resolveActorLabel(log)
  return (
    <div className="flex min-w-0 flex-col gap-0.5" title={log.user_id ?? 'System'}>
      <div className="flex items-center gap-1.5">
        <span
          className={cn(
            'truncate text-xs font-medium',
            log.user_id ? 'text-foreground' : 'text-muted-foreground',
          )}
        >
          {primary}
        </span>
        {log.actor_is_super_admin ? (
          <Badge variant="secondary" className="text-[10px]">
            Super Admin
          </Badge>
        ) : null}
      </div>
      {secondary ? <span className="truncate text-[11px] text-muted-foreground">{secondary}</span> : null}
    </div>
  )
}

function AuditPayloadDialog({
  log,
  open,
  onOpenChange,
}: {
  log: AuditLog | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [copied, setCopied] = useState(false)

  const formattedJson = useMemo(() => {
    if (!log?.payload) {
      return 'null'
    }
    return JSON.stringify(log.payload, null, 2)
  }, [log])

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson)
      setCopied(true)
      toast.success('Copied payload JSON')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Unable to copy to clipboard')
    }
  }

  const handleCopyUserId = async (userId: string | null) => {
    if (!userId) return
    try {
      await navigator.clipboard.writeText(userId)
      toast.success('Copied user ID')
    } catch {
      toast.error('Unable to copy to clipboard')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-primary" aria-hidden="true" />
            Audit Event Payload
          </DialogTitle>
          <DialogDescription>
            Immutable event record captured during administrative mutations.
          </DialogDescription>
        </DialogHeader>

        {log ? (
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5 text-xs sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground">Action</span>
                <div>
                  <Badge variant={getActionBadgeVariant(log.action)} className="font-mono">
                    {log.action}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground">Entity</span>
                <div>
                  <Badge variant="outline" className="font-mono">
                    {log.entity}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground">Timestamp</span>
                <span className="font-medium text-foreground">
                  {formatAuditTimestamp(log.created_at)}
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground">Entity ID</span>
                <span className="truncate font-mono text-foreground" title={log.entity_id}>
                  {log.entity_id}
                </span>
              </div>
              <div className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-muted-foreground">Actor</span>
                <AuditActorCell log={log} />
                {log.user_id ? (
                  <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span className="shrink-0">User ID:</span>
                    <span className="truncate font-mono" title={log.user_id}>
                      {log.user_id}
                    </span>
                    {/* plain button: tooltips don't render inside native dialog */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="h-6 w-6"
                      aria-label="Copy user ID"
                      onClick={() => void handleCopyUserId(log.user_id)}
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  JSON Payload
                </span>
                <Button variant="outline" size="sm" onClick={() => void handleCopyJson()}>
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      Copy JSON
                    </>
                  )}
                </Button>
              </div>
              <pre className="max-h-80 overflow-auto rounded-md border border-border bg-muted p-4 font-mono text-xs leading-relaxed text-foreground">
                <code>{formattedJson}</code>
              </pre>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AuditLogsSkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-4" aria-busy="true">
      {Array.from({ length: 6 }).map((_, idx) => (
        <div key={idx} className="grid grid-cols-5 gap-4">
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-full" />
        </div>
      ))}
    </div>
  )
}

export function AuditLogsPage() {
  const [entityFilter, setEntityFilter] = useState('')
  const [actionFilter, setActionFilter] = useState('')
  const [fromFilter, setFromFilter] = useState('')
  const [toFilter, setToFilter] = useState('')
  const [pageSize, setPageSize] = useState(20)
  const [pageIndex, setPageIndex] = useState(0)
  const [inspectingLog, setInspectingLog] = useState<AuditLog | null>(null)

  const offset = pageIndex * pageSize

  const auditQuery = useAuditLogsQuery({
    entity: entityFilter || undefined,
    action: actionFilter || undefined,
    from: fromFilter || undefined,
    to: toFilter || undefined,
    limit: pageSize,
    offset,
  })

  const items = auditQuery.data?.items ?? []
  const total = auditQuery.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  const hasActiveFilters = Boolean(entityFilter || actionFilter || fromFilter || toFilter)

  const handleResetFilters = () => {
    setEntityFilter('')
    setActionFilter('')
    setFromFilter('')
    setToFilter('')
    setPageIndex(0)
  }

  const showingFrom = total === 0 ? 0 : offset + 1
  const showingTo = Math.min(offset + items.length, total)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <Badge variant="secondary">
              <ScrollText className="h-3 w-3" aria-hidden="true" />
              Company Admin Scope
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Audit Logs</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Inspect tenant-scoped immutable activity records for master data changes and role
            assignments.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => {
            void auditQuery.refetch()
          }}
          disabled={auditQuery.isFetching}
        >
          <RefreshCw
            className={cn('h-4 w-4', auditQuery.isFetching && 'animate-spin')}
            aria-hidden="true"
          />
          Refresh
        </Button>
      </div>

      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <CardTitle className="text-lg">Activity Trail</CardTitle>
              <CardDescription>
                Filter by entity, action, or date range and inspect raw JSON event payloads.
              </CardDescription>
            </div>
            {hasActiveFilters ? (
              <Button variant="ghost" size="sm" onClick={handleResetFilters}>
                <FilterX className="h-4 w-4" aria-hidden="true" />
                Reset Filters
              </Button>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-entity-filter">Entity</Label>
              <Select
                id="audit-entity-filter"
                value={entityFilter}
                onChange={(e) => {
                  setEntityFilter(e.target.value)
                  setPageIndex(0)
                }}
              >
                <option value="">All Entities</option>
                {AUDIT_ENTITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-action-filter">Action</Label>
              <Select
                id="audit-action-filter"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value)
                  setPageIndex(0)
                }}
              >
                <option value="">All Actions</option>
                {AUDIT_ACTION_OPTIONS.map((action) => (
                  <option key={action} value={action}>
                    {action}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-from-filter">From Date</Label>
              <Input
                id="audit-from-filter"
                type="date"
                value={fromFilter}
                onChange={(e) => {
                  setFromFilter(e.target.value)
                  setPageIndex(0)
                }}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-to-filter">To Date</Label>
              <Input
                id="audit-to-filter"
                type="date"
                value={toFilter}
                onChange={(e) => {
                  setToFilter(e.target.value)
                  setPageIndex(0)
                }}
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {auditQuery.isLoading ? (
            <AuditLogsSkeleton />
          ) : auditQuery.isError ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-6 py-10 text-center"
            >
              <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-destructive">Failed to Load Audit Logs</p>
                <p className="text-xs text-muted-foreground">
                  {getApiErrorMessage(auditQuery.error, 'Unable to load audit log entries.')}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void auditQuery.refetch()
                }}
              >
                Try Again
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <ScrollText className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {hasActiveFilters ? 'No Matching Audit Events' : 'No Audit Events Recorded Yet'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {hasActiveFilters
                    ? 'Try clearing or adjusting your entity, action, or date filters.'
                    : 'Administrative changes to branches, departments, shifts, holidays, and user roles will appear here.'}
                </p>
              </div>
              {hasActiveFilters ? (
                <Button variant="outline" size="sm" onClick={handleResetFilters}>
                  Clear Filters
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <Table aria-label="Company audit logs">
                <TableHeader>
                  <TableRow>
                    <TableHead>Timestamp</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Entity</TableHead>
                    <TableHead>Entity ID</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead className="text-right">Payload</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap text-xs text-foreground">
                        {formatAuditTimestamp(log.created_at)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={getActionBadgeVariant(log.action)}
                          className="font-mono text-[11px]"
                        >
                          {log.action}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-mono text-[11px]">
                          {log.entity}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <span
                          className="font-mono text-xs text-muted-foreground"
                          title={log.entity_id}
                        >
                          {shortenUuid(log.entity_id)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <AuditActorCell log={log} />
                      </TableCell>
                      <TableCell className="text-right">
                        <IconButton
                          label="Inspect JSON"
                          icon={<Code2 className="h-4 w-4" aria-hidden="true" />}
                          onClick={() => setInspectingLog(log)}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="flex flex-col items-center justify-between gap-3 border-t border-border pt-4 sm:flex-row">
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    Showing <strong className="text-foreground">{showingFrom}</strong>–
                    <strong className="text-foreground">{showingTo}</strong> of{' '}
                    <strong className="text-foreground">{total}</strong> events
                  </span>
                  <div className="w-28">
                    <Select
                      aria-label="Rows per page"
                      value={String(pageSize)}
                      onChange={(e) => {
                        setPageSize(Number.parseInt(e.target.value, 10))
                        setPageIndex(0)
                      }}
                      className="h-8 text-xs"
                    >
                      <option value="20">20 / page</option>
                      <option value="50">50 / page</option>
                      <option value="100">100 / page</option>
                    </Select>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pageIndex === 0 || auditQuery.isFetching}
                    onClick={() => setPageIndex((prev) => Math.max(0, prev - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </Button>
                  <span className="px-2 text-xs text-muted-foreground">
                    Page <strong className="text-foreground">{pageIndex + 1}</strong> of{' '}
                    <strong className="text-foreground">{totalPages}</strong>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pageIndex + 1 >= totalPages || auditQuery.isFetching}
                    onClick={() => setPageIndex((prev) => prev + 1)}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <AuditPayloadDialog
        log={inspectingLog}
        open={Boolean(inspectingLog)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setInspectingLog(null)
        }}
      />
    </div>
  )
}
