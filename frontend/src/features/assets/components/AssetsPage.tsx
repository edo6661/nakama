import {
  CheckCircle2,
  Loader2,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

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
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/state-views'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { AssetFormDialog } from '@/features/assets/components/AssetFormDialog'
import {
  ASSET_CATEGORIES,
  ASSET_STATUSES,
  getAssetCategoryIcon,
  getAssetStatusVariant,
} from '@/features/assets/components/AssetUtils'
import { AssignAssetDialog } from '@/features/assets/components/AssignAssetDialog'
import { ReturnAssetDialog } from '@/features/assets/components/ReturnAssetDialog'
import { useAssets, useDeleteAsset } from '@/features/assets/hooks/useAssets'
import type {
  AssetCategory,
  AssetStatus,
  CompanyAsset,
} from '@/features/assets/types/assets.types'
import { getApiErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { notify } from '@/lib/notify'

export function AssetsPage() {
  const { t } = useTranslation('assets')

  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<AssetCategory | 'ALL'>('ALL')
  const [statusFilter, setStatusFilter] = useState<AssetStatus | 'ALL'>('ALL')

  const [formOpen, setFormOpen] = useState(false)
  const [editingAsset, setEditingAsset] = useState<CompanyAsset | null>(null)
  const [assigningAsset, setAssigningAsset] = useState<CompanyAsset | null>(null)
  const [returningAsset, setReturningAsset] = useState<CompanyAsset | null>(null)
  const [deletingAsset, setDeletingAsset] = useState<CompanyAsset | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const filter = useMemo(
    () => ({
      search: search.trim() || undefined,
      category: categoryFilter,
      status: statusFilter,
    }),
    [search, categoryFilter, statusFilter],
  )

  const hasActiveFilter = Boolean(
    search.trim() || categoryFilter !== 'ALL' || statusFilter !== 'ALL',
  )

  const assetsQuery = useAssets(filter)
  const allAssetsQuery = useAssets(undefined, hasActiveFilter)
  const deleteMutation = useDeleteAsset()

  const assets = useMemo(() => assetsQuery.data ?? [], [assetsQuery.data])
  const allAssets = useMemo(
    () => (hasActiveFilter ? (allAssetsQuery.data ?? assets) : assets),
    [hasActiveFilter, allAssetsQuery.data, assets],
  )

  const counts = useMemo(() => {
    let available = 0
    let assigned = 0
    let maintenanceOrRetired = 0
    for (const item of allAssets) {
      if (item.status === 'AVAILABLE') available += 1
      else if (item.status === 'ASSIGNED') assigned += 1
      else maintenanceOrRetired += 1
    }
    return {
      total: allAssets.length,
      available,
      assigned,
      maintenanceOrRetired,
    }
  }, [allAssets])

  const handleOpenCreate = () => {
    setEditingAsset(null)
    setFormOpen(true)
  }

  const handleOpenEdit = (asset: CompanyAsset) => {
    setEditingAsset(asset)
    setFormOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!deletingAsset) return
    setDeleteError(null)
    try {
      await deleteMutation.mutateAsync(deletingAsset.id)
      notify.success(t('toast.deletedTitle'), { description: t('toast.deletedDescription') })
      setDeletingAsset(null)
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, t('toast.deleteFailedTitle')))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Badge variant="outline" className="mb-2">
            {t('page.badge')}
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{t('page.title')}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t('page.subtitle')}</p>
        </div>
        <Button onClick={handleOpenCreate} className="self-start sm:self-auto">
          <Plus className="mr-2 h-4 w-4" />
          {t('page.addAsset')}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">{t('summary.total')}</p>
              <p className="mt-1 text-2xl font-bold text-foreground">{counts.total}</p>
            </div>
            <Package className="h-5 w-5 text-muted-foreground" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">{t('summary.available')}</p>
              <p className="mt-1 text-2xl font-bold text-foreground">{counts.available}</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-success" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">{t('summary.assigned')}</p>
              <p className="mt-1 text-2xl font-bold text-foreground">{counts.assigned}</p>
            </div>
            <UserPlus className="h-5 w-5 text-primary" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-center justify-between p-4">
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                {t('summary.maintenanceOrRetired')}
              </p>
              <p className="mt-1 text-2xl font-bold text-foreground">
                {counts.maintenanceOrRetired}
              </p>
            </div>
            <RotateCcw className="h-5 w-5 text-warning" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="space-y-4 p-4 sm:p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('filters.searchPlaceholder')}
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label={t('filters.categoryLabel')}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as AssetCategory | 'ALL')}
                className="w-full sm:w-40"
              >
                <option value="ALL">{t('filters.allCategories')}</option>
                {ASSET_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {t(`categories.${category}`)}
                  </option>
                ))}
              </Select>

              <Select
                aria-label={t('filters.statusLabel')}
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as AssetStatus | 'ALL')}
                className="w-full sm:w-40"
              >
                <option value="ALL">{t('filters.allStatuses')}</option>
                {ASSET_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {t(`statuses.${status}`)}
                  </option>
                ))}
              </Select>

              {hasActiveFilter ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('')
                    setCategoryFilter('ALL')
                    setStatusFilter('ALL')
                  }}
                >
                  {t('filters.clear')}
                </Button>
              ) : null}
            </div>
          </div>

          {assetsQuery.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, idx) => (
                <Skeleton key={idx} className="h-14 w-full rounded-lg" />
              ))}
            </div>
          ) : assetsQuery.isError ? (
            <ErrorState
              title={t('errors.loadTitle')}
              message={getApiErrorMessage(assetsQuery.error, t('errors.loadFallback'))}
              onRetry={() => {
                void assetsQuery.refetch()
              }}
            />
          ) : assets.length === 0 ? (
            <EmptyState
              icon={<Package className="h-5 w-5" />}
              title={t('empty.title')}
              description={hasActiveFilter ? t('empty.filteredDescription') : t('empty.description')}
              actionLabel={!hasActiveFilter ? t('page.addAsset') : undefined}
              actionIcon={!hasActiveFilter ? <Plus className="mr-2 h-4 w-4" /> : undefined}
              onAction={!hasActiveFilter ? handleOpenCreate : undefined}
            />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('table.asset')}</TableHead>
                    <TableHead>{t('table.category')}</TableHead>
                    <TableHead>{t('table.serialNumber')}</TableHead>
                    <TableHead>{t('table.status')}</TableHead>
                    <TableHead>{t('table.holder')}</TableHead>
                    <TableHead>{t('table.assignedAt')}</TableHead>
                    <TableHead className="text-right">{t('table.actions')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {assets.map((asset) => {
                    const CategoryIcon = getAssetCategoryIcon(asset.category)
                    return (
                      <TableRow key={asset.id}>
                        <TableCell>
                          <div className="flex items-start gap-2.5">
                            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                              <CategoryIcon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="font-mono text-xs font-medium text-muted-foreground">
                                {asset.asset_code}
                              </div>
                              <div className="font-medium text-foreground">{asset.name}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>{t(`categories.${asset.category}`)}</TableCell>
                        <TableCell className="font-mono text-xs text-muted-foreground">
                          {asset.serial_number ?? t('table.noSerial')}
                        </TableCell>
                        <TableCell>
                          <Badge variant={getAssetStatusVariant(asset.status)}>
                            {t(`statuses.${asset.status}`)}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {asset.assigned_to_employee_name ? (
                            <div>
                              <div className="text-sm font-medium text-foreground">
                                {asset.assigned_to_employee_name}
                              </div>
                              {asset.assigned_to_employee_code ? (
                                <div className="font-mono text-xs text-muted-foreground">
                                  {asset.assigned_to_employee_code}
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-sm text-muted-foreground">
                              {t('table.unassigned')}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {asset.assigned_at ? formatDate(asset.assigned_at) : t('table.noSerial')}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {asset.status === 'AVAILABLE' ? (
                              <IconButton
                                label={t('actions.assign')}
                                icon={<UserPlus className="h-4 w-4" />}
                                onClick={() => setAssigningAsset(asset)}
                              />
                            ) : null}
                            {asset.status === 'ASSIGNED' ? (
                              <IconButton
                                label={t('actions.return')}
                                icon={<RotateCcw className="h-4 w-4" />}
                                onClick={() => setReturningAsset(asset)}
                              />
                            ) : null}
                            <IconButton
                              label={t('actions.edit')}
                              icon={<Pencil className="h-4 w-4" />}
                              onClick={() => handleOpenEdit(asset)}
                            />
                            <IconButton
                              label={t('actions.delete')}
                              icon={<Trash2 className="h-4 w-4" />}
                              destructive
                              onClick={() => {
                                setDeleteError(null)
                                setDeletingAsset(asset)
                              }}
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AssetFormDialog open={formOpen} onOpenChange={setFormOpen} asset={editingAsset} />

      <AssignAssetDialog
        open={Boolean(assigningAsset)}
        onOpenChange={(open) => {
          if (!open) setAssigningAsset(null)
        }}
        asset={assigningAsset}
      />

      <ReturnAssetDialog
        open={Boolean(returningAsset)}
        onOpenChange={(open) => {
          if (!open) setReturningAsset(null)
        }}
        asset={returningAsset}
      />

      <Dialog
        open={Boolean(deletingAsset)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingAsset(null)
            setDeleteError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('deleteDialog.title')}</DialogTitle>
            <DialogDescription>
              {deletingAsset
                ? t('deleteDialog.description', {
                    code: deletingAsset.asset_code,
                    name: deletingAsset.name,
                  })
                : ''}
            </DialogDescription>
          </DialogHeader>

          {deleteError ? <InlineAlert variant="destructive">{deleteError}</InlineAlert> : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeletingAsset(null)}
              disabled={deleteMutation.isPending}
            >
              {t('deleteDialog.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                void handleConfirmDelete()
              }}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t('deleteDialog.deleting')}
                </>
              ) : (
                t('deleteDialog.confirm')
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
