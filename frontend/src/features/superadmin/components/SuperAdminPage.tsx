import {
  AlertCircle,
  Building2,
  CalendarDays,
  Pencil,
  Plus,
  RefreshCw,
  ScanFace,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { IconButton } from '@/components/ui/icon-button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { CreateCompanyDialog } from '@/features/superadmin/components/CreateCompanyDialog'
import {
  getManpowerPolicyLabel,
  type SuperadminTranslator,
} from '@/features/superadmin/components/companyFormSchema'
import { DeleteCompanyDialog } from '@/features/superadmin/components/DeleteCompanyDialog'
import { EditCompanyDialog } from '@/features/superadmin/components/EditCompanyDialog'
import { useCompaniesQuery } from '@/features/superadmin/hooks/useCompanies'
import type { Company, ManpowerApprovalPolicy } from '@/features/superadmin/types/superadmin.types'
import { getApiErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'

function formatShortDate(isoDate: string): string {
  return formatDate(isoDate, { fallback: '-', day: 'numeric', englishLocale: 'en-US' })
}

function formatManpowerPolicy(
  t: SuperadminTranslator,
  policy: ManpowerApprovalPolicy,
): {
  label: string
  variant: 'secondary' | 'outline'
} {
  if (policy === 'HC_DEPARTMENT') {
    return { label: getManpowerPolicyLabel(t, policy), variant: 'secondary' }
  }
  return { label: getManpowerPolicyLabel(t, 'DIRECT_MANAGER'), variant: 'outline' }
}

function CompaniesTableSkeleton() {
  const { t } = useTranslation('superadmin')

  return (
    <>
      <div className="divide-y divide-border md:hidden" aria-label={t('table.loadingAriaLabel')}>
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-28" />
              </div>
              <div className="flex gap-1">
                <Skeleton className="h-8 w-8" />
                <Skeleton className="h-8 w-8" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-24" />
            </div>
            <Skeleton className="h-5 w-28" />
          </div>
        ))}
      </div>

      <div className="hidden md:block">
        <Table aria-label={t('table.loadingAriaLabel')}>
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.company')}</TableHead>
              <TableHead>{t('table.accounts')}</TableHead>
              <TableHead>{t('table.schedule')}</TableHead>
              <TableHead>{t('table.faceThreshold')}</TableHead>
              <TableHead>{t('table.manpowerPolicy')}</TableHead>
              <TableHead className="text-right">{t('table.actions')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: 4 }).map((_, index) => (
              <TableRow key={index}>
                <TableCell>
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-16" />
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                </TableCell>
                <TableCell>
                  <Skeleton className="h-4 w-16" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-28" />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Skeleton className="h-8 w-8" />
                    <Skeleton className="h-8 w-8" />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

export function SuperAdminPage() {
  const { t } = useTranslation('superadmin')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [editingCompany, setEditingCompany] = useState<Company | null>(null)
  const [deletingCompany, setDeletingCompany] = useState<Company | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const companiesQuery = useCompaniesQuery(debouncedSearch)

  const companies = useMemo(
    () => companiesQuery.data?.items ?? [],
    [companiesQuery.data?.items],
  )
  const totalTenants = companiesQuery.data?.total ?? companies.length

  const totalAccounts = useMemo(
    () => companies.reduce((sum, company) => sum + company.user_count, 0),
    [companies],
  )

  const queryErrorMessage = getApiErrorMessage(companiesQuery.error, t('error.fallback'))

  const hasActiveSearch = debouncedSearch.length > 0
  const isTruncated = companies.length < totalTenants

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <Badge variant="secondary">{t('page.scope')}</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('page.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('page.description')}</p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => {
              void companiesQuery.refetch()
            }}
            disabled={companiesQuery.isFetching}
          >
            <RefreshCw
              className={cn('h-4 w-4', companiesQuery.isFetching && 'animate-spin')}
              aria-hidden="true"
            />
            {t('page.refresh')}
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t('page.newTenant')}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle as="h2" className="text-sm font-medium text-muted-foreground">
              {t('stats.totalTenants')}
            </CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {companiesQuery.isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold tabular-nums text-foreground">{totalTenants}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {hasActiveSearch
                ? t('stats.matchingSearch', { query: debouncedSearch })
                : t('stats.activeTenants')}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle as="h2" className="text-sm font-medium text-muted-foreground">
              {t('stats.totalAccounts')}
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {companiesQuery.isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold tabular-nums text-foreground">{totalAccounts}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {isTruncated
                ? t('stats.combinedAccountsPartial', {
                    shown: companies.length,
                    total: totalTenants,
                  })
                : hasActiveSearch
                  ? t('stats.combinedAccountsSearch', { count: companies.length })
                  : t('stats.combinedAccounts')}
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle as="h2" className="text-lg">{t('directory.title')}</CardTitle>
            <CardDescription>{t('directory.description')}</CardDescription>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label={t('directory.searchLabel')}
              placeholder={t('directory.searchPlaceholder')}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pr-11 pl-9 sm:pr-9"
            />
            {searchInput ? (
              <button
                type="button"
                aria-label={t('directory.clearSearchLabel')}
                onClick={() => {
                  setSearchInput('')
                  setDebouncedSearch('')
                }}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-9"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </CardHeader>

        <CardContent>
          {companiesQuery.isLoading ? (
            <CompaniesTableSkeleton />
          ) : companiesQuery.isError ? (
            <div
              role="alert"
              className="flex flex-col items-center justify-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-6 py-10 text-center"
            >
              <AlertCircle className="h-8 w-8 text-destructive-text" aria-hidden="true" />
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-destructive-text">{t('error.title')}</p>
                <p className="text-xs text-muted-foreground">{queryErrorMessage}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void companiesQuery.refetch()
                }}
              >
                {t('error.retry')}
              </Button>
            </div>
          ) : companies.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Building2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {hasActiveSearch ? t('empty.noMatchTitle') : t('empty.title')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {hasActiveSearch
                    ? t('empty.noMatchDescription', { query: debouncedSearch })
                    : t('empty.description')}
                </p>
              </div>
              {hasActiveSearch ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearchInput('')
                    setDebouncedSearch('')
                  }}
                >
                  {t('empty.clearSearch')}
                </Button>
              ) : (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  {t('empty.newTenant')}
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="divide-y divide-border md:hidden">
                {companies.map((company) => {
                  const settings = company.settings
                  const policyBadge = formatManpowerPolicy(
                    t,
                    settings?.manpower_approval_policy ?? 'DIRECT_MANAGER',
                  )
                  const workDays = settings?.work_days_per_week ?? 5
                  const cutoffDay = settings?.payroll_cutoff_day ?? 25
                  const faceThreshold = settings?.face_similarity_threshold ?? 0.8

                  return (
                    <div
                      key={company.id}
                      className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">{company.name}</span>
                            <Badge variant="outline" className="font-mono text-xs">
                              {company.code}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {t('table.created', { date: formatShortDate(company.created_at) })}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <IconButton
                            label={t('table.editTenant')}
                            aria-label={t('table.editTenantNamed', { name: company.name })}
                            icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => setEditingCompany(company)}
                          />
                          <IconButton
                            label={t('table.deleteTenant')}
                            aria-label={t('table.deleteTenantNamed', { name: company.name })}
                            destructive
                            icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                            onClick={() => setDeletingCompany(company)}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs">
                        <div className="flex items-center gap-1.5 text-foreground">
                          <Users className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          <span className="font-medium tabular-nums">
                            {company.user_count} {t('table.accounts')}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-foreground">
                          <ScanFace className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          <span>
                            {t('table.faceThreshold')}:{' '}
                            <span className="font-mono font-medium">
                              {faceThreshold.toFixed(2)}
                            </span>
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-muted-foreground">
                          <CalendarDays className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>{t('table.workDays', { days: workDays })}</span>
                        </div>
                        <div className="text-muted-foreground">
                          {t('table.cutoff', { day: cutoffDay })}
                        </div>
                      </div>

                      <div>
                        <Badge variant={policyBadge.variant}>
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          {policyBadge.label}
                        </Badge>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="hidden md:block">
                <Table aria-label={t('table.ariaLabel')}>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('table.company')}</TableHead>
                      <TableHead>{t('table.accounts')}</TableHead>
                      <TableHead>{t('table.schedule')}</TableHead>
                      <TableHead>{t('table.faceThreshold')}</TableHead>
                      <TableHead>{t('table.manpowerPolicy')}</TableHead>
                      <TableHead className="text-right">{t('table.actions')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {companies.map((company) => {
                      const settings = company.settings
                      const policyBadge = formatManpowerPolicy(
                        t,
                        settings?.manpower_approval_policy ?? 'DIRECT_MANAGER',
                      )
                      const workDays = settings?.work_days_per_week ?? 5
                      const cutoffDay = settings?.payroll_cutoff_day ?? 25
                      const faceThreshold = settings?.face_similarity_threshold ?? 0.8

                      return (
                        <TableRow key={company.id}>
                          <TableCell>
                            <div className="flex flex-col gap-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-foreground">{company.name}</span>
                                <Badge variant="outline" className="font-mono text-xs">
                                  {company.code}
                                </Badge>
                              </div>
                              <span className="text-xs text-muted-foreground">
                                {t('table.created', { date: formatShortDate(company.created_at) })}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell>
                            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/60 px-2.5 py-1 text-xs font-medium text-secondary-foreground">
                              <Users className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                              <span className="tabular-nums">{company.user_count}</span>
                            </div>
                          </TableCell>

                          <TableCell>
                            <div className="flex flex-col gap-1 text-xs">
                              <span className="flex items-center gap-1.5 font-medium text-foreground">
                                <CalendarDays
                                  className="h-3.5 w-3.5 text-muted-foreground"
                                  aria-hidden="true"
                                />
                                {t('table.workDays', { days: workDays })}
                              </span>
                              <span className="text-muted-foreground">
                                {t('table.cutoff', { day: cutoffDay })}
                              </span>
                            </div>
                          </TableCell>

                          <TableCell>
                            <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
                              <ScanFace
                                className="h-3.5 w-3.5 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="font-mono font-medium">
                                {faceThreshold.toFixed(2)}
                              </span>
                            </span>
                          </TableCell>

                          <TableCell>
                            <Badge variant={policyBadge.variant}>
                              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              {policyBadge.label}
                            </Badge>
                          </TableCell>

                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                              <IconButton
                                label={t('table.editTenant')}
                                aria-label={t('table.editTenantNamed', { name: company.name })}
                                icon={<Pencil className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setEditingCompany(company)}
                              />
                              <IconButton
                                label={t('table.deleteTenant')}
                                aria-label={t('table.deleteTenantNamed', { name: company.name })}
                                destructive
                                icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                                onClick={() => setDeletingCompany(company)}
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                <span>
                  {isTruncated
                    ? t('directory.showingPartial', {
                        shown: companies.length,
                        total: totalTenants,
                      })
                    : t('directory.showingAll', {
                        shown: companies.length,
                        total: totalTenants,
                      })}
                </span>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <CreateCompanyDialog open={createOpen} onOpenChange={setCreateOpen} />

      <EditCompanyDialog
        company={editingCompany}
        open={Boolean(editingCompany)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setEditingCompany(null)
          }
        }}
      />

      <DeleteCompanyDialog
        company={deletingCompany}
        open={Boolean(deletingCompany)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeletingCompany(null)
          }
        }}
      />
    </div>
  )
}
