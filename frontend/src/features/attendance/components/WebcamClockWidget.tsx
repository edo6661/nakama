import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock3,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  ScanFace,
  ShieldAlert,
  Users,
} from 'lucide-react'
import type { ParseKeys } from 'i18next'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  formatWibClockLabel,
  formatWibDateLabel,
  formatWibTime,
  getAttendanceStatusBadgeVariant,
  getAttendanceStatusLabel,
  haversineDistanceMeters,
} from '@/features/attendance/components/attendanceUtils'
import {
  getAttendanceErrorMessage,
  useClockInMutation,
  useClockOutMutation,
  useTodayAttendanceQuery,
} from '@/features/attendance/hooks/useAttendance'
import {
  captureCompressedJpeg,
  detectSingleFaceAndExtract,
  FaceApiError,
  loadFaceModels,
  type FaceExtractionResult,
} from '@/lib/faceApi'
import { toFaceErrorState, translateFaceError, type FaceErrorState } from '@/lib/faceMessages'
import { cn } from '@/lib/utils'

const DETECTION_INTERVAL_MS = 350
const GEO_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 15_000,
  maximumAge: 10_000,
}

type GeoErrorKey = Extract<ParseKeys<'attendance'>, `clock.geo.errors.${string}`>

type GeoState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; latitude: number; longitude: number; accuracy: number | null }
  | { status: 'error'; errorKey: GeoErrorKey }

// causes (not translated strings) live in state so a language switch re-renders the message
type CameraErrorState = { face: FaceErrorState } | { clock: unknown }

interface ClockFeedback {
  mode: 'in' | 'out'
  clockTime: string | null
  score: number | null
  threshold: number
  bypassUsed: boolean
}

export function WebcamClockWidget() {
  const { t } = useTranslation('attendance')
  const { t: tFace } = useTranslation('face')
  const { t: tCommon } = useTranslation('common')
  const todayQuery = useTodayAttendanceQuery()
  const clockInMutation = useClockInMutation()
  const clockOutMutation = useClockOutMutation()

  const videoRef = useRef<HTMLVideoElement>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const detectionTimeoutRef = useRef<number | null>(null)
  const isMountedRef = useRef(true)

  const [now, setNow] = useState(() => new Date())
  const [geo, setGeo] = useState<GeoState>({ status: 'idle' })
  const [isCameraActive, setIsCameraActive] = useState(false)
  const [isLoadingModels, setIsLoadingModels] = useState(false)
  const [isStartingCamera, setIsStartingCamera] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [cameraError, setCameraError] = useState<CameraErrorState | null>(null)
  const [lastFeedback, setLastFeedback] = useState<ClockFeedback | null>(null)
  // portfolio convenience: simulate being at the assigned branch when tester is remote
  const [demoBypassGeofence, setDemoBypassGeofence] = useState(false)
  const [detection, setDetection] = useState<FaceExtractionResult>({
    status: 'NO_FACE',
    faceCount: 0,
  })

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const requestLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setGeo({ status: 'error', errorKey: 'clock.geo.errors.unsupported' })
      return
    }

    setGeo({ status: 'loading' })
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (!isMountedRef.current) return
        setGeo({
          status: 'ready',
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy:
            typeof position.coords.accuracy === 'number' ? position.coords.accuracy : null,
        })
      },
      (error) => {
        if (!isMountedRef.current) return
        const errorKey: GeoErrorKey =
          error.code === error.PERMISSION_DENIED
            ? 'clock.geo.errors.permissionDenied'
            : error.code === error.TIMEOUT
              ? 'clock.geo.errors.timeout'
              : 'clock.geo.errors.unavailable'
        setGeo({ status: 'error', errorKey })
      },
      GEO_OPTIONS,
    )
  }, [])

  useEffect(() => {
    isMountedRef.current = true
    requestLocation()
    return () => {
      isMountedRef.current = false
    }
  }, [requestLocation])

  const clearOverlayCanvas = useCallback(() => {
    const canvas = overlayCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [])

  const stopCamera = useCallback(() => {
    if (detectionTimeoutRef.current !== null) {
      window.clearTimeout(detectionTimeoutRef.current)
      detectionTimeoutRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    clearOverlayCanvas()
    setIsCameraActive(false)
    setDetection({ status: 'NO_FACE', faceCount: 0 })
  }, [clearOverlayCanvas])

  useEffect(() => {
    return () => {
      stopCamera()
    }
  }, [stopCamera])

  const drawBoundingBox = useCallback((result: FaceExtractionResult) => {
    const video = videoRef.current
    const canvas = overlayCanvasRef.current
    if (!video || !canvas) return

    if (video.videoWidth > 0 && video.videoHeight > 0) {
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
      }
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)

    const rootStyle = getComputedStyle(document.documentElement)

    if (result.status === 'MULTIPLE_FACES' && result.boxes && result.boxes.length > 0) {
      const errorColor = rootStyle.getPropertyValue('--destructive').trim() || 'currentColor'
      ctx.strokeStyle = errorColor
      ctx.lineWidth = 3
      for (const box of result.boxes) {
        ctx.beginPath()
        ctx.roundRect(box.x, box.y, box.width, box.height, 8)
        ctx.stroke()
      }
      return
    }

    if (result.status !== 'OK' || !result.box) return

    const strokeColor = rootStyle.getPropertyValue('--success').trim() || 'currentColor'
    ctx.strokeStyle = strokeColor
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(result.box.x, result.box.y, result.box.width, result.box.height, 8)
    ctx.stroke()
  }, [])

  useEffect(() => {
    if (!isCameraActive) return

    let cancelled = false

    const runDetectionLoop = async () => {
      if (cancelled || !isMountedRef.current) return

      const video = videoRef.current
      if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
        try {
          const result = await detectSingleFaceAndExtract(video)
          if (!cancelled && isMountedRef.current) {
            setDetection(result)
            drawBoundingBox(result)
          }
        } catch (err) {
          // surface detection/runtime failures so dim-light or model issues are visible
          if (!cancelled && isMountedRef.current) {
            setCameraError({ face: toFaceErrorState(err, 'errors.detectionFailed') })
          }
        }
      }

      if (!cancelled && isMountedRef.current) {
        detectionTimeoutRef.current = window.setTimeout(() => {
          void runDetectionLoop()
        }, DETECTION_INTERVAL_MS)
      }
    }

    detectionTimeoutRef.current = window.setTimeout(() => {
      void runDetectionLoop()
    }, 200)

    return () => {
      cancelled = true
      if (detectionTimeoutRef.current !== null) {
        window.clearTimeout(detectionTimeoutRef.current)
        detectionTimeoutRef.current = null
      }
    }
  }, [isCameraActive, drawBoundingBox])

  const handleStartCamera = async () => {
    setCameraError(null)
    setIsStartingCamera(true)
    setIsLoadingModels(true)

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new FaceApiError(
          'WEBCAM_UNSUPPORTED',
          'Webcam capture is not supported by this browser or requires HTTPS.',
        )
      }

      const [stream] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        }),
        loadFaceModels().finally(() => {
          if (isMountedRef.current) setIsLoadingModels(false)
        }),
      ])

      if (!isMountedRef.current) {
        for (const track of stream.getTracks()) track.stop()
        return
      }

      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
      setIsCameraActive(true)
    } catch (err) {
      stopCamera()
      setCameraError({ face: toFaceErrorState(err, 'errors.cameraOrModels') })
    } finally {
      if (isMountedRef.current) {
        setIsLoadingModels(false)
        setIsStartingCamera(false)
      }
    }
  }

  const today = todayQuery.data
  const attendance = today?.attendance ?? null
  const hasClockIn = Boolean(attendance?.clock_in)
  const hasClockOut = Boolean(attendance?.clock_out)
  const canClockIn = !hasClockIn && !today?.is_day_off
  const canClockOut = hasClockIn && !hasClockOut

  const distanceMeters =
    geo.status === 'ready' && today
      ? haversineDistanceMeters(
          geo.latitude,
          geo.longitude,
          today.branch.latitude,
          today.branch.longitude,
        )
      : null
  const withinGeofence =
    distanceMeters !== null && today
      ? distanceMeters <= today.branch.radius_meters
      : false

  const busy =
    isSubmitting || clockInMutation.isPending || clockOutMutation.isPending
  const faceReady =
    isCameraActive && detection.status === 'OK' && Boolean(detection.descriptor)
  const locationReady =
    geo.status === 'ready' && (withinGeofence || demoBypassGeofence)
  const faceEnrolled = today?.has_face_enrolled === true

  const handleClock = async (mode: 'in' | 'out') => {
    const video = videoRef.current
    if (!video || !faceReady || geo.status !== 'ready' || !today || busy) return
    if (!withinGeofence && !demoBypassGeofence) return

    setCameraError(null)
    setLastFeedback(null)
    setIsSubmitting(true)

    try {
      const latest = await detectSingleFaceAndExtract(video)
      setDetection(latest)
      drawBoundingBox(latest)

      if (latest.status !== 'OK' || !latest.descriptor) {
        setCameraError({
          face: {
            key:
              latest.status === 'MULTIPLE_FACES'
                ? 'errors.multipleAtCapture'
                : 'errors.noFaceAtCapture',
          },
        })
        return
      }

      const photo = await captureCompressedJpeg(video, 0.8)
      // when demo bypass is on, submit branch coords so backend geofence still validates cleanly
      const submitLatitude =
        demoBypassGeofence && !withinGeofence ? today.branch.latitude : geo.latitude
      const submitLongitude =
        demoBypassGeofence && !withinGeofence ? today.branch.longitude : geo.longitude

      const payload = {
        latitude: submitLatitude,
        longitude: submitLongitude,
        descriptor: latest.descriptor,
        photo,
      }

      const record =
        mode === 'in'
          ? await clockInMutation.mutateAsync(payload)
          : await clockOutMutation.mutateAsync(payload)

      setLastFeedback({
        mode,
        clockTime: mode === 'in' ? record.clock_in : record.clock_out,
        score: typeof record.similarity_score === 'number' ? record.similarity_score : null,
        threshold: today.similarity_threshold,
        bypassUsed: demoBypassGeofence && !withinGeofence,
      })
      stopCamera()
    } catch (err) {
      // mutation hook already toasts; keep inline alert for camera panel context
      setCameraError({ clock: err })
    } finally {
      if (isMountedRef.current) setIsSubmitting(false)
    }
  }

  const statusMeta =
    detection.status === 'OK'
      ? {
          variant: 'success' as const,
          label: t('clock.webcam.ready'),
          icon: CheckCircle2,
        }
      : detection.status === 'MULTIPLE_FACES'
        ? {
            variant: 'destructive' as const,
            label: t('clock.webcam.multiple', { count: detection.faceCount }),
            icon: Users,
          }
        : {
            variant: 'secondary' as const,
            label: tFace('status.none'),
            icon: ScanFace,
          }

  const StatusIcon = statusMeta.icon

  const cameraErrorText = cameraError
    ? 'clock' in cameraError
      ? getAttendanceErrorMessage(cameraError.clock, t('clock.actionFailed'))
      : translateFaceError(tFace, cameraError.face)
    : null

  const feedbackText = lastFeedback
    ? [
        t(lastFeedback.mode === 'in' ? 'clock.feedback.clockIn' : 'clock.feedback.clockOut', {
          time: formatWibTime(lastFeedback.clockTime, true),
        }),
        lastFeedback.score !== null
          ? t('clock.feedback.score', {
              score: `${(lastFeedback.score * 100).toFixed(1)}%`,
              threshold: `${Math.round(lastFeedback.threshold * 100)}%`,
            })
          : t('clock.feedback.saved'),
        lastFeedback.bypassUsed ? t('clock.feedback.bypassUsed') : null,
      ]
        .filter(Boolean)
        .join(' ')
    : null

  if (todayQuery.isLoading) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-56 max-w-full" />
          <Skeleton className="mt-2 h-4 w-80 max-w-full" />
        </CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="aspect-4/3 w-full" />
          <div className="space-y-3">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-10 w-40" />
          </div>
        </CardContent>
      </Card>
    )
  }

  if (todayQuery.isError || !today) {
    return (
      <Card>
        <CardHeader>
          <CardTitle as="h2">{t('clock.loadErrorTitle')}</CardTitle>
          <CardDescription>{t('clock.loadErrorDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="flex flex-col gap-2">
              <span>
                {getAttendanceErrorMessage(todayQuery.error, t('clock.loadFailed'))}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() => {
                  void todayQuery.refetch()
                }}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {tCommon('actions.retry')}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle as="h2" className="flex items-center gap-2 text-xl">
              <Clock3 className="h-5 w-5 text-primary" aria-hidden="true" />
              {t('clock.title')}
            </CardTitle>
            <CardDescription className="mt-1">{t('clock.description')}</CardDescription>
          </div>
          <div className="sm:text-right">
            <p className="font-mono text-2xl font-semibold tabular-nums text-foreground">
              {formatWibClockLabel(now)}
            </p>
            <p className="text-xs text-muted-foreground">
              {t('clock.dateWithZone', { date: formatWibDateLabel(now) })}
            </p>
          </div>
        </div>
      </CardHeader>

      <CardContent className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col divide-y divide-border lg:col-span-5">
          <div className="pb-4">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t('clock.today.heading')}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {attendance ? (
                <Badge variant={getAttendanceStatusBadgeVariant(attendance.status)}>
                  {getAttendanceStatusLabel(t, attendance.status)}
                </Badge>
              ) : today.is_day_off ? (
                <Badge variant="secondary">{t('clock.today.dayOff')}</Badge>
              ) : (
                <Badge variant="outline">{t('clock.today.notClockedIn')}</Badge>
              )}
              {hasClockIn ? (
                <Badge variant="success">
                  {t('clock.today.inAt', { time: formatWibTime(attendance?.clock_in) })}
                </Badge>
              ) : null}
              {hasClockOut ? (
                <Badge variant="secondary">
                  {t('clock.today.outAt', { time: formatWibTime(attendance?.clock_out) })}
                </Badge>
              ) : null}
            </div>
            <dl className="mt-4 grid gap-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t('clock.today.branch')}</dt>
                <dd className="font-medium text-foreground">{today.branch.name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t('clock.today.shift')}</dt>
                <dd className="font-medium text-foreground">
                  {today.shift.name} ({today.shift.start_time.slice(0, 5)}–
                  {today.shift.end_time.slice(0, 5)})
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t('clock.today.lateTolerance')}</dt>
                <dd className="font-medium text-foreground">
                  {t('clock.today.minutes', { count: today.shift.late_tolerance_minutes })}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t('clock.today.faceThreshold')}</dt>
                <dd className="font-medium text-foreground">
                  {`${Math.round(today.similarity_threshold * 100)}%`}
                </dd>
              </div>
            </dl>
          </div>

          <div className="py-4">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {t('clock.geo.heading')}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={requestLocation}
                disabled={geo.status === 'loading'}
              >
                {geo.status === 'loading' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {geo.status === 'error' ? t('clock.geo.retryLocation') : tCommon('actions.refresh')}
              </Button>
            </div>

            {geo.status === 'loading' || geo.status === 'idle' ? (
              <p className="mt-3 text-sm text-muted-foreground">{t('clock.geo.requesting')}</p>
            ) : geo.status === 'error' ? (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive-text"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t(geo.errorKey)}</span>
              </div>
            ) : (
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{t('clock.geo.distance')}</span>
                  <span className="font-medium text-foreground">
                    {distanceMeters !== null ? `${Math.round(distanceMeters)} m` : '—'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{t('clock.geo.radius')}</span>
                  <span className="font-medium text-foreground">
                    {today.branch.radius_meters} m
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-muted-foreground">{t('clock.geo.accuracy')}</span>
                  <span className="font-medium text-foreground">
                    {geo.accuracy !== null ? `±${Math.round(geo.accuracy)} m` : '—'}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge variant={withinGeofence ? 'success' : 'destructive'}>
                    {withinGeofence ? t('clock.geo.inside') : t('clock.geo.outside')}
                  </Badge>
                  {demoBypassGeofence && !withinGeofence ? (
                    <Badge variant="warning">{t('clock.geo.bypassOn')}</Badge>
                  ) : null}
                </div>

                {!withinGeofence ? (
                  <div className="mt-2 space-y-2 border-t border-border pt-3">
                    <p className="text-sm text-muted-foreground">
                      <Trans
                        t={t}
                        i18nKey="clock.geo.outsideNotice"
                        values={{ branch: today.branch.name }}
                        components={{ branch: <span className="font-medium text-foreground" /> }}
                      />
                    </p>
                    <Button
                      type="button"
                      variant={demoBypassGeofence ? 'secondary' : 'outline'}
                      size="sm"
                      onClick={() => setDemoBypassGeofence((prev) => !prev)}
                    >
                      <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                      {demoBypassGeofence
                        ? t('clock.geo.disableBypass')
                        : t('clock.geo.enableBypass')}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {!faceEnrolled ? (
            <div className="pt-4">
              <div
                role="alert"
                className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4"
              >
                <div className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {t('clock.enrollment.title')}
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {t('clock.enrollment.description')}
                    </p>
                  </div>
                </div>
                <Link
                  to="/profile"
                  className={cn(buttonVariants({ variant: 'default', size: 'sm' }), 'w-fit')}
                >
                  <ScanFace className="h-4 w-4" aria-hidden="true" />
                  {t('clock.enrollment.link')}
                </Link>
              </div>
            </div>
          ) : null}

          {today.is_day_off ? (
            <div className="pt-4">
              <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
                {t('clock.dayOffNotice')}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {t('clock.webcam.heading')}
            </p>
            {isCameraActive ? (
              <Badge variant={statusMeta.variant} aria-live="polite">
                <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {statusMeta.label}
              </Badge>
            ) : null}
          </div>

          <div className="relative aspect-4/3 w-full overflow-hidden rounded-lg border border-border bg-muted/30">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={cn('h-full w-full object-cover', !isCameraActive && 'hidden')}
            />
            <canvas
              ref={overlayCanvasRef}
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute inset-0 h-full w-full object-cover',
                !isCameraActive && 'hidden',
              )}
            />
            {!isCameraActive ? (
              <div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 p-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  {isLoadingModels || isStartingCamera ? (
                    <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
                  ) : (
                    <Camera className="h-6 w-6" aria-hidden="true" />
                  )}
                </div>
                <div className="max-w-sm space-y-1">
                  <p className="text-sm font-semibold text-foreground">
                    {isLoadingModels
                      ? tFace('camera.loadingModels')
                      : t('clock.webcam.startPrompt')}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {isLoadingModels || isStartingCamera
                      ? t('clock.webcam.loadingHint')
                      : t('clock.webcam.hint')}
                  </p>
                </div>
              </div>
            ) : null}
          </div>

          {cameraErrorText ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-sm text-destructive-text"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p>{cameraErrorText}</p>
                {cameraError && 'clock' in cameraError ? (
                  <p className="text-xs text-muted-foreground">{t('clock.faceMatchRecovery')}</p>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {!isCameraActive ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    void handleStartCamera()
                  }}
                  disabled={isStartingCamera || busy || !faceEnrolled || today.is_day_off}
                >
                  {isStartingCamera ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      {isLoadingModels
                        ? tFace('camera.loadingModelsShort')
                        : tFace('camera.starting')}
                    </>
                  ) : (
                    <>
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      {tFace('camera.open')}
                    </>
                  )}
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={stopCamera} disabled={busy}>
                  <CameraOff className="h-4 w-4" aria-hidden="true" />
                  {tFace('camera.stop')}
                </Button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {today.is_day_off ? null : !canClockIn && !canClockOut ? (
                <Badge variant="success" className="gap-1.5 px-3 py-1.5 text-xs">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('clock.readiness.completedNotice')}
                </Badge>
              ) : canClockIn ? (
                <Button
                  type="button"
                  onClick={() => {
                    void handleClock('in')
                  }}
                  disabled={!faceEnrolled || !faceReady || !locationReady || busy}
                >
                  {busy && clockInMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  )}
                  {t('common.clockIn')}
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => {
                    void handleClock('out')
                  }}
                  disabled={!faceEnrolled || !faceReady || !locationReady || busy}
                >
                  {busy && clockOutMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Clock3 className="h-4 w-4" aria-hidden="true" />
                  )}
                  {t('common.clockOut')}
                </Button>
              )}
            </div>
          </div>

          {feedbackText ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-md border border-success/40 bg-success/10 px-3 py-2.5 text-sm text-foreground"
            >
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <span>{feedbackText}</span>
            </div>
          ) : null}

          {!today.is_day_off && (canClockIn || canClockOut) ? (
            !faceEnrolled ? (
              <p className="text-sm text-muted-foreground">
                {t('clock.readiness.blockedEnroll')}
              </p>
            ) : !locationReady && geo.status === 'ready' ? (
              <p className="text-sm text-muted-foreground">
                <Trans
                  t={t}
                  i18nKey="clock.geo.moveCloser"
                  values={{ option: t('clock.geo.enableBypass') }}
                  components={{ option: <span className="font-medium text-foreground" /> }}
                />
              </p>
            ) : !locationReady ? (
              <p className="text-sm text-muted-foreground">{t('clock.readiness.blockedGeo')}</p>
            ) : !isCameraActive ? (
              <p className="text-sm text-muted-foreground">
                {t('clock.readiness.blockedCamera')}
              </p>
            ) : !faceReady ? (
              <p className="text-sm text-muted-foreground">{t('clock.readiness.blockedFace')}</p>
            ) : null
          ) : null}
          {locationReady && demoBypassGeofence && !withinGeofence ? (
            <p className="text-sm text-muted-foreground">
              {t('clock.geo.bypassActive', { branch: today.branch.name })}
            </p>
          ) : null}
        </div>
      </CardContent>
    </Card>
  )
}
