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

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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
import { DeleteCompanyDialog } from '@/features/superadmin/components/DeleteCompanyDialog'
import { EditCompanyDialog } from '@/features/superadmin/components/EditCompanyDialog'
import { useCompaniesQuery } from '@/features/superadmin/hooks/useCompanies'
import type { Company, ManpowerApprovalPolicy } from '@/features/superadmin/types/superadmin.types'
import { getApiErrorMessage } from '@/lib/api'
import { cn } from '@/lib/utils'

function formatShortDate(isoDate: string): string {
  const parsed = new Date(isoDate)
  if (Number.isNaN(parsed.getTime())) {
    return '-'
  }
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed)
}

function formatManpowerPolicy(policy: ManpowerApprovalPolicy): {
  label: string
  variant: 'secondary' | 'outline'
} {
  if (policy === 'HC_DEPARTMENT') {
    return { label: 'HC Department', variant: 'secondary' }
  }
  return { label: 'Direct Manager', variant: 'outline' }
}

function CompaniesTableSkeleton() {
  return (
    <Table aria-label="Loading tenant companies">
      <TableHeader>
        <TableRow>
          <TableHead>Company</TableHead>
          <TableHead>Accounts</TableHead>
          <TableHead>Schedule &amp; Cutoff</TableHead>
          <TableHead>Biometric &amp; Manpower</TableHead>
          <TableHead className="text-right">Actions</TableHead>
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
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-5 w-28" />
              </div>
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
  )
}

export function SuperAdminPage() {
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

  const queryErrorMessage = getApiErrorMessage(
    companiesQuery.error,
    'Unable to load tenant companies.',
  )

  const hasActiveSearch = debouncedSearch.length > 0

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <Badge variant="secondary">Super Admin Scope</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Tenant Companies
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Provision tenant organizations, configure biometric and payroll policies, and manage
            company lifecycles.
          </p>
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
            Refresh
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Tenant
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Tenants
            </CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {companiesQuery.isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold text-foreground">{totalTenants}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              {hasActiveSearch
                ? `Matching search query "${debouncedSearch}"`
                : 'Active registered tenant companies'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Registered Accounts
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </CardHeader>
          <CardContent>
            {companiesQuery.isLoading ? (
              <Skeleton className="h-8 w-20" />
            ) : (
              <div className="text-2xl font-bold text-foreground">{totalAccounts}</div>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Combined user memberships across listed tenants
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">Registered Organizations</CardTitle>
            <CardDescription>
              Review tenant policy parameters or update company settings per organization.
            </CardDescription>
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Search tenant companies"
              placeholder="Search by name or code..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pr-9 pl-9"
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput('')
                  setDebouncedSearch('')
                }}
                className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-destructive">
                  Failed to Load Tenant Companies
                </p>
                <p className="text-xs text-muted-foreground">{queryErrorMessage}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void companiesQuery.refetch()
                }}
              >
                Try Again
              </Button>
            </div>
          ) : companies.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Building2 className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="max-w-md space-y-1">
                <p className="text-sm font-semibold text-foreground">
                  {hasActiveSearch ? 'No Matching Tenants Found' : 'No Tenant Companies Yet'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {hasActiveSearch
                    ? `No registered organizations match "${debouncedSearch}". Try a different company name or code.`
                    : 'Create your first tenant company to initialize its workspace settings and Company Admin account.'}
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
                  Clear Search
                </Button>
              ) : (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New Tenant
                </Button>
              )}
            </div>
          ) : (
            <Table aria-label="Tenant companies directory">
              <TableHeader>
                <TableRow>
                  <TableHead>Company</TableHead>
                  <TableHead>Accounts</TableHead>
                  <TableHead>Schedule &amp; Cutoff</TableHead>
                  <TableHead>Biometric &amp; Manpower</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companies.map((company) => {
                  const settings = company.settings
                  const policyBadge = formatManpowerPolicy(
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
                            <Badge variant="outline" className="font-mono text-[11px]">
                              {company.code}
                            </Badge>
                          </div>
                          <span className="text-xs text-muted-foreground">
                            Created {formatShortDate(company.created_at)}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary/60 px-2.5 py-1 text-xs font-medium text-secondary-foreground">
                          <Users className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                          <span>{company.user_count}</span>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-col gap-1 text-xs">
                          <span className="flex items-center gap-1.5 font-medium text-foreground">
                            <CalendarDays
                              className="h-3.5 w-3.5 text-muted-foreground"
                              aria-hidden="true"
                            />
                            {workDays} Work Days / Week
                          </span>
                          <span className="text-muted-foreground">
                            Payroll cutoff: Day {cutoffDay}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-col items-start gap-1.5">
                          <span className="flex items-center gap-1.5 text-xs text-foreground">
                            <ScanFace
                              className="h-3.5 w-3.5 text-primary"
                              aria-hidden="true"
                            />
                            Threshold{' '}
                            <span className="font-mono font-medium">
                              {faceThreshold.toFixed(2)}
                            </span>
                          </span>
                          <Badge variant={policyBadge.variant}>
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            {policyBadge.label}
                          </Badge>
                        </div>
                      </TableCell>

                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Edit ${company.name}`}
                            onClick={() => setEditingCompany(company)}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="hidden md:inline">Edit</span>
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Delete ${company.name}`}
                            onClick={() => setDeletingCompany(company)}
                            className="border-destructive/40 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="hidden md:inline">Delete</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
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
