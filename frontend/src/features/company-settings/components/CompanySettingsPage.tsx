import { zodResolver } from '@hookform/resolvers/zod'
import type { ParseKeys } from 'i18next'
import {
  AlertCircle,
  Building2,
  ExternalLink,
  Image as ImageIcon,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useForm, useWatch, type FieldPath } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { z } from 'zod'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { InlineAlert } from '@/components/ui/inline-alert'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  useCompanyProfileQuery,
  useDeleteCompanyLogoMutation,
  useUpdateCompanyProfileMutation,
  useUploadCompanyLogoMutation,
} from '@/features/company-settings/hooks/useCompanySettings'
import type { CompanyProfile } from '@/features/company-settings/types/companySettings.types'
import i18n from '@/i18n'
import { useRevalidateOnLanguageChange } from '@/i18n/zod'
import { ApiRequestError, getApiErrorMessage, isApiErrorDetail } from '@/lib/api'
import { getAccessibleContrastColor, normalizeHexColor } from '@/lib/brandColor'
import { cn } from '@/lib/utils'

const MAX_LOGO_BYTES = 2 * 1024 * 1024
const ALLOWED_LOGO_TYPES = new Set(['image/png', 'image/jpeg'])
const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/
const PRESET_BRAND_COLORS = ['#0F172A', '#2563EB', '#0D9488', '#7C3AED', '#DC2626'] as const

type CompanySettingsKey = ParseKeys<'companySettings'>

function companySettingsZodMessage(
  key: Extract<CompanySettingsKey, `validation.${string}`>,
  params?: Record<string, string | number>,
): { error: () => string } {
  return { error: () => i18n.t(key, { ns: 'companySettings', ...params }) }
}

const companyProfileSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, companySettingsZodMessage('validation.nameRequired'))
    .max(150, companySettingsZodMessage('validation.maxChars', { max: 150 })),
  address: z
    .string()
    .trim()
    .max(500, companySettingsZodMessage('validation.maxChars', { max: 500 })),
  tax_id: z
    .string()
    .trim()
    .max(50, companySettingsZodMessage('validation.maxChars', { max: 50 })),
  signatory_name: z
    .string()
    .trim()
    .max(150, companySettingsZodMessage('validation.maxChars', { max: 150 })),
  signatory_title: z
    .string()
    .trim()
    .max(150, companySettingsZodMessage('validation.maxChars', { max: 150 })),
  brand_color: z
    .string()
    .trim()
    .refine((val) => val === '' || HEX_COLOR_PATTERN.test(val), {
      ...companySettingsZodMessage('validation.invalidBrandColor'),
    }),
})

type CompanyProfileFormValues = z.infer<typeof companyProfileSchema>

const PROFILE_FORM_FIELDS: ReadonlyArray<FieldPath<CompanyProfileFormValues>> = [
  'name',
  'address',
  'tax_id',
  'signatory_name',
  'signatory_title',
  'brand_color',
]

function toFormValues(profile: CompanyProfile): CompanyProfileFormValues {
  return {
    name: profile.name,
    address: profile.address ?? '',
    tax_id: profile.tax_id ?? '',
    signatory_name: profile.signatory_name ?? '',
    signatory_title: profile.signatory_title ?? '',
    brand_color: profile.brand_color ?? '',
  }
}

function toNullableTrimmed(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function getCompanyInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'CO'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase()
}

export function CompanySettingsPage() {
  const { t } = useTranslation(['companySettings', 'common'])
  const profileQuery = useCompanyProfileQuery()
  const updateProfileMutation = useUpdateCompanyProfileMutation()
  const uploadLogoMutation = useUploadCompanyLogoMutation()
  const deleteLogoMutation = useDeleteCompanyLogoMutation()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null)
  const [logoError, setLogoError] = useState<string | null>(null)
  const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false)
  const [removeDialogError, setRemoveDialogError] = useState<string | null>(null)

  const {
    control,
    register,
    handleSubmit,
    reset,
    setValue,
    setError,
    clearErrors,
    trigger,
    formState: { errors, isDirty },
  } = useForm<CompanyProfileFormValues>({
    resolver: zodResolver(companyProfileSchema),
    defaultValues: {
      name: '',
      address: '',
      tax_id: '',
      signatory_name: '',
      signatory_title: '',
      brand_color: '',
    },
  })

  useRevalidateOnLanguageChange(errors, trigger)

  const profile = profileQuery.data

  useEffect(() => {
    if (profile) {
      reset(toFormValues(profile))
    }
  }, [profile, reset])

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl)
      }
    }
  }, [logoPreviewUrl])

  const watchedBrandColor = useWatch({ control, name: 'brand_color' }) ?? ''
  const normalizedPreviewColor = normalizeHexColor(watchedBrandColor)
  const colorPickerValue = normalizedPreviewColor ?? '#0F172A'

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // reset input value so selecting the same file again still triggers onChange
    event.target.value = ''
    if (!file) return

    setLogoError(null)
    if (!ALLOWED_LOGO_TYPES.has(file.type)) {
      setLogoError(t('companySettings:logo.errors.invalidType'))
      return
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoError(t('companySettings:logo.errors.fileTooLarge'))
      return
    }

    const objectUrl = URL.createObjectURL(file)
    setLogoPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return objectUrl
    })

    try {
      await uploadLogoMutation.mutateAsync(file)
      setLogoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return null
      })
    } catch (err) {
      setLogoPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return null
      })
      setLogoError(getApiErrorMessage(err))
    }
  }

  const handleConfirmRemoveLogo = async () => {
    setRemoveDialogError(null)
    try {
      await deleteLogoMutation.mutateAsync()
      setLogoError(null)
      setIsRemoveDialogOpen(false)
    } catch (err) {
      setRemoveDialogError(getApiErrorMessage(err))
    }
  }

  const onSubmit = async (values: CompanyProfileFormValues) => {
    clearErrors('root')
    try {
      const updated = await updateProfileMutation.mutateAsync({
        name: values.name.trim(),
        address: toNullableTrimmed(values.address),
        tax_id: toNullableTrimmed(values.tax_id),
        signatory_name: toNullableTrimmed(values.signatory_name),
        signatory_title: toNullableTrimmed(values.signatory_title),
        brand_color: normalizedPreviewColor,
      })
      reset(toFormValues(updated))
    } catch (err) {
      if (err instanceof ApiRequestError && isApiErrorDetail(err.error) && err.error.fields) {
        let mappedField = false
        for (const [field, message] of Object.entries(err.error.fields)) {
          if (PROFILE_FORM_FIELDS.includes(field as FieldPath<CompanyProfileFormValues>)) {
            setError(field as FieldPath<CompanyProfileFormValues>, { message })
            mappedField = true
          }
        }
        if (mappedField) {
          return
        }
      }
      setError('root', { message: getApiErrorMessage(err) })
    }
  }

  const displayedLogoUrl = logoPreviewUrl ?? profile?.logo_url ?? null
  const isUploadingLogo = uploadLogoMutation.isPending

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <Badge variant="secondary">
              <Building2 className="h-3 w-3" aria-hidden="true" />
              {t('companySettings:page.badge')}
            </Badge>
            {profile?.code ? (
              <Badge variant="outline" className="font-mono text-xs">
                {profile.code}
              </Badge>
            ) : null}
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {t('companySettings:page.title')}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('companySettings:page.description')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {profile?.code ? (
            <Link
              to={`/careers/${encodeURIComponent(profile.code)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'outline' })}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {t('companySettings:page.previewCareers')}
            </Link>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={() => void profileQuery.refetch()}
            disabled={profileQuery.isFetching}
          >
            <RefreshCw
              className={cn('h-4 w-4', profileQuery.isFetching && 'animate-spin')}
              aria-hidden="true"
            />
            {t('common:actions.refresh')}
          </Button>
        </div>
      </div>

      {profileQuery.isLoading ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-72 rounded-xl lg:col-span-1" />
          <Skeleton className="h-96 rounded-xl lg:col-span-2" />
        </div>
      ) : profileQuery.isError ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive-text">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
              {t('companySettings:loadFailed.title')}
            </CardTitle>
            <CardDescription>{getApiErrorMessage(profileQuery.error)}</CardDescription>
          </CardHeader>
          <CardFooter>
            <Button variant="outline" onClick={() => void profileQuery.refetch()}>
              {t('common:actions.retry')}
            </Button>
          </CardFooter>
        </Card>
      ) : profile ? (
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Logo upload & preview card */}
          <Card className="lg:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ImageIcon className="h-4 w-4 text-primary" aria-hidden="true" />
                {t('companySettings:logo.title')}
              </CardTitle>
              <CardDescription>{t('companySettings:logo.description')}</CardDescription>
            </CardHeader>

            <CardContent className="flex flex-col gap-4">
              <div className="flex items-center gap-4">
                {displayedLogoUrl ? (
                  <img
                    src={displayedLogoUrl}
                    alt={t('companySettings:logo.previewAlt', { company: profile.name })}
                    className="h-20 w-20 shrink-0 rounded-lg border border-border bg-card object-contain p-1"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg border border-dashed border-border bg-muted text-lg font-semibold text-muted-foreground"
                  >
                    {getCompanyInitials(profile.name)}
                  </div>
                )}

                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-foreground">
                    {profile.logo_url
                      ? t('companySettings:logo.statusUploaded')
                      : t('companySettings:logo.statusEmpty')}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t('companySettings:logo.constraints')}
                  </p>
                </div>
              </div>

              {logoError ? <InlineAlert>{logoError}</InlineAlert> : null}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                aria-label={t('companySettings:logo.fileInputLabel')}
                onChange={(e) => void handleFileChange(e)}
              />

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isUploadingLogo || deleteLogoMutation.isPending}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  {isUploadingLogo
                    ? t('companySettings:logo.uploading')
                    : profile.logo_url
                      ? t('companySettings:logo.replace')
                      : t('companySettings:logo.upload')}
                </Button>

                {profile.logo_url ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="text-destructive-text hover:bg-destructive/10 hover:text-destructive-text"
                    disabled={isUploadingLogo || deleteLogoMutation.isPending}
                    onClick={() => {
                      setRemoveDialogError(null)
                      setIsRemoveDialogOpen(true)
                    }}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    {t('companySettings:logo.remove')}
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          {/* Profile, PDF signatory & careers branding form */}
          <Card className="lg:col-span-2">
            <form
              onSubmit={handleSubmit(onSubmit)}
              onChange={() => {
                if (errors.root) clearErrors('root')
              }}
              noValidate
            >
              <CardHeader>
                <CardTitle className="text-base">{t('companySettings:profile.title')}</CardTitle>
                <CardDescription>{t('companySettings:profile.description')}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-6">
                {errors.root?.message ? <InlineAlert>{errors.root.message}</InlineAlert> : null}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="company-name">
                      {t('companySettings:profile.fields.name')}
                    </Label>
                    <Input
                      id="company-name"
                      placeholder={t('companySettings:profile.placeholders.name')}
                      aria-invalid={Boolean(errors.name)}
                      {...register('name')}
                    />
                    {errors.name?.message ? (
                      <p className="text-xs text-destructive-text">{errors.name.message}</p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="company-tax-id">
                      {t('companySettings:profile.fields.taxId')}
                    </Label>
                    <Input
                      id="company-tax-id"
                      placeholder={t('companySettings:profile.placeholders.taxId')}
                      aria-invalid={Boolean(errors.tax_id)}
                      {...register('tax_id')}
                    />
                    {errors.tax_id?.message ? (
                      <p className="text-xs text-destructive-text">{errors.tax_id.message}</p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="company-code">
                      {t('companySettings:profile.fields.code')}
                    </Label>
                    <Input id="company-code" value={profile.code} disabled readOnly />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="company-address">
                      {t('companySettings:profile.fields.address')}
                    </Label>
                    <textarea
                      id="company-address"
                      rows={3}
                      placeholder={t('companySettings:profile.placeholders.address')}
                      aria-invalid={Boolean(errors.address)}
                      className="flex min-h-20 w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                      {...register('address')}
                    />
                    {errors.address?.message ? (
                      <p className="text-xs text-destructive-text">{errors.address.message}</p>
                    ) : null}
                  </div>
                </div>

                {/* PDF Signatory section */}
                <div className="space-y-4 border-t border-border pt-5">
                  <div>
                    <h2 className="text-sm font-semibold text-foreground">
                      {t('companySettings:signatory.title')}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {t('companySettings:signatory.description')}
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="signatory-name">
                        {t('companySettings:signatory.fields.name')}
                      </Label>
                      <Input
                        id="signatory-name"
                        placeholder={t('companySettings:signatory.placeholders.name')}
                        aria-invalid={Boolean(errors.signatory_name)}
                        {...register('signatory_name')}
                      />
                      {errors.signatory_name?.message ? (
                        <p className="text-xs text-destructive-text">
                          {errors.signatory_name.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="signatory-title">
                        {t('companySettings:signatory.fields.title')}
                      </Label>
                      <Input
                        id="signatory-title"
                        placeholder={t('companySettings:signatory.placeholders.title')}
                        aria-invalid={Boolean(errors.signatory_title)}
                        {...register('signatory_title')}
                      />
                      {errors.signatory_title?.message ? (
                        <p className="text-xs text-destructive-text">
                          {errors.signatory_title.message}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>

                {/* Careers Branding section */}
                <div className="space-y-4 border-t border-border pt-5">
                  <div>
                    <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <Palette className="h-4 w-4 text-primary" aria-hidden="true" />
                      {t('companySettings:branding.title')}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {t('companySettings:branding.description')}
                    </p>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <div className="flex-1 space-y-1.5">
                      <Label htmlFor="brand-color">
                        {t('companySettings:branding.fields.brandColor')}
                      </Label>
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label={t('companySettings:branding.pickerLabel')}
                          value={colorPickerValue}
                          onChange={(e) => {
                            setValue('brand_color', e.target.value.toUpperCase(), {
                              shouldDirty: true,
                              shouldValidate: true,
                            })
                          }}
                          className="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-input bg-card p-0.5"
                        />
                        <Input
                          id="brand-color"
                          placeholder={t('companySettings:branding.placeholders.brandColor')}
                          aria-invalid={Boolean(errors.brand_color)}
                          className="font-mono uppercase"
                          {...register('brand_color')}
                        />
                        {watchedBrandColor ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setValue('brand_color', '', {
                                shouldDirty: true,
                                shouldValidate: true,
                              })
                            }
                          >
                            {t('companySettings:actions.clear')}
                          </Button>
                        ) : null}
                      </div>
                      {errors.brand_color?.message ? (
                        <p className="text-xs text-destructive-text">
                          {errors.brand_color.message}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pb-0.5">
                      {PRESET_BRAND_COLORS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          aria-label={t('companySettings:branding.presetLabel', { color: preset })}
                          onClick={() =>
                            setValue('brand_color', preset, {
                              shouldDirty: true,
                              shouldValidate: true,
                            })
                          }
                          className={cn(
                            'h-7 w-7 cursor-pointer rounded-md border transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            normalizedPreviewColor === preset
                              ? 'border-foreground ring-2 ring-ring'
                              : 'border-border',
                          )}
                          style={{ backgroundColor: preset }}
                        />
                      ))}
                    </div>
                  </div>

                  {normalizedPreviewColor ? (
                    <div className="flex items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2">
                      <span className="text-xs text-muted-foreground">
                        {t('companySettings:branding.previewLabel')}
                      </span>
                      <span
                        className="inline-flex items-center rounded-md px-3 py-1 text-xs font-medium shadow-xs"
                        style={{
                          backgroundColor: normalizedPreviewColor,
                          color: getAccessibleContrastColor(normalizedPreviewColor),
                        }}
                      >
                        {t('companySettings:branding.previewButton')}
                      </span>
                    </div>
                  ) : null}
                </div>
              </CardContent>

              <CardFooter className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!isDirty || updateProfileMutation.isPending}
                  onClick={() => {
                    reset(toFormValues(profile))
                    clearErrors()
                  }}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  {t('companySettings:actions.reset')}
                </Button>
                <Button type="submit" disabled={!isDirty || updateProfileMutation.isPending}>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  {updateProfileMutation.isPending
                    ? t('common:actions.saving')
                    : t('companySettings:actions.saveChanges')}
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      ) : null}

      <Dialog
        open={isRemoveDialogOpen}
        onOpenChange={(next) => {
          if (!deleteLogoMutation.isPending) {
            setIsRemoveDialogOpen(next)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('companySettings:logo.removeDialog.title')}</DialogTitle>
            <DialogDescription>
              {t('companySettings:logo.removeDialog.description')}
            </DialogDescription>
          </DialogHeader>
          {removeDialogError ? <InlineAlert>{removeDialogError}</InlineAlert> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deleteLogoMutation.isPending}
              onClick={() => setIsRemoveDialogOpen(false)}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteLogoMutation.isPending}
              onClick={() => void handleConfirmRemoveLogo()}
            >
              {deleteLogoMutation.isPending
                ? t('companySettings:logo.removing')
                : t('companySettings:logo.removeDialog.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
