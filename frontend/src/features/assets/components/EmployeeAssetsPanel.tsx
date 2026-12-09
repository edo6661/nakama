import { Laptop } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/ui/state-views'
import { getAssetCategoryIcon, getAssetStatusVariant } from '@/features/assets/components/AssetUtils'
import { useEmployeeAssets, useMyAssets } from '@/features/assets/hooks/useAssets'
import { useAuth } from '@/features/auth/hooks/useAuth'
import { getApiErrorMessage } from '@/lib/api'
import { formatDate } from '@/lib/format'

export interface EmployeeAssetsPanelProps {
  mode: 'employee' | 'me'
  employeeId?: string
}

export function EmployeeAssetsPanel({ mode, employeeId }: EmployeeAssetsPanelProps) {
  const { t } = useTranslation('assets')
  const navigate = useNavigate()
  const { user } = useAuth()
  const canManageAssets = mode === 'employee' && user?.active_role === 'HC'
  const myQuery = useMyAssets(mode === 'me')
  const employeeQuery = useEmployeeAssets(employeeId ?? '', mode === 'employee' && Boolean(employeeId))
  const query = mode === 'me' ? myQuery : employeeQuery

  const assets = query.data ?? []

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Laptop className="h-4 w-4 text-primary" />
          {t('panel.title')}
        </CardTitle>
        <CardDescription>
          {mode === 'me' ? t('panel.subtitleMe') : t('panel.subtitleEmployee')}
        </CardDescription>
      </CardHeader>

      <CardContent>
        {query.isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 2 }).map((_, idx) => (
              <Skeleton key={idx} className="h-16 w-full rounded-lg" />
            ))}
          </div>
        ) : query.isError ? (
          <ErrorState
            title={t('panel.loadErrorTitle')}
            message={getApiErrorMessage(query.error, t('panel.loadErrorFallback'))}
            onRetry={() => {
              void query.refetch()
            }}
          />
        ) : assets.length === 0 ? (
          <EmptyState
            icon={<Laptop className="h-5 w-5" />}
            title={t('panel.emptyTitle')}
            description={mode === 'me' ? t('panel.emptyDescriptionMe') : t('panel.emptyDescriptionEmployee')}
            actionLabel={canManageAssets ? t('panel.manageAssets') : undefined}
            onAction={canManageAssets ? () => navigate('/assets') : undefined}
          />
        ) : (
          <div className="space-y-3">
            {assets.map((asset) => {
              const Icon = getAssetCategoryIcon(asset.category)
              return (
                <div
                  key={asset.id}
                  className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-medium text-muted-foreground">
                          {asset.asset_code}
                        </span>
                        <span className="font-medium text-foreground">{asset.name}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span>{t(`categories.${asset.category}`)}</span>
                        {asset.serial_number ? (
                          <span>{t('panel.serial', { serial: asset.serial_number })}</span>
                        ) : null}
                        {asset.assigned_at ? (
                          <span>
                            {t('panel.assignedOn', {
                              date: formatDate(asset.assigned_at),
                            })}
                          </span>
                        ) : null}
                      </div>
                      {asset.notes ? (
                        <p className="text-xs text-muted-foreground">{asset.notes}</p>
                      ) : null}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <Badge variant={getAssetStatusVariant(asset.status)}>
                      {t(`statuses.${asset.status}`)}
                    </Badge>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
