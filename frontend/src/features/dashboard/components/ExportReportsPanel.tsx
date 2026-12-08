import { Download, FileSpreadsheet, FileText, Loader2, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import {
  useExportAttendanceMutation,
  useExportPayrollMutation,
} from '@/features/dashboard/hooks/useDashboard'
import {
  formatPeriodLabel,
  getCurrentWibMonthYear,
  getPayrollMonthOptions,
  getPayrollStatusLabel,
} from '@/features/payroll/components/payrollUtils'
import { usePayrollPeriodsQuery } from '@/features/payroll/hooks/usePayroll'

export function ExportReportsPanel({ isHC }: { isHC: boolean }) {
  // also re-renders month names on language change
  const { t } = useTranslation(['dashboard', 'common', 'payroll'])
  const initialWib = getCurrentWibMonthYear()
  const [month, setMonth] = useState<number>(initialWib.month)
  const [year, setYear] = useState<number>(initialWib.year)
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('')

  const attendanceExport = useExportAttendanceMutation()
  const payrollExport = useExportPayrollMutation()
  const periodsQuery = usePayrollPeriodsQuery(isHC)

  const yearOptions = [
    initialWib.year - 2,
    initialWib.year - 1,
    initialWib.year,
    initialWib.year + 1,
  ]

  const periods = periodsQuery.data ?? []
  const hasSelectedPeriod = periods.some((p) => p.id === selectedPeriodId)
  const effectivePeriodId = hasSelectedPeriod
    ? selectedPeriodId
    : periods.length > 0
      ? periods[0].id
      : ''

  const handleAttendanceExport = (format: 'xlsx' | 'pdf') => {
    attendanceExport.mutate({ month, year, format })
  }

  const handlePayrollExport = () => {
    if (!effectivePeriodId) {
      return
    }
    payrollExport.mutate({ periodId: effectivePeriodId })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h2" className="flex items-center gap-2 text-base">
          <Download className="h-4 w-4 text-primary" aria-hidden="true" />
          {t('exports.title')}
        </CardTitle>
        <CardDescription>{t('exports.description')}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className={isHC ? 'grid gap-6 md:grid-cols-2 md:gap-0 md:divide-x md:divide-border' : 'grid gap-6'}>
          <div className={isHC ? 'flex flex-col gap-4 md:pr-6' : 'flex flex-col gap-4'}>
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                {t('exports.attendance.title')}
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t('exports.attendance.description')}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="export-att-month">{t('exports.attendance.month')}</Label>
                <Select
                  id="export-att-month"
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                >
                  {getPayrollMonthOptions().map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="export-att-year">{t('exports.attendance.year')}</Label>
                <Select
                  id="export-att-year"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={attendanceExport.isPending}
                onClick={() => handleAttendanceExport('xlsx')}
              >
                {attendanceExport.isPending &&
                attendanceExport.variables?.format === 'xlsx' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                )}
                {t('exports.attendance.excel')}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={attendanceExport.isPending}
                onClick={() => handleAttendanceExport('pdf')}
              >
                {attendanceExport.isPending &&
                attendanceExport.variables?.format === 'pdf' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileText className="h-4 w-4" aria-hidden="true" />
                )}
                {t('exports.attendance.pdf')}
              </Button>
            </div>
          </div>

          {isHC ? (
            <div className="flex flex-col gap-4 border-t border-border pt-6 md:border-t-0 md:pl-6 md:pt-0">
              <div>
                <h3 className="text-sm font-semibold text-foreground">
                  {t('exports.payroll.title')}
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t('exports.payroll.description')}
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                {periodsQuery.isError ? (
                  <>
                    <span className="text-sm font-medium leading-none">
                      {t('exports.payroll.period')}
                    </span>
                    <InlineAlert className="items-center [&>div]:flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>{t('exports.payroll.loadError')}</span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={periodsQuery.isFetching}
                          onClick={() => void periodsQuery.refetch()}
                          className="shrink-0"
                        >
                          <RefreshCw
                            className={
                              periodsQuery.isFetching ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'
                            }
                            aria-hidden="true"
                          />
                          {t('common:actions.retry')}
                        </Button>
                      </div>
                    </InlineAlert>
                  </>
                ) : (
                  <>
                    <Label htmlFor="export-payroll-period">{t('exports.payroll.period')}</Label>
                    <Select
                      id="export-payroll-period"
                      value={effectivePeriodId}
                      disabled={periodsQuery.isLoading || periods.length === 0}
                      onChange={(e) => setSelectedPeriodId(e.target.value)}
                    >
                      {periods.length === 0 ? (
                        <option value="">
                          {periodsQuery.isLoading
                            ? t('exports.payroll.loadingPeriods')
                            : t('exports.payroll.noPeriods')}
                        </option>
                      ) : (
                        periods.map((period) => (
                          <option key={period.id} value={period.id}>
                            {t('exports.payroll.periodOption', {
                              period: formatPeriodLabel(period.period_month, period.period_year),
                              status: getPayrollStatusLabel((key) => t(`payroll:${key}`), period.status),
                            })}
                          </option>
                        ))
                      )}
                    </Select>
                  </>
                )}
              </div>

              <div>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={!effectivePeriodId || payrollExport.isPending}
                  onClick={handlePayrollExport}
                >
                  {payrollExport.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                  )}
                  {t('exports.payroll.excel')}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
