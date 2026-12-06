import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  Maximize2,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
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
import type { FaceEnrollmentPayload } from '@/features/employees/types/employee.types'
import { getApiErrorMessage } from '@/lib/api'
import {
  captureCompressedJpeg,
  detectSingleFaceAndExtract,
  loadFaceModels,
  type FaceExtractionResult,
} from '@/lib/faceApi'
import { cn } from '@/lib/utils'

export interface FaceEnrollmentWidgetProps {
  isEnrolled: boolean
  currentPhotoUrl?: string | null
  employeeName?: string
  isSubmitting: boolean
  onEnroll: (payload: FaceEnrollmentPayload) => Promise<unknown>
  onDelete?: () => Promise<unknown>
  isDeleting?: boolean
  readOnly?: boolean
  readOnlyMessage?: string
  title?: string
  description?: string
}

const DETECTION_INTERVAL_MS = 350

export function FaceEnrollmentWidget({
  isEnrolled,
  currentPhotoUrl,
  employeeName,
  isSubmitting,
  onEnroll,
  onDelete,
  isDeleting = false,
  readOnly = false,
  readOnlyMessage,
  title = 'Face Biometric Enrollment',
  description = 'Capture a clear, front-facing webcam photo. Exactly one face must be visible to extract your biometric vector.',
}: FaceEnrollmentWidgetProps) {
  const captureSectionRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const detectionTimeoutRef = useRef<number | null>(null)
  const isMountedRef = useRef(true)

  const [isCameraActive, setIsCameraActive] = useState(false)
  const [isLoadingModels, setIsLoadingModels] = useState(false)
  const [isStartingCamera, setIsStartingCamera] = useState(false)
  const [isCapturing, setIsCapturing] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [detection, setDetection] = useState<FaceExtractionResult>({
    status: 'NO_FACE',
    faceCount: 0,
  })

  const clearOverlayCanvas = useCallback(() => {
    const canvas = overlayCanvasRef.current
    if (!canvas) {
      return
    }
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
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      stopCamera()
    }
  }, [stopCamera])

  const drawBoundingBox = useCallback((result: FaceExtractionResult) => {
    const video = videoRef.current
    const canvas = overlayCanvasRef.current
    if (!video || !canvas) {
      return
    }

    if (video.videoWidth > 0 && video.videoHeight > 0) {
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
      }
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }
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

    if (result.status !== 'OK' || !result.box) {
      return
    }

    const { x, y, width, height } = result.box
    const strokeColor = rootStyle.getPropertyValue('--success').trim() || 'currentColor'

    ctx.strokeStyle = strokeColor
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.roundRect(x, y, width, height, 8)
    ctx.stroke()
  }, [])

  useEffect(() => {
    if (!isCameraActive) {
      return
    }

    let cancelled = false

    const runDetectionLoop = async () => {
      if (cancelled || !isMountedRef.current) {
        return
      }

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
            const message =
              err instanceof Error ? err.message : 'Face detection failed unexpectedly.'
            setCameraError(message)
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
    if (readOnly) {
      return
    }
    setCameraError(null)
    setIsStartingCamera(true)
    setIsLoadingModels(true)

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Webcam capture is not supported by this browser or requires HTTPS.')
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
          if (isMountedRef.current) {
            setIsLoadingModels(false)
          }
        }),
      ])

      if (!isMountedRef.current) {
        for (const track of stream.getTracks()) {
          track.stop()
        }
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
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to access webcam or load face recognition models.'
      setCameraError(message)
    } finally {
      if (isMountedRef.current) {
        setIsLoadingModels(false)
        setIsStartingCamera(false)
      }
    }
  }

  const handleRegisterFace = async () => {
    const video = videoRef.current
    if (!video || !isCameraActive || detection.status !== 'OK' || isCapturing || isSubmitting) {
      return
    }

    setCameraError(null)
    setIsCapturing(true)
    try {
      // re-run single-face extraction right before upload so frame and vector stay synchronized
      const latest = await detectSingleFaceAndExtract(video)
      setDetection(latest)
      drawBoundingBox(latest)

      if (latest.status !== 'OK' || !latest.descriptor) {
        setCameraError(
          latest.status === 'MULTIPLE_FACES'
            ? 'Multiple faces detected at capture time. Ensure only one person is in frame.'
            : 'No face detected at capture time. Hold still and face the camera directly.',
        )
        return
      }

      const photoBlob = await captureCompressedJpeg(video, 0.8)
      await onEnroll({
        photo: photoBlob,
        descriptor: latest.descriptor,
      })

      stopCamera()
    } catch (err) {
      if (err instanceof Error && err.message && !cameraError) {
        setCameraError(err.message)
      }
    } finally {
      if (isMountedRef.current) {
        setIsCapturing(false)
      }
    }
  }

  const handleReplacePhoto = () => {
    captureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (!isCameraActive && !isStartingCamera) {
      void handleStartCamera()
    }
  }

  // always mirror the native dialog state; an early return would desync it after escape
  const handleDeleteDialogChange = (open: boolean) => {
    setDeleteDialogOpen(open)
    if (!open) {
      setDeleteError(null)
    }
  }

  const handleConfirmDelete = async () => {
    if (!onDelete || isDeleting) {
      return
    }
    setDeleteError(null)
    try {
      await onDelete()
      setDeleteDialogOpen(false)
    } catch (err) {
      setDeleteError(getApiErrorMessage(err, 'Unable to delete the master face photo.'))
    }
  }

  const busy = isSubmitting || isCapturing || isDeleting
  const canEnroll = isCameraActive && detection.status === 'OK' && Boolean(detection.descriptor) && !busy
  const canReplacePhoto = !readOnly && isEnrolled
  const canDeletePhoto = canReplacePhoto && Boolean(onDelete)
  const subjectName = employeeName ?? 'This employee'

  const statusMeta =
    detection.status === 'OK'
      ? {
          variant: 'success' as const,
          label: '1 face detected — Ready to capture',
          icon: CheckCircle2,
        }
      : detection.status === 'MULTIPLE_FACES'
        ? {
            variant: 'destructive' as const,
            label: `Multiple faces detected (${detection.faceCount}) — Only 1 person allowed`,
            icon: Users,
          }
        : {
            variant: 'secondary' as const,
            label: 'No face detected',
            icon: ScanFace,
          }

  const StatusIcon = statusMeta.icon

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ScanFace className="h-5 w-5 text-primary" aria-hidden="true" />
              {title}
            </CardTitle>
            <CardDescription className="mt-1">{description}</CardDescription>
          </div>
          <Badge variant={isEnrolled ? 'success' : 'secondary'}>
            {isEnrolled ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Face Enrolled
              </>
            ) : (
              'Not Enrolled'
            )}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="grid gap-6 lg:grid-cols-12">
        {/* current master photo panel */}
        <div className="flex flex-col gap-3 lg:col-span-4">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Current Master Photo
          </p>
          <div className="flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40">
            {currentPhotoUrl ? (
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                aria-label="Enlarge master photo"
                className="group relative h-full w-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
              >
                <img
                  src={currentPhotoUrl}
                  alt={employeeName ? `${employeeName} master biometric photo` : 'Enrolled face photo'}
                  className="h-full w-full object-cover"
                />
                <span className="absolute right-2 bottom-2 inline-flex h-7 w-7 items-center justify-center rounded-md bg-background/80 text-foreground opacity-0 shadow-xs backdrop-blur-xs transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </button>
            ) : (
              <div className="flex flex-col items-center gap-2 px-4 text-center text-muted-foreground">
                <ScanFace className="h-10 w-10 opacity-50" aria-hidden="true" />
                {isEnrolled ? (
                  <p className="text-xs">
                    Face vector is stored, but photo preview URL is unavailable.
                  </p>
                ) : (
                  <>
                    <p className="text-sm font-medium text-foreground">Not enrolled yet</p>
                    <p className="text-xs">No biometric master photo registered yet.</p>
                  </>
                )}
              </div>
            )}
          </div>
          {canReplacePhoto ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleReplacePhoto}
                disabled={busy || isStartingCamera}
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Replace Photo
              </Button>
              {canDeletePhoto ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => handleDeleteDialogChange(true)}
                  disabled={busy}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Delete Photo
                </Button>
              ) : null}
            </div>
          ) : null}
          <p className="text-xs leading-relaxed text-muted-foreground">
            Face descriptors are extracted locally in your browser with TensorFlow.js before
            uploading a compressed JPEG template.
          </p>
        </div>

        {/* interactive webcam capture panel */}
        <div ref={captureSectionRef} className="flex scroll-mt-24 flex-col gap-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {isEnrolled ? 'Replace Master Photo' : 'Register New Biometric'}
              </p>
              {canReplacePhoto ? (
                <p className="text-xs text-muted-foreground">
                  Capture a new photo to replace the current master face.
                </p>
              ) : null}
            </div>
            {isCameraActive ? (
              <Badge variant={statusMeta.variant} aria-live="polite">
                <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                {statusMeta.label}
              </Badge>
            ) : null}
          </div>

          {readOnly ? (
            <div className="flex min-h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/25 p-6 text-center">
              <ShieldCheck className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm font-medium text-foreground">Read-Only Biometric View</p>
              <p className="max-w-md text-xs text-muted-foreground">
                {readOnlyMessage ??
                  'Only HC or the employee on their personal profile page can enroll or replace biometric face templates.'}
              </p>
            </div>
          ) : (
            <>
              <div className="relative aspect-4/3 w-full overflow-hidden rounded-lg border border-border bg-muted/30">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={cn(
                    'h-full w-full object-cover',
                    !isCameraActive && 'hidden',
                  )}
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
                      <Camera className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div className="max-w-sm space-y-1">
                      <p className="text-sm font-semibold text-foreground">
                        {isLoadingModels
                          ? 'Loading face detection models...'
                          : 'Webcam ready for enrollment'}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Position your face in even lighting with no obstructions or other people in
                        frame.
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>

              {cameraError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5 text-xs text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{cameraError}</span>
                </div>
              ) : null}

              {isCameraActive && detection.status === 'NO_FACE' && detection.debug ? (
                <p className="rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-[11px] leading-relaxed text-muted-foreground">
                  Detector debug: {detection.debug}
                </p>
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
                      disabled={isStartingCamera || busy}
                    >
                      {isStartingCamera ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          {isLoadingModels ? 'Loading Models...' : 'Starting Camera...'}
                        </>
                      ) : (
                        <>
                          <Camera className="h-4 w-4" aria-hidden="true" />
                          Open Camera
                        </>
                      )}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={stopCamera}
                      disabled={busy}
                    >
                      <CameraOff className="h-4 w-4" aria-hidden="true" />
                      Stop Camera
                    </Button>
                  )}
                </div>

                <Button
                  type="button"
                  onClick={() => {
                    void handleRegisterFace()
                  }}
                  disabled={!canEnroll}
                >
                  {isSubmitting || isCapturing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      {isEnrolled ? 'Replacing Face...' : 'Registering Face...'}
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {isEnrolled ? 'Replace Face' : 'Register Face'}
                    </>
                  )}
                </Button>
              </div>
            </>
          )}
        </div>
      </CardContent>

      {currentPhotoUrl ? (
        <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Current Master Photo</DialogTitle>
              <DialogDescription>
                {employeeName
                  ? `Biometric reference photo for ${employeeName}.`
                  : 'Biometric reference photo used for attendance face matching.'}
              </DialogDescription>
            </DialogHeader>
            <div className="overflow-hidden rounded-lg border border-border bg-muted/40">
              <img
                src={currentPhotoUrl}
                alt={employeeName ? `${employeeName} master biometric photo` : 'Enrolled face photo'}
                className="max-h-[70vh] w-full object-contain"
              />
            </div>
          </DialogContent>
        </Dialog>
      ) : null}

      {canDeletePhoto ? (
        <Dialog open={deleteDialogOpen} onOpenChange={handleDeleteDialogChange}>
          <DialogContent
            closeOnOutsideClick={!isDeleting}
            showCloseButton={!isDeleting}
            onCancel={(e) => {
              if (isDeleting) {
                e.preventDefault()
              }
            }}
            className="max-w-md"
          >
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                Delete Master Face Photo
              </DialogTitle>
              <DialogDescription>
                This removes the master face photo and biometric template.{' '}
                <span className="font-semibold text-foreground">{subjectName}</span> will not be
                able to clock in until a new face is registered.
              </DialogDescription>
            </DialogHeader>

            {deleteError ? (
              <InlineAlert title="Delete failed">{deleteError}</InlineAlert>
            ) : null}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={isDeleting}
                onClick={() => handleDeleteDialogChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={isDeleting}
                onClick={() => {
                  void handleConfirmDelete()
                }}
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    Delete Photo
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </Card>
  )
}
