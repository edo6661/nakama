import {
  Briefcase,
  Building2,
  Calendar,
  FileCheck2,
  FileText,
  Hash,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'

import { LanguageSwitcher } from '@/components/layout/LanguageSwitcher'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useVerifyDocumentQuery } from '@/features/verify/hooks/useVerifyDocument'
import { getApiErrorMessage } from '@/lib/api'
import { ApiRequestError } from '@/lib/apiError'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

function MetadataRow({
  icon,
  label,
  value,
  mono = false,
}: {
  icon: React.ReactNode
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 px-3.5 py-3">
      <div className="mt-0.5 shrink-0 text-muted-foreground">{icon}</div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p
          className={cn(
            'mt-0.5 break-words text-sm font-semibold text-foreground',
            mono && 'font-mono text-xs',
          )}
        >
          {value}
        </p>
      </div>
    </div>
  )
}

export function PublicVerifyPage() {
  const { code = '' } = useParams<{ code: string }>()
  const { t } = useTranslation('verify')
  const trimmedCode = code.trim()
  const { data, isLoading, isError, error, refetch } = useVerifyDocumentQuery(trimmedCode)

  const httpStatus = error instanceof ApiRequestError ? error.status : undefined
  const isNotFound = !trimmedCode || (isError && (httpStatus === 404 || httpStatus === 400))

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="border-b border-border bg-card/80 backdrop-blur-sm">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5 text-left">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <FileCheck2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold leading-none text-foreground">
                {t('header.brand')}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{t('header.subtitle')}</p>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-4 py-8 sm:px-6">
        {isLoading ? (
          <Card className="w-full">
            <CardHeader className="space-y-3">
              <Skeleton className="h-6 w-36" />
              <Skeleton className="h-7 w-64" />
              <Skeleton className="h-4 w-full" />
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </CardContent>
          </Card>
        ) : data?.valid ? (
          <Card className="w-full border-emerald-500/30 shadow-sm">
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-600">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('status.verifiedBadge')}
                </Badge>
                <Badge variant="outline">
                  {data.document_type === 'PAYSLIP'
                    ? t('documentTypes.PAYSLIP')
                    : t('documentTypes.OFFERING_LETTER')}
                </Badge>
              </div>
              <CardTitle className="text-xl sm:text-2xl">{t('status.verifiedTitle')}</CardTitle>
              <CardDescription>{t('status.verifiedDescription')}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <MetadataRow
                  icon={<FileText className="h-4 w-4" aria-hidden="true" />}
                  label={t('fields.documentType')}
                  value={
                    data.document_type === 'PAYSLIP'
                      ? t('documentTypes.PAYSLIP')
                      : t('documentTypes.OFFERING_LETTER')
                  }
                />
                <MetadataRow
                  icon={<Building2 className="h-4 w-4" aria-hidden="true" />}
                  label={t('fields.companyName')}
                  value={data.company_name}
                />
                <MetadataRow
                  icon={<UserCheck className="h-4 w-4" aria-hidden="true" />}
                  label={t('fields.recipientName')}
                  value={data.recipient_name}
                />
                {data.document_type === 'PAYSLIP' && data.period_label ? (
                  <MetadataRow
                    icon={<Calendar className="h-4 w-4" aria-hidden="true" />}
                    label={t('fields.periodLabel')}
                    value={data.period_label}
                  />
                ) : null}
                {data.document_type === 'OFFERING_LETTER' && data.position_title ? (
                  <MetadataRow
                    icon={<Briefcase className="h-4 w-4" aria-hidden="true" />}
                    label={t('fields.positionTitle')}
                    value={data.position_title}
                  />
                ) : null}
                <MetadataRow
                  icon={<Calendar className="h-4 w-4" aria-hidden="true" />}
                  label={t('fields.issuedAt')}
                  value={formatDateTime(data.issued_at, { includeZone: true })}
                />
                <MetadataRow
                  icon={<Hash className="h-4 w-4" aria-hidden="true" />}
                  label={t('fields.verificationCode')}
                  value={trimmedCode}
                  mono
                />
              </div>

              <p className="rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
                {t('privacyNote')}
              </p>

              <div className="pt-1">
                <Link to="/" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                  {t('actions.backHome')}
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : isNotFound ? (
          <Card className="w-full border-destructive/30 shadow-sm">
            <CardHeader className="space-y-3">
              <div>
                <Badge variant="destructive" className="gap-1.5">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('status.notFoundBadge')}
                </Badge>
              </div>
              <CardTitle className="text-xl sm:text-2xl">{t('status.notFoundTitle')}</CardTitle>
              <CardDescription>{t('status.notFoundDescription')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {trimmedCode ? (
                <MetadataRow
                  icon={<Hash className="h-4 w-4" aria-hidden="true" />}
                  label={t('fields.verificationCode')}
                  value={trimmedCode}
                  mono
                />
              ) : null}
              <Link to="/" className={buttonVariants({ variant: 'default', size: 'sm' })}>
                {t('actions.backHome')}
              </Link>
            </CardContent>
          </Card>
        ) : (
          <Card className="w-full border-amber-500/30 shadow-sm">
            <CardHeader className="space-y-3">
              <div>
                <Badge variant="outline" className="gap-1.5 text-amber-600 dark:text-amber-400">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('status.errorBadge')}
                </Badge>
              </div>
              <CardTitle className="text-xl sm:text-2xl">{t('status.errorTitle')}</CardTitle>
              <CardDescription>{getApiErrorMessage(error)}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => void refetch()}>
                <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {t('actions.retry')}
              </Button>
              <Link to="/" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                {t('actions.backHome')}
              </Link>
            </CardContent>
          </Card>
        )}
      </main>
    </div>
  )
}
