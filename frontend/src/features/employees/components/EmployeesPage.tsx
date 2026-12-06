import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  ScanFace,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import {
  getEmployeeStatusBadgeVariant,
  getEmployeeStatusLabel,
  getEmploymentTypeLabel,
} from '@/features/employees/components/employeeUtils'
import {
  useDeleteEmployeeMutation,
  useEmployeesQuery,
} from '@/features/employees/hooks/useEmployees'
import {
  EMPLOYEE_STATUSES,
  type Employee,
  type EmployeeStatus,
} from '@/features/employees/types/employee.types'
import {
  MasterEmptyState,
  MasterErrorState,
  MasterRowsSkeleton,
} from '@/features/master-data/components/MasterStateViews'
import { useBranchesQuery, useDepartmentsQuery } from '@/features/master-data/hooks/useMasterData'
import { getApiErrorMessage } from '@/lib/api'
import {
  parseEnumParam,
  parseUuidParam,
  useSearchParamState,
  useSearchParamsPatch,
} from '@/lib/searchParams'
import { cn } from '@/lib/utils'

const PAGE_LIMIT = 20

const parseEmployeeStatus = parseEnumParam<EmployeeStatus | ''>(EMPLOYEE_STATUSES)

export function EmployeesPage() {
  const { t } = useTranslation('employees')
  const { t: tCommon } = useTranslation('common')
  const { user } = useAuth()
  const navigate = useNavigate()
  const isHC = user?.active_role === 'HC'

  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [rawBranchId, setBranchId] = useSearchParamState('branch', parseUuidParam, '')
  const [rawDepartmentId, setDepartmentId] = useSearchParamState(
    'department',
    parseUuidParam,
    '',
  )
  const [statusFilter, setStatusFilter] = useSearchParamState('status', parseEmployeeStatus, '')
  const patchSearchParams = useSearchParamsPatch()
  const [offset, setOffset] = useState(0)

  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<Employee | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
      setOffset(0)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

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
  const employeesQuery = useEmployeesQuery({
    search: debouncedSearch || undefined,
    branch_id: branchId || undefined,
    department_id: departmentId || undefined,
    status: statusFilter || undefined,
    limit: PAGE_LIMIT,
    offset,
  })
  const deleteMutation = useDeleteEmployeeMutation()

  const items = employeesQuery.data?.items ?? []
  const total = employeesQuery.data?.total ?? 0
  const hasActiveFilters = Boolean(debouncedSearch || branchId || departmentId || statusFilter)

  const handleResetFilters = () => {
    setSearchInput('')
    setDebouncedSearch('')
    patchSearchParams({ branch: null, department: null, status: null })
    setOffset(0)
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
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <Badge variant="secondary">
              <Users className="h-3 w-3" aria-hidden="true" />
              {isHC ? t('list.badge.hc') : t('list.badge.readOnly')}
            </Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('list.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('list.subtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              void employeesQuery.refetch()
            }}
            disabled={employeesQuery.isFetching}
          >
            <RefreshCw
              className={cn('h-4 w-4', employeesQuery.isFetching && 'animate-spin')}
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
        <CardHeader className="pb-4">
          <CardTitle className="text-base">{t('list.filters.title')}</CardTitle>
          <CardDescription>{t('list.filters.description')}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('list.filters.searchPlaceholder')}
                aria-label={t('list.filters.searchLabel')}
                className="pl-9 pr-8"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label={t('list.filters.clearSearch')}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="md:col-span-3">
              <Select
                aria-label={t('list.filters.branchLabel')}
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value)
                  setOffset(0)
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

            <div className="md:col-span-2">
              <Select
                aria-label={t('list.filters.departmentLabel')}
                value={departmentId}
                onChange={(e) => {
                  setDepartmentId(e.target.value)
                  setOffset(0)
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

            <div className="md:col-span-2">
              <Select
                aria-label={t('list.filters.statusLabel')}
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as EmployeeStatus | '')
                  setOffset(0)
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
              <span>{t('list.filters.matching', { count: total })}</span>
              <Button variant="ghost" size="sm" onClick={handleResetFilters}>
                {t('list.filters.clear')}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0 sm:p-6">
          {employeesQuery.isLoading ? (
            <MasterRowsSkeleton rows={6} columns={6} />
          ) : employeesQuery.isError ? (
            <MasterErrorState
              title={t('list.error.title')}
              message={getApiErrorMessage(employeesQuery.error, t('list.error.fallback'))}
              onRetry={() => {
                void employeesQuery.refetch()
              }}
            />
          ) : items.length === 0 ? (
            <MasterEmptyState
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
              <Table aria-label={t('list.table.ariaLabel')}>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('list.table.nik')}</TableHead>
                    <TableHead>{t('list.table.employee')}</TableHead>
                    <TableHead>{t('list.table.branch')}</TableHead>
                    <TableHead>{t('list.table.departmentPosition')}</TableHead>
                    <TableHead>{t('list.table.status')}</TableHead>
                    <TableHead>{t('list.table.faceBiometric')}</TableHead>
                    <TableHead className="text-right">{t('list.table.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((emp) => (
                    <TableRow key={emp.id}>
                      <TableCell className="font-mono text-xs font-medium">{emp.nik}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <EmployeeAvatar name={emp.full_name} photoUrl={emp.face_photo_url} />
                          <div className="flex min-w-0 flex-col">
                            <Link
                              to={`/employees/${emp.id}`}
                              className="font-medium text-foreground hover:text-primary hover:underline"
                            >
                              {emp.full_name}
                            </Link>
                            <span className="text-xs text-muted-foreground">{emp.email}</span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">{emp.branch_name}</TableCell>
                      <TableCell>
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
                      <TableCell>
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

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!canPrev || employeesQuery.isFetching}
                    onClick={() => setOffset((prev) => Math.max(0, prev - PAGE_LIMIT))}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    {tCommon('actions.previous')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!canNext || employeesQuery.isFetching}
                    onClick={() => setOffset((prev) => prev + PAGE_LIMIT)}
                  >
                    {tCommon('actions.next')}
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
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
            <DialogTitle className="flex items-center gap-2 text-destructive">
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
            className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs leading-relaxed text-destructive"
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
