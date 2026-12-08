import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  formatWeightedScore,
  getKpiCategoryLabel,
  getKpiScoreCategory,
  getPerformanceBadgeClassName,
  getPerformanceBadgeVariant,
  isKpiItemReviewed,
} from '@/features/kpi/components/kpiUtils'
import type { KpiItem } from '@/features/kpi/types/kpi.types'
import { formatNumber } from '@/lib/format'

export function KpiDetailDialog({
  kpi,
  open,
  onOpenChange,
  feedbackLabel,
  actionSlot,
}: {
  kpi: KpiItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
  feedbackLabel: string
  actionSlot?: ReactNode
}) {
  const { t } = useTranslation('kpi')
  const { t: tCommon } = useTranslation('common')

  if (!kpi) {
    return null
  }

  const reviewed = isKpiItemReviewed(kpi)
  const scoreCategory = getKpiScoreCategory(kpi.score)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2 pr-6">
            <Badge variant="secondary" className="tabular-nums">
              {t('weightBadge', { percent: formatNumber(kpi.weight_percentage) })}
            </Badge>
            <Badge variant="outline">
              {t('period', { quarter: kpi.quarter, year: kpi.year })}
            </Badge>
          </div>
          <DialogTitle className="mt-1">{kpi.title}</DialogTitle>
          <DialogDescription>
            {t('common.detailsDescription', { quarter: kpi.quarter, year: kpi.year })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 text-sm">
          <div className="rounded-md border border-border bg-muted/40 p-3">
            <p className="text-xs font-medium text-muted-foreground">{t('common.targetMetric')}</p>
            <p className="mt-1 whitespace-pre-wrap text-foreground">{kpi.target_metric}</p>
          </div>

          <div className="rounded-md border border-border bg-muted/40 p-3">
            <p className="text-xs font-medium text-muted-foreground">
              {t('common.actualRealization')}
            </p>
            {kpi.actual_metric ? (
              <p className="mt-1 whitespace-pre-wrap text-foreground">{kpi.actual_metric}</p>
            ) : (
              <p className="mt-1 italic text-muted-foreground">{t('common.notSubmitted')}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border px-3 py-2.5">
            <span className="text-xs font-medium text-muted-foreground">{t('common.score')}</span>
            {reviewed ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold tabular-nums text-foreground">
                  {formatWeightedScore(kpi.score)}
                </span>
                <Badge
                  variant={getPerformanceBadgeVariant(scoreCategory)}
                  className={getPerformanceBadgeClassName(scoreCategory)}
                >
                  {getKpiCategoryLabel(t, scoreCategory)}
                </Badge>
              </div>
            ) : (
              <Badge variant="secondary">{t('my.table.pendingReview')}</Badge>
            )}
          </div>

          <div className="rounded-md border border-border bg-muted/40 p-3">
            <p className="text-xs font-medium text-muted-foreground">{feedbackLabel}</p>
            {kpi.feedback ? (
              <p className="mt-1 whitespace-pre-wrap text-foreground">{kpi.feedback}</p>
            ) : (
              <p className="mt-1 italic text-muted-foreground">{t('my.table.pendingReview')}</p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {tCommon('actions.close')}
          </Button>
          {actionSlot}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
