import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Minus,
  Plus,
  RotateCcw,
  Users,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/state-views'
import { EmployeeAvatar } from '@/features/employees/components/EmployeeAvatar'
import {
  getEmployeeStatusBadgeVariant,
  getEmployeeStatusLabel,
} from '@/features/employees/components/employeeUtils'
import {
  buildOrgChartTree,
  collectExpandableNodeIds,
  type OrgChartNode,
} from '@/features/employees/components/orgChartUtils'
import type { Employee } from '@/features/employees/types/employee.types'
import { cn } from '@/lib/utils'

const MIN_ZOOM = 0.5
const MAX_ZOOM = 1.3
const ZOOM_STEP = 0.1
const AUTO_EXPAND_ALL_THRESHOLD = 40

export interface EmployeeOrgChartProps {
  employees: Employee[]
  total: number
  truncated: boolean
  isLoading: boolean
  isError: boolean
  errorMessage?: string
  hasActiveFilters: boolean
  canCreate?: boolean
  onRetry: () => void
  onResetFilters: () => void
  onCreateEmployee?: () => void
}

interface OrgChartBranchProps {
  node: OrgChartNode
  expandedIds: Set<string>
  onToggleExpand: (id: string) => void
}

function OrgChartBranch({ node, expandedIds, onToggleExpand }: OrgChartBranchProps) {
  const { t } = useTranslation('employees')
  const { employee, children, directReportsCount } = node
  const hasChildren = children.length > 0
  const isExpanded = hasChildren && expandedIds.has(employee.id)

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex flex-col items-center">
        <Link
          to={`/employees/${employee.id}`}
          className={cn(
            'group flex w-56 flex-col gap-2.5 rounded-xl border border-border bg-card p-3.5 text-left shadow-xs transition-all',
            'hover:border-primary/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          )}
        >
          <div className="flex items-start gap-3">
            <EmployeeAvatar
              name={employee.full_name}
              photoUrl={employee.face_photo_url}
              size="md"
              previewable={false}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                {employee.full_name}
              </p>
              <p className="truncate text-xs font-medium text-muted-foreground">
                {employee.position_name}
              </p>
              <p className="truncate text-[11px] text-muted-foreground/80">
                {employee.department_name}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {directReportsCount > 0
                ? t('orgChart.directReports', { count: directReportsCount })
                : t('orgChart.noDirectReports')}
            </span>

            {employee.status !== 'ACTIVE' ? (
              <Badge
                variant={getEmployeeStatusBadgeVariant(employee.status)}
                className="shrink-0 px-1.5 py-0 text-[10px]"
              >
                {getEmployeeStatusLabel(t, employee.status)}
              </Badge>
            ) : null}
          </div>
        </Link>

        {hasChildren ? (
          <button
            type="button"
            aria-expanded={isExpanded}
            aria-label={
              isExpanded
                ? t('orgChart.collapseBranch', { name: employee.full_name })
                : t('orgChart.expandBranch', { name: employee.full_name })
            }
            onClick={() => onToggleExpand(employee.id)}
            className={cn(
              'z-10 -mt-3 inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border border-border bg-background px-2 text-xs font-medium text-muted-foreground shadow-xs transition-colors',
              'hover:border-primary/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            )}
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{directReportsCount}</span>
          </button>
        ) : null}
      </div>

      {isExpanded ? (
        <>
          <div className="h-4 w-px bg-border" aria-hidden="true" />
          <div className="flex items-start justify-center">
            {children.map((child, index) => {
              const isFirst = index === 0
              const isLast = index === children.length - 1
              const isSingle = children.length === 1

              return (
                <div key={child.employee.id} className="flex flex-col items-center px-2.5">
                  {isSingle ? (
                    <div className="h-4 w-px bg-border" aria-hidden="true" />
                  ) : (
                    <div className="flex h-5 w-full items-stretch" aria-hidden="true">
                      <div className={cn('flex-1', !isFirst && 'border-t border-border')} />
                      <div className="w-px bg-border" />
                      <div className={cn('flex-1', !isLast && 'border-t border-border')} />
                    </div>
                  )}
                  <OrgChartBranch
                    node={child}
                    expandedIds={expandedIds}
                    onToggleExpand={onToggleExpand}
                  />
                </div>
              )
            })}
          </div>
        </>
      ) : null}
    </div>
  )
}

function OrgChartSkeleton() {
  return (
    <div className="flex flex-col items-center gap-6 py-8">
      <div className="flex w-56 items-center gap-3 rounded-xl border border-border p-3.5">
        <Skeleton className="h-10 w-10 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div key={idx} className="flex w-56 items-center gap-3 rounded-xl border border-border p-3.5">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-20" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function EmployeeOrgChart({
  employees,
  total,
  truncated,
  isLoading,
  isError,
  errorMessage,
  hasActiveFilters,
  canCreate = false,
  onRetry,
  onResetFilters,
  onCreateEmployee,
}: EmployeeOrgChartProps) {
  const { t } = useTranslation('employees')
  const viewportRef = useRef<HTMLDivElement | null>(null)
  const panStateRef = useRef<{
    active: boolean
    startX: number
    startY: number
    scrollLeft: number
    scrollTop: number
  }>({ active: false, startX: 0, startY: 0, scrollLeft: 0, scrollTop: 0 })

  const [isPanning, setIsPanning] = useState(false)
  const [zoom, setZoom] = useState(1)

  const { roots, hadCycle } = useMemo(() => buildOrgChartTree(employees), [employees])

  const defaultExpandedIds = useMemo(() => {
    const maxDepth = employees.length <= AUTO_EXPAND_ALL_THRESHOLD ? undefined : 2
    return collectExpandableNodeIds(roots, maxDepth)
  }, [employees.length, roots])

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => defaultExpandedIds)

  useEffect(() => {
    setExpandedIds(defaultExpandedIds)
  }, [defaultExpandedIds])

  const allExpandableIds = useMemo(() => collectExpandableNodeIds(roots), [roots])

  const handleToggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const handleExpandAll = () => {
    setExpandedIds(new Set(allExpandableIds))
  }

  const handleCollapseAll = () => {
    setExpandedIds(new Set())
  }

  const handleZoomOut = () => {
    setZoom((prev) => Math.max(MIN_ZOOM, Number((prev - ZOOM_STEP).toFixed(1))))
  }

  const handleZoomIn = () => {
    setZoom((prev) => Math.min(MAX_ZOOM, Number((prev + ZOOM_STEP).toFixed(1))))
  }

  const handleZoomReset = () => {
    setZoom(1)
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType === 'touch') {
      return
    }
    const target = e.target as HTMLElement | null
    if (target?.closest('a, button')) {
      return
    }
    const el = viewportRef.current
    if (!el) {
      return
    }
    panStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    }
    setIsPanning(true)
    el.setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panStateRef.current
    const el = viewportRef.current
    if (!pan.active || !el) {
      return
    }
    el.scrollLeft = pan.scrollLeft - (e.clientX - pan.startX)
    el.scrollTop = pan.scrollTop - (e.clientY - pan.startY)
  }

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panStateRef.current.active) {
      return
    }
    panStateRef.current.active = false
    setIsPanning(false)
    const el = viewportRef.current
    if (el && el.hasPointerCapture(e.pointerId)) {
      el.releasePointerCapture(e.pointerId)
    }
  }

  if (isLoading) {
    return <OrgChartSkeleton />
  }

  if (isError) {
    return (
      <ErrorState
        title={t('list.error.title')}
        message={errorMessage || t('list.error.fallback')}
        onRetry={onRetry}
      />
    )
  }

  if (employees.length === 0) {
    return (
      <EmptyState
        icon={<Users className="h-6 w-6" aria-hidden="true" />}
        title={hasActiveFilters ? t('list.empty.noMatchTitle') : t('list.empty.noEmployeesTitle')}
        description={
          hasActiveFilters
            ? t('list.empty.noMatchDescription')
            : canCreate
              ? t('list.empty.hcDescription')
              : t('list.empty.readOnlyDescription')
        }
        actionLabel={
          hasActiveFilters
            ? t('list.filters.clear')
            : canCreate
              ? t('list.actions.add')
              : undefined
        }
        actionIcon={
          hasActiveFilters ? (
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          ) : canCreate ? (
            <Plus className="h-4 w-4" aria-hidden="true" />
          ) : undefined
        }
        actionVariant={hasActiveFilters ? 'outline' : 'default'}
        onAction={hasActiveFilters ? onResetFilters : canCreate ? onCreateEmployee : undefined}
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col justify-between gap-3 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{t('orgChart.summary', { count: employees.length })}</Badge>
          <Badge variant="outline">{t('orgChart.rootsCount', { count: roots.length })}</Badge>
          {hadCycle ? (
            <Badge variant="warning" className="gap-1">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              {t('orgChart.cycleWarning')}
            </Badge>
          ) : null}
          {truncated ? (
            <Badge variant="outline">
              {t('orgChart.truncatedWarning', { shown: employees.length, total })}
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {allExpandableIds.size > 0 ? (
            <div className="flex items-center gap-1.5">
              <Button type="button" variant="outline" size="sm" onClick={handleExpandAll}>
                <ChevronsUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                {t('orgChart.expandAll')}
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleCollapseAll}>
                <ChevronsDownUp className="h-3.5 w-3.5" aria-hidden="true" />
                {t('orgChart.collapseAll')}
              </Button>
            </div>
          ) : null}

          <div
            className="inline-flex items-center rounded-md border border-border bg-background"
            role="group"
            aria-label={t('orgChart.zoomControls')}
          >
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={handleZoomOut}
              disabled={zoom <= MIN_ZOOM}
              aria-label={t('orgChart.zoomOut')}
              className="rounded-none rounded-l-md"
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
            <button
              type="button"
              onClick={handleZoomReset}
              aria-label={t('orgChart.zoomReset')}
              className="min-w-12 cursor-pointer border-x border-border px-2 py-1 text-center font-mono text-xs text-muted-foreground hover:text-foreground"
            >
              {Math.round(zoom * 100)}%
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={handleZoomIn}
              disabled={zoom >= MAX_ZOOM}
              aria-label={t('orgChart.zoomIn')}
              className="rounded-none rounded-r-md"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className={cn(
          'relative min-h-[420px] max-h-[70vh] overflow-auto rounded-lg border border-border/70 bg-muted/20 p-6 select-none',
          isPanning ? 'cursor-grabbing' : 'cursor-grab',
        )}
      >
        <div
          className="inline-flex min-w-full justify-center"
          style={
            zoom === 1
              ? undefined
              : {
                  transform: `scale(${zoom})`,
                  // top-left prevents left-edge clipping when zoomed above 100%
                  transformOrigin: zoom > 1 ? 'top left' : 'top center',
                }
          }
        >
          <div className="flex items-start justify-center gap-8 pb-6">
            {roots.map((root) => (
              <OrgChartBranch
                key={root.employee.id}
                node={root}
                expandedIds={expandedIds}
                onToggleExpand={handleToggleExpand}
              />
            ))}
          </div>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">{t('orgChart.hint')}</p>
    </div>
  )
}
