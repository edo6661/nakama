import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

// i18n-ignore-next-line -- live demo host used as decorative browser chrome
const DEMO_HOST_CHROME = 'hris.edawg.my.id'

interface FeatureScreenshotProps {
  src: string
  titleId: string
  title: string
  caption: string
  alt: string
}

function FeatureScreenshotFrame({ src, titleId, title, caption, alt }: FeatureScreenshotProps) {
  return (
    <figure aria-labelledby={titleId} className="min-w-0 overflow-hidden rounded-lg border border-border bg-card">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
        <span id={titleId} className="text-sm font-semibold text-card-foreground">
          {title}
        </span>
        <span className="text-xs text-muted-foreground">{caption}</span>
      </figcaption>

      {/* browser chrome keeps product proof compact without a full gallery section */}
      <div className="border-b border-border bg-muted/40 px-3 py-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-border" />
          <span aria-hidden="true" className="size-2.5 rounded-full bg-border" />
          <span aria-hidden="true" className="size-2.5 rounded-full bg-border" />
          <div className="ml-2 min-w-0 flex-1 truncate rounded-md border border-border bg-background px-2.5 py-1 font-mono text-[10px] text-muted-foreground sm:text-xs">
            {DEMO_HOST_CHROME}
          </div>
        </div>
      </div>

      <div className="bg-muted/20 p-2 sm:p-3">
        <div className="overflow-hidden rounded-md border border-border bg-background">
          <img
            src={src}
            alt={alt}
            loading="lazy"
            decoding="async"
            className={cn(
              'block h-auto w-full max-h-[18rem] object-cover object-top sm:max-h-[22rem]',
            )}
          />
        </div>
      </div>
    </figure>
  )
}

/** product moment 01: employee face attendance / geofence portal */
export function FaceAttendanceMock() {
  const { t } = useTranslation('landing')

  return (
    <FeatureScreenshotFrame
      src="/images/screenshots/feature-attendance.webp"
      titleId="feature-shot-biometric-title"
      title={t('features.biometric.shot.title')}
      caption={t('features.shotCaption')}
      alt={t('features.biometric.shot.alt')}
    />
  )
}

/** product moment 02: hc payroll engine with pph 21 ter + bpjs */
export function PayrollPeriodMock() {
  const { t } = useTranslation('landing')

  return (
    <FeatureScreenshotFrame
      src="/images/screenshots/feature-payroll.webp"
      titleId="feature-shot-payroll-title"
      title={t('features.payroll.shot.title')}
      caption={t('features.shotCaption')}
      alt={t('features.payroll.shot.alt')}
    />
  )
}

/** product moment 03: recruitment kanban through hire conversion */
export function HiringConversionMock() {
  const { t } = useTranslation('landing')

  return (
    <FeatureScreenshotFrame
      src="/images/screenshots/feature-recruitment.webp"
      titleId="feature-shot-recruitment-title"
      title={t('features.recruitment.shot.title')}
      caption={t('features.shotCaption')}
      alt={t('features.recruitment.shot.alt')}
    />
  )
}
