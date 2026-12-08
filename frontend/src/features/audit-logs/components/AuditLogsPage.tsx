import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  FileJson,
  FilterX,
  RefreshCw,
  ScrollText,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'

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
import {
  AUDIT_ENTITY_ACTIONS,
  AUDIT_ENTITY_CODES,
  getAuditActionLabel,
  getAuditEntityLabel,
  isAuditEntityCode,
  type AuditTranslator,
} from '@/features/audit-logs/components/auditLabels'
import { useAuditLogsQuery } from '@/features/audit-logs/hooks/useAuditLogs'
import type { AuditLog } from '@/features/audit-logs/types/audit.types'
import { getApiErrorMessage } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'

type BadgeVariant = NonNullable<BadgeProps['variant']>

function getActionBadgeVariant(action: string): BadgeVariant {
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
  return formatDateTime(isoDate, { withSeconds: true, fallback: '-' })
}

function shortenUuid(id: string | null | undefined): string {
  if (!id) return '-'
  if (id.length <= 13) return id
  return `${id.slice(0, 8)}...${id.slice(-4)}`
}

// fallback chain: employee name -> email -> super admin -> system (user_id null)
function resolveActorLabel(
  t: AuditTranslator,
  log: AuditLog,
): { primary: string; secondary: string | null } {
  const name = log.actor_name?.trim() || null
  const email = log.actor_email?.trim() || null
  if (name) return { primary: name, secondary: email }
  if (email) return { primary: email, secondary: null }
  if (log.actor_is_super_admin) return { primary: t('actor.superAdmin'), secondary: null }
  if (log.user_id) return { primary: t('actor.unknownUser'), secondary: null }
  return { primary: t('actor.system'), secondary: null }
}

// human label in table; raw code shown only when requested (e.g. inside detail dialog)
function AuditCodeBadge({
  label,
  code,
  variant,
  showCode = false,
}: {
  label: string | null
  code: string
  variant: BadgeVariant
  showCode?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-0.5">
      <Badge variant={variant} className={label ? undefined : 'font-mono'}>
        {label ?? code}
      </Badge>
      {showCode && label ? (
        <span className="font-mono text-xs text-muted-foreground">{code}</span>
      ) : null}
    </div>
  )
}

function AuditActorCell({ log }: { log: AuditLog }) {
  const { t } = useTranslation('audit')
  const { primary, secondary } = resolveActorLabel(t, log)
  return (
    <div
      className="flex min-w-0 flex-col gap-0.5"
      title={log.user_id ?? t('actor.systemTitle')}
    >
      <div className="flex items-center gap-1.5">
        <span
          className={cn(
            'truncate text-sm font-medium',
            log.user_id ? 'text-foreground' : 'text-muted-foreground',
          )}
        >
          {primary}
        </span>
        {log.actor_is_super_admin ? (
          <Badge variant="secondary">{t('actor.superAdmin')}</Badge>
        ) : null}
      </div>
      {secondary ? <span className="truncate text-xs text-muted-foreground">{secondary}</span> : null}
    </div>
  )
}

const PAYLOAD_ACRONYMS = new Set(['id', 'nik', 'npwp', 'ptkp', 'bpjs', 'kpi', 'wib', 'ip', 'url'])

function formatPayloadKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase()
      if (PAYLOAD_ACRONYMS.has(lower)) return lower.toUpperCase()
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

function formatPayloadValue(value: unknown, emptyValue: string): string {
  if (value === null || value === undefined) return emptyValue
  if (typeof value === 'string') return value.trim() ? value : emptyValue
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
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
  const { t } = useTranslation('audit')
  const [copied, setCopied] = useState(false)
  const [showRawJson, setShowRawJson] = useState(false)

  useEffect(() => {
    setCopied(false)
    setShowRawJson(false)
  }, [log?.id, open])

  const payloadEntries = useMemo(
    () => (log?.payload ? Object.entries(log.payload) : []),
    [log],
  )
  const hasPayload = payloadEntries.length > 0

  const formattedJson = useMemo(() => {
    if (!log?.payload) return '{}'
    return JSON.stringify(log.payload, null, 2)
  }, [log])

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson)
      setCopied(true)
      notify.success('audit:toast.payloadCopied')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      notify.error('audit:toast.copyFailed')
    }
  }

  const handleCopyText = async (value: string | null | undefined, successKey: string) => {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value)
      notify.success(successKey)
    } catch {
      notify.error('audit:toast.copyFailed')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl flex-col overflow-hidden open:flex">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <FileJson className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            {t('dialog.title')}
          </DialogTitle>
          <DialogDescription>{t('dialog.description')}</DialogDescription>
        </DialogHeader>

        {log ? (
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            <div className="flex flex-col gap-4">
              <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3.5 text-xs sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <span className="text-muted-foreground">{t('dialog.action')}</span>
                  <AuditCodeBadge
                    label={getAuditActionLabel(t, log.action)}
                    code={log.action}
                    variant={getActionBadgeVariant(log.action)}
                    showCode
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-muted-foreground">{t('dialog.entity')}</span>
                  <AuditCodeBadge
                    label={getAuditEntityLabel(t, log.entity)}
                    code={log.entity}
                    variant="outline"
                    showCode
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-muted-foreground">{t('dialog.timestamp')}</span>
                  <span className="font-medium text-foreground">
                    {formatAuditTimestamp(log.created_at)}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="text-muted-foreground">{t('dialog.entityId')}</span>
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="truncate font-mono text-foreground" title={log.entity_id}>
                      {log.entity_id}
                    </span>
                    {/* plain button: tooltips don't render inside native dialog */}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="h-7 w-7 shrink-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                      aria-label={t('dialog.copyEntityId')}
                      onClick={() => void handleCopyText(log.entity_id, 'audit:toast.entityIdCopied')}
                    >
                      <Copy className="h-3 w-3" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
                <div className="flex min-w-0 flex-col gap-1 sm:col-span-2">
                  <span className="text-muted-foreground">{t('dialog.actor')}</span>
                  <AuditActorCell log={log} />
                  {log.user_id ? (
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="shrink-0">{t('dialog.userId')}</span>
                      <span className="truncate font-mono" title={log.user_id}>
                        {log.user_id}
                      </span>
                      {/* plain button: tooltips don't render inside native dialog */}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="h-7 w-7 shrink-0 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                        aria-label={t('dialog.copyUserId')}
                        onClick={() => void handleCopyText(log.user_id, 'audit:toast.userIdCopied')}
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    {t('dialog.payloadSummary')}
                  </span>
                  {hasPayload ? (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-expanded={showRawJson}
                        onClick={() => setShowRawJson((prev) => !prev)}
                      >
                        <ChevronDown
                          className={cn(
                            'h-3.5 w-3.5 transition-transform duration-150',
                            showRawJson ? 'rotate-180' : '',
                          )}
                          aria-hidden="true"
                        />
                        {showRawJson ? t('dialog.hideRawJson') : t('dialog.showRawJson')}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCopyJson()}
                      >
                        {copied ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('dialog.copied')}
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('dialog.copyJson')}
                          </>
                        )}
                      </Button>
                    </div>
                  ) : null}
                </div>

                {hasPayload ? (
                  <dl className="divide-y divide-border rounded-md border border-border bg-background">
                    {payloadEntries.map(([key, value]) => (
                      <div
                        key={key}
                        className="grid gap-1 px-3.5 py-2.5 sm:grid-cols-[minmax(0,180px)_1fr] sm:gap-3"
                      >
                        <dt className="text-xs font-medium text-muted-foreground">
                          {formatPayloadKey(key)}
                        </dt>
                        <dd className="break-words text-sm text-foreground">
                          {formatPayloadValue(value, t('dialog.emptyValue'))}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="rounded-md border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
                    {t('dialog.noPayload')}
                  </p>
                )}

                {hasPayload && showRawJson ? (
                  <div className="flex flex-col gap-1.5 pt-1">
                    <span className="text-xs font-medium text-muted-foreground">
                      {t('dialog.jsonPayload')}
                    </span>
                    <pre className="max-h-72 overflow-auto rounded-md border border-border bg-muted p-4 font-mono text-xs leading-relaxed text-foreground">
                      <code>{formattedJson}</code>
                    </pre>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        <DialogFooter className="shrink-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {t('dialog.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function AuditLogsSkeleton() {
  return (
    <div aria-busy="true">
      <div className="divide-y divide-border rounded-md border border-border md:hidden">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="space-y-2.5 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-8 w-28" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-5 w-24" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-24" />
            </div>
          </div>
        ))}
      </div>

      <div className="hidden flex-col gap-3 rounded-md border border-border p-4 md:flex">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="grid grid-cols-6 items-center gap-4">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="ml-auto h-5 w-8" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function AuditLogsPage() {
  const { t } = useTranslation('audit')
  const [entityFilter, setEntityFilter] = useState('')
  const [actionFilter, setActionFilter] = useState('')
  const [fromFilter, setFromFilter] = useState('')
  const [toFilter, setToFilter] = useState('')
  const [pageSize, setPageSize] = useState(20)
  const [pageIndex, setPageIndex] = useState(0)
  const [inspectingLog, setInspectingLog] = useState<AuditLog | null>(null)

  const offset = pageIndex * pageSize
  const isDateRangeInvalid = Boolean(fromFilter && toFilter && fromFilter > toFilter)

  const auditQuery = useAuditLogsQuery({
    entity: entityFilter || undefined,
    action: actionFilter || undefined,
    from: isDateRangeInvalid ? undefined : fromFilter || undefined,
    to: isDateRangeInvalid ? undefined : toFilter || undefined,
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

  const handleCopyEntityId = async (entityId: string) => {
    try {
      await navigator.clipboard.writeText(entityId)
      notify.success('audit:toast.entityIdCopied')
    } catch {
      notify.error('audit:toast.copyFailed')
    }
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
              {t('header.scope')}
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('header.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('header.description')}</p>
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
          {t('header.refresh')}
        </Button>
      </div>

      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <CardTitle as="h2" className="text-lg">{t('card.title')}</CardTitle>
              <CardDescription>{t('card.description')}</CardDescription>
            </div>
            {hasActiveFilters ? (
              <Button variant="ghost" size="sm" onClick={handleResetFilters}>
                <FilterX className="h-4 w-4" aria-hidden="true" />
                {t('card.resetFilters')}
              </Button>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-entity-filter">{t('filters.entity')}</Label>
              <Select
                id="audit-entity-filter"
                value={entityFilter}
                className="truncate pr-8"
                onChange={(e) => {
                  const nextEntity = e.target.value
                  setEntityFilter(nextEntity)
                  if (
                    nextEntity &&
                    isAuditEntityCode(nextEntity) &&
                    actionFilter &&
                    !(AUDIT_ENTITY_ACTIONS[nextEntity] as readonly string[]).includes(actionFilter)
                  ) {
                    setActionFilter('')
                  }
                  setPageIndex(0)
                }}
              >
                <option value="">{t('filters.allEntities')}</option>
                {AUDIT_ENTITY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {getAuditEntityLabel(t, code) ?? code}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-action-filter">{t('filters.action')}</Label>
              <Select
                id="audit-action-filter"
                value={actionFilter}
                className="truncate pr-8"
                onChange={(e) => {
                  setActionFilter(e.target.value)
                  setPageIndex(0)
                }}
              >
                <option value="">{t('filters.allActions')}</option>
                {entityFilter && isAuditEntityCode(entityFilter)
                  ? AUDIT_ENTITY_ACTIONS[entityFilter].map((code) => (
                      <option key={code} value={code}>
                        {getAuditActionLabel(t, code) ?? code}
                      </option>
                    ))
                  : AUDIT_ENTITY_CODES.map((entity) => (
                      <optgroup key={entity} label={getAuditEntityLabel(t, entity) ?? entity}>
                        {AUDIT_ENTITY_ACTIONS[entity].map((code) => (
                          <option key={code} value={code}>
                            {getAuditActionLabel(t, code) ?? code}
                          </option>
                        ))}
                      </optgroup>
                    ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-from-filter">{t('filters.fromDate')}</Label>
              <Input
                id="audit-from-filter"
                type="date"
                value={fromFilter}
                max={toFilter || undefined}
                aria-invalid={isDateRangeInvalid || undefined}
                aria-describedby={isDateRangeInvalid ? 'audit-date-range-error' : undefined}
                onChange={(e) => {
                  setFromFilter(e.target.value)
                  setPageIndex(0)
                }}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="audit-to-filter">{t('filters.toDate')}</Label>
              <Input
                id="audit-to-filter"
                type="date"
                value={toFilter}
                min={fromFilter || undefined}
                aria-invalid={isDateRangeInvalid || undefined}
                aria-describedby={isDateRangeInvalid ? 'audit-date-range-error' : undefined}
                onChange={(e) => {
                  setToFilter(e.target.value)
                  setPageIndex(0)
                }}
              />
            </div>
          </div>

          {isDateRangeInvalid ? (
            <p id="audit-date-range-error" role="alert" className="text-xs text-destructive-text">
              {t('filters.invalidDateRange')}
            </p>
          ) : null}
        </CardHeader>

        <CardContent className="flex flex-col gap-4">
          {auditQuery.isLoading ? (
            <AuditLogsSkeleton />
          ) : auditQuery.isError ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-6 py-10 text-center"
            >
              <AlertCircle className="h-8 w-8 text-destructive-text" aria-hidden="true" />
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-destructive-text">{t('error.title')}</p>
                <p className="text-xs text-muted-foreground">
                  {getApiErrorMessage(auditQuery.error, t('error.fallback'))}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void auditQuery.refetch()
                }}
              >
                {t('error.retry')}
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <ScrollText className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {hasActiveFilters ? t('empty.filteredTitle') : t('empty.title')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {hasActiveFilters ? t('empty.filteredDescription') : t('empty.description')}
                </p>
              </div>
              {hasActiveFilters ? (
                <Button variant="outline" size="sm" onClick={handleResetFilters}>
                  {t('empty.clearFilters')}
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <div className="divide-y divide-border rounded-md border border-border md:hidden">
                {items.map((log) => (
                  <div key={log.id} className="space-y-2.5 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {formatAuditTimestamp(log.created_at)}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setInspectingLog(log)}
                      >
                        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('table.inspect')}
                      </Button>
                    </div>
                    <div className="flex flex-wrap items-start gap-2">
                      <AuditCodeBadge
                        label={getAuditActionLabel(t, log.action)}
                        code={log.action}
                        variant={getActionBadgeVariant(log.action)}
                      />
                      <AuditCodeBadge
                        label={getAuditEntityLabel(t, log.entity)}
                        code={log.entity}
                        variant="outline"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="min-w-0 flex-1">
                        <AuditActorCell log={log} />
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span
                          className="font-mono text-sm text-muted-foreground"
                          title={log.entity_id}
                        >
                          {shortenUuid(log.entity_id)}
                        </span>
                        <IconButton
                          label={t('table.copyEntityId')}
                          icon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => void handleCopyEntityId(log.entity_id)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block">
                <Table aria-label={t('table.ariaLabel')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('table.timestamp')}</TableHead>
                      <TableHead>{t('table.action')}</TableHead>
                      <TableHead>{t('table.entity')}</TableHead>
                      <TableHead>{t('table.entityId')}</TableHead>
                      <TableHead>{t('table.actor')}</TableHead>
                      <TableHead className="text-right">{t('table.payload')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="whitespace-nowrap text-sm text-foreground">
                          {formatAuditTimestamp(log.created_at)}
                        </TableCell>
                        <TableCell>
                          <AuditCodeBadge
                            label={getAuditActionLabel(t, log.action)}
                            code={log.action}
                            variant={getActionBadgeVariant(log.action)}
                          />
                        </TableCell>
                        <TableCell>
                          <AuditCodeBadge
                            label={getAuditEntityLabel(t, log.entity)}
                            code={log.entity}
                            variant="outline"
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-1">
                            <span
                              className="font-mono text-sm text-muted-foreground"
                              title={log.entity_id}
                            >
                              {shortenUuid(log.entity_id)}
                            </span>
                            <IconButton
                              label={t('table.copyEntityId')}
                              icon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                              onClick={() => void handleCopyEntityId(log.entity_id)}
                            />
                          </div>
                        </TableCell>
                        <TableCell>
                          <AuditActorCell log={log} />
                        </TableCell>
                        <TableCell className="text-right">
                          <IconButton
                            label={t('table.inspect')}
                            icon={<Code2 className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => setInspectingLog(log)}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex flex-col items-center justify-between gap-3 border-t border-border pt-4 sm:flex-row">
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span>
                    <Trans
                      t={t}
                      i18nKey="pagination.showing"
                      values={{ from: showingFrom, to: showingTo, total }}
                      components={{ b: <strong className="text-foreground" /> }}
                    />
                  </span>
                  <div className="w-32">
                    <Select
                      id="audit-rows-per-page"
                      name="rowsPerPage"
                      aria-label={t('pagination.rowsPerPage')}
                      value={String(pageSize)}
                      onChange={(e) => {
                        setPageSize(Number.parseInt(e.target.value, 10))
                        setPageIndex(0)
                      }}
                      className="h-8 text-xs"
                    >
                      <option value="20">{t('pagination.perPage', { size: 20 })}</option>
                      <option value="50">{t('pagination.perPage', { size: 50 })}</option>
                      <option value="100">{t('pagination.perPage', { size: 100 })}</option>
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
                    {t('pagination.previous')}
                  </Button>
                  <span className="px-2 text-xs text-muted-foreground">
                    <Trans
                      t={t}
                      i18nKey="pagination.page"
                      values={{ page: pageIndex + 1, total: totalPages }}
                      components={{ b: <strong className="text-foreground" /> }}
                    />
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pageIndex + 1 >= totalPages || auditQuery.isFetching}
                    onClick={() => setPageIndex((prev) => prev + 1)}
                  >
                    {t('pagination.next')}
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
