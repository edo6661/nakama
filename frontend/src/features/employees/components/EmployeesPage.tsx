import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Network,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanFace,
  Search,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { EmployeeAvatar } from '@/features/employees/components/EmployeeAvatar'
import { EmployeeFormDialog } from '@/features/employees/components/EmployeeFormDialog'
import { EmployeeOrgChart } from '@/features/employees/components/EmployeeOrgChart'
import {
  getEmployeeStatusBadgeVariant,
  getEmployeeStatusLabel,
  getEmploymentTypeLabel,
} from '@/features/employees/components/employeeUtils'
import {
  useDeleteEmployeeMutation,
  useEmployeesQuery,
  useOrgChartEmployeesQuery,
} from '@/features/employees/hooks/useEmployees'
import {
  EMPLOYEE_STATUSES,
  type Employee,
  type EmployeeStatus,
} from '@/features/employees/types/employee.types'
import { EmptyState, ErrorState, RowsSkeleton } from '@/components/ui/state-views'
import { useBranchesQuery, useDepartmentsQuery } from '@/features/master-data/hooks/useMasterData'
import { getApiErrorMessage } from '@/lib/api'
import {
  parseEnumParam,
  parseIntParam,
  parseUuidParam,
  useSearchParamState,
  useSearchParamsPatch,
} from '@/lib/searchParams'
import { cn } from '@/lib/utils'

const PAGE_LIMIT = 20

const VIEW_MODES = ['table', 'org-chart'] as const
type EmployeesViewMode = (typeof VIEW_MODES)[number]

const parseEmployeeStatus = parseEnumParam<EmployeeStatus | ''>(EMPLOYEE_STATUSES)
const parseViewMode = parseEnumParam<EmployeesViewMode>(VIEW_MODES)

export function EmployeesPage() {
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const navigate = useNavigate()
  const isHC = user?.active_role === 'HC'

  const [debouncedSearch] = useSearchParamState(
    'search',
    (raw) => raw.trim() || null,
    '',
  )
  const [searchInput, setSearchInput] = useState(debouncedSearch)
  const [rawBranchId] = useSearchParamState('branch', parseUuidParam, '')
  const [rawDepartmentId] = useSearchParamState('department', parseUuidParam, '')
  const [statusFilter] = useSearchParamState('status', parseEmployeeStatus, '')
  const [offset] = useSearchParamState('offset', parseIntParam(0, 100000), 0)
  const [viewMode] = useSearchParamState('view', parseViewMode, 'table')
  const patchSearchParams = useSearchParamsPatch()
  const isOrgChart = viewMode === 'org-chart'

  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null)

  useEffect(() => {
    setSearchInput(debouncedSearch)
  }, [debouncedSearch])

  useEffect(() => {
    const trimmed = searchInput.trim()
    if (trimmed === debouncedSearch) {
      return
    }
    const timer = window.setTimeout(() => {
      patchSearchParams({ search: trimmed || null, offset: null })
    }, 300)
    return () => window.clearTimeout(timer)
  }, [debouncedSearch, patchSearchParams, searchInput])

  const branchesQuery = useBranchesQuery()
  const departmentsQuery = useDepartmentsQuery()
  // ids from the url that don't exist in this tenant are ignored once master data loads
  const branchId =
    branchesQuery.data && !branchesQuery.data.some((branch) => branch.id === rawBranchId)
      ? ''
      : rawBranchId
  const departmentId =
    departmentsQuery.data && !departmentsQuery.data.some((dept) => dept.id === rawDepartmentId)
      ? ''
      : rawDepartmentId
  const employeesQuery = useEmployeesQuery(
    {
      search: debouncedSearch || undefined,
      branch_id: branchId || undefined,
      department_id: departmentId || undefined,
      status: statusFilter || undefined,
      limit: PAGE_LIMIT,
      offset,
    },
    !isOrgChart,
  )
  const orgChartQuery = useOrgChartEmployeesQuery(
    {
      search: debouncedSearch || undefined,
      branch_id: branchId || undefined,
      department_id: departmentId || undefined,
      status: statusFilter || undefined,
    },
    isOrgChart,
  )
  const deleteMutation = useDeleteEmployeeMutation()

  const items = employeesQuery.data?.items ?? []
  const total = employeesQuery.data?.total ?? 0
  const activeTotal = isOrgChart ? (orgChartQuery.data?.total ?? 0) : total
  const isActiveFetching = isOrgChart ? orgChartQuery.isFetching : employeesQuery.isFetching
  const hasActiveFilters = Boolean(
    searchInput.trim() || debouncedSearch || branchId || departmentId || statusFilter,
  )

  const handleResetFilters = () => {
    setSearchInput('')
    patchSearchParams({
      search: null,
      branch: null,
      department: null,
      status: null,
      offset: null,
    })
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return
    }
    try {
      await deleteMutation.mutateAsync(deleteTarget.id)
      setDeleteTarget(null)
    } catch {
      // toast handled by mutation hook
    }
  }

  const pageStart = total === 0 ? 0 : offset + 1
  const pageEnd = Math.min(offset + items.length, total)
  const canPrev = offset > 0
  const canNext = offset + PAGE_LIMIT < total

  return (
    <div className="flex flex-col gap-6 pb-16">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('list.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('list.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              void (isOrgChart ? orgChartQuery.refetch() : employeesQuery.refetch())
            }}
            disabled={isActiveFetching}
          >
            <RefreshCw
              className={cn('h-4 w-4', isActiveFetching && 'animate-spin')}
              aria-hidden="true"
            />
            {tCommon('actions.refresh')}
          </Button>

          {isHC ? (
            <Button onClick={() => setCreateDialogOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('list.actions.add')}
            </Button>
          ) : null}
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 pt-6">
          <div className="grid gap-3 md:grid-cols-12">
            <div className="flex flex-col gap-1.5 md:col-span-5">
              <Label htmlFor="emp-search" className="text-xs font-medium text-muted-foreground">
                {t('list.filters.searchLabel')}
              </Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="emp-search"
                  name="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={t('list.filters.searchPlaceholder')}
                  className="pl-9 pr-10"
                />
                {searchInput ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('')
                      patchSearchParams({ search: null, offset: null })
                    }}
                    aria-label={t('list.filters.clearSearch')}
                    className="absolute top-1/2 right-1.5 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:text-foreground pointer-coarse:h-11 pointer-coarse:w-11"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-3">
              <Label
                htmlFor="emp-filter-branch"
                className="text-xs font-medium text-muted-foreground"
              >
                {t('list.filters.branchLabel')}
              </Label>
              <Select
                id="emp-filter-branch"
                name="branch"
                value={branchId}
                onChange={(e) => {
                  patchSearchParams({ branch: e.target.value || null, offset: null })
                }}
              >
                <option value="">{t('list.filters.allBranches')}</option>
                {(branchesQuery.data ?? []).map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label
                htmlFor="emp-filter-department"
                className="text-xs font-medium text-muted-foreground"
              >
                {t('list.filters.departmentLabel')}
              </Label>
              <Select
                id="emp-filter-department"
                name="department"
                value={departmentId}
                onChange={(e) => {
                  patchSearchParams({ department: e.target.value || null, offset: null })
                }}
              >
                <option value="">{t('list.filters.allDepartments')}</option>
                {(departmentsQuery.data ?? []).map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="flex flex-col gap-1.5 md:col-span-2">
              <Label
                htmlFor="emp-filter-status"
                className="text-xs font-medium text-muted-foreground"
              >
                {t('list.filters.statusLabel')}
              </Label>
              <Select
                id="emp-filter-status"
                name="status"
                value={statusFilter}
                onChange={(e) => {
                  patchSearchParams({ status: e.target.value || null, offset: null })
                }}
              >
                <option value="">{t('list.filters.allStatuses')}</option>
                {EMPLOYEE_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {getEmployeeStatusLabel(t, status)}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {hasActiveFilters ? (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{t('list.filters.matching', { count: activeTotal })}</span>
              {items.length > 0 ||
              (orgChartQuery.data?.items.length ?? 0) > 0 ||
              employeesQuery.isLoading ||
              orgChartQuery.isLoading ||
              employeesQuery.isError ||
              orgChartQuery.isError ? (
                <Button variant="ghost" size="sm" onClick={handleResetFilters}>
                  {t('list.filters.clear')}
                </Button>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div
        role="tablist"
        aria-label={t('list.viewTabs.ariaLabel')}
        className="inline-flex w-fit rounded-lg border border-border bg-muted/40 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={!isOrgChart}
          onClick={() => patchSearchParams({ view: null })}
          className={cn(
            'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            !isOrgChart
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Table2 className="h-4 w-4" aria-hidden="true" />
          {t('list.viewTabs.table')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isOrgChart}
          onClick={() => patchSearchParams({ view: 'org-chart', offset: null })}
          className={cn(
            'inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
            isOrgChart
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Network className="h-4 w-4" aria-hidden="true" />
          {t('list.viewTabs.orgChart')}
        </button>
      </div>

      <Card>
        <CardContent className="p-4 sm:p-6">
          {isOrgChart ? (
            <EmployeeOrgChart
              employees={orgChartQuery.data?.items ?? []}
              total={orgChartQuery.data?.total ?? 0}
              truncated={orgChartQuery.data?.truncated ?? false}
              isLoading={orgChartQuery.isLoading}
              isError={orgChartQuery.isError}
              errorMessage={
                orgChartQuery.isError
                  ? getApiErrorMessage(orgChartQuery.error, t('list.error.fallback'))
                  : undefined
              }
              hasActiveFilters={hasActiveFilters}
              canCreate={isHC}
              onRetry={() => {
                void orgChartQuery.refetch()
              }}
              onResetFilters={handleResetFilters}
              onCreateEmployee={() => setCreateDialogOpen(true)}
            />
          ) : employeesQuery.isLoading ? (
            <RowsSkeleton rows={6} columns={7} />
          ) : employeesQuery.isError ? (
            <ErrorState
              title={t('list.error.title')}
              message={getApiErrorMessage(employeesQuery.error, t('list.error.fallback'))}
              onRetry={() => {
                void employeesQuery.refetch()
              }}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" aria-hidden="true" />}
              title={
                hasActiveFilters ? t('list.empty.noMatchTitle') : t('list.empty.noEmployeesTitle')
              }
              description={
                hasActiveFilters
                  ? t('list.empty.noMatchDescription')
                  : isHC
                    ? t('list.empty.hcDescription')
                    : t('list.empty.readOnlyDescription')
              }
              actionLabel={
                hasActiveFilters
                  ? t('list.filters.clear')
                  : isHC
                    ? t('list.actions.add')
                    : undefined
              }
              actionIcon={
                hasActiveFilters ? (
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                ) : isHC ? (
                  <Plus className="h-4 w-4" aria-hidden="true" />
                ) : undefined
              }
              actionVariant={hasActiveFilters ? 'outline' : 'default'}
              onAction={
                hasActiveFilters
                  ? handleResetFilters
                  : isHC
                    ? () => setCreateDialogOpen(true)
                    : undefined
              }
            />
          ) : (
            <div className="flex flex-col gap-4">
              <Table stickyHeader aria-label={t('list.table.ariaLabel')}>
                <TableHeader sticky>
                  <TableRow>
                    <TableHead className="hidden lg:table-cell">{t('list.table.nik')}</TableHead>
                    <TableHead>{t('list.table.employee')}</TableHead>
                    <TableHead className="hidden md:table-cell">{t('list.table.branch')}</TableHead>
                    <TableHead className="hidden md:table-cell">
                      {t('list.table.departmentPosition')}
                    </TableHead>
                    <TableHead>{t('list.table.status')}</TableHead>
                    <TableHead className="hidden lg:table-cell">
                      {t('list.table.faceBiometric')}
                    </TableHead>
                    <TableHead className="text-right">{t('list.table.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((emp) => (
                    <TableRow key={emp.id}>
                      <TableCell className="hidden font-mono text-xs font-medium lg:table-cell">
                        {emp.nik}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <EmployeeAvatar name={emp.full_name} photoUrl={emp.face_photo_url} />
                          <div className="flex min-w-0 flex-col">
                            <Link
                              to={`/employees/${emp.id}`}
                              className="inline-flex min-h-11 items-center truncate font-medium text-foreground hover:text-primary hover:underline sm:min-h-0"
                            >
                              {emp.full_name}
                            </Link>
                            <span className="max-w-[200px] truncate text-xs text-muted-foreground">
                              {emp.email}
                            </span>
                            <span className="mt-0.5 text-xs text-muted-foreground md:hidden">
                              <span className="font-mono">{emp.nik}</span> &middot;{' '}
                              {emp.position_name}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden max-w-[160px] truncate text-sm md:table-cell">
                        {emp.branch_name}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <div className="flex flex-col">
                          <span className="text-sm font-medium">{emp.position_name}</span>
                          <span className="text-xs text-muted-foreground">
                            {emp.department_name} &middot;{' '}
                            {getEmploymentTypeLabel(t, emp.employment_status)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={getEmployeeStatusBadgeVariant(emp.status)}>
                          {getEmployeeStatusLabel(t, emp.status)}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        <Badge variant={emp.has_face_enrolled ? 'success' : 'secondary'}>
                          <ScanFace className="h-3 w-3" aria-hidden="true" />
                          {emp.has_face_enrolled
                            ? t('faceBadge.enrolled')
                            : t('faceBadge.notEnrolled')}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <IconButton
                            label={t('list.actions.view')}
                            aria-label={t('list.actions.viewFor', { name: emp.full_name })}
                            onClick={() => navigate(`/employees/${emp.id}`)}
                            icon={<Eye aria-hidden="true" />}
                          />

                          {isHC ? (
                            <IconButton
                              label={t('list.actions.delete')}
                              aria-label={t('list.actions.deleteFor', { name: emp.full_name })}
                              destructive
                              onClick={() => setDeleteTarget(emp)}
                              icon={<Trash2 aria-hidden="true" />}
                            />
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="flex flex-col items-center justify-between gap-3 px-2 sm:flex-row">
                <p className="text-xs text-muted-foreground">
                  <Trans
                    t={t}
                    i18nKey="list.pagination.range"
                    count={total}
                    values={{ start: pageStart, end: pageEnd }}
                    components={{ b: <span className="font-medium text-foreground" /> }}
                  />
                </p>

                {total > PAGE_LIMIT || offset > 0 ? (
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canPrev || employeesQuery.isFetching}
                      onClick={() => {
                        const nextOffset = Math.max(0, offset - PAGE_LIMIT)
                        patchSearchParams({ offset: nextOffset === 0 ? null : nextOffset })
                      }}
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                      {tCommon('actions.previous')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!canNext || employeesQuery.isFetching}
                      onClick={() => {
                        patchSearchParams({ offset: offset + PAGE_LIMIT })
                      }}
                    >
                      {tCommon('actions.next')}
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {isHC ? (
        <EmployeeFormDialog
          open={createDialogOpen}
          onOpenChange={setCreateDialogOpen}
          onCreated={(created) => navigate(`/employees/${created.id}?tab=biometrics`)}
        />
      ) : null}

      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteMutation.isPending) {
            setDeleteTarget(null)
          }
        }}
      >
        <DialogContent closeOnOutsideClick={!deleteMutation.isPending} className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive-text">
              <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
              {t('list.delete.title')}
            </DialogTitle>
            <DialogDescription>
              <Trans
                t={t}
                i18nKey="list.delete.description"
                values={{ name: deleteTarget?.full_name ?? '', nik: deleteTarget?.nik ?? '' }}
                components={{
                  name: <span className="font-semibold text-foreground" />,
                  nik: <span className="font-mono text-xs" />,
                }}
              />
            </DialogDescription>
          </DialogHeader>

          <div
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive-text"
          >
            {t('list.delete.warning')}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteMutation.isPending}
              onClick={() => setDeleteTarget(null)}
            >
              {t('list.delete.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => {
                void handleConfirmDelete()
              }}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('list.delete.deleting')}
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t('list.delete.confirm')}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
