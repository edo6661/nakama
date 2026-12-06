import * as faceapi from '@vladmandic/face-api'

const MODEL_URI = '/models'

export interface FaceBoundingBox {
  x: number
  y: number
  width: number
  height: number
}

// typed code lets the ui translate at render time; message stays english for logs
export type FaceApiErrorCode =
  | 'MODELS_NOT_READY'
  | 'WEBCAM_UNSUPPORTED'
  | 'VIDEO_NOT_READY'
  | 'CANVAS_UNAVAILABLE'
  | 'ENCODE_FAILED'

export class FaceApiError extends Error {
  readonly code: FaceApiErrorCode

  constructor(code: FaceApiErrorCode, message: string) {
    super(message)
    this.name = 'FaceApiError'
    this.code = code
  }
}

export type FaceDetectionStatus = 'NO_FACE' | 'MULTIPLE_FACES' | 'OK'

export interface FaceExtractionResult {
  status: FaceDetectionStatus
  descriptor?: number[]
  box?: FaceBoundingBox
  boxes?: FaceBoundingBox[]
  faceCount: number
  /** short diagnostic for UI when detection keeps returning empty */
  debug?: string
}

let modelsPromise: Promise<void> | null = null
let modelsLoaded = false
let backendReady = false

type TfRuntime = {
  setBackend: (backendName: string) => Promise<boolean>
  ready: () => Promise<void>
  getBackend: () => string
}

function getTfRuntime(): TfRuntime {
  // @vladmandic/face-api bundles tfjs but typings omit runtime backend helpers
  return faceapi.tf as unknown as TfRuntime
}

async function ensureTfBackend(): Promise<void> {
  if (backendReady) {
    return
  }

  const tf = getTfRuntime()

  // webgl first for speed; cpu fallback keeps enrollment usable on locked-down gpus
  try {
    await tf.setBackend('webgl')
    await tf.ready()
  } catch {
    await tf.setBackend('cpu')
    await tf.ready()
  }

  backendReady = true
}

// singleton loader prevents duplicate model fetches across components and scopes
export async function loadFaceModels(): Promise<void> {
  if (modelsLoaded) {
    return
  }

  if (!modelsPromise) {
    modelsPromise = (async () => {
      await ensureTfBackend()
      await Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URI),
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URI),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URI),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URI),
      ])

      if (
        !faceapi.nets.ssdMobilenetv1.isLoaded ||
        !faceapi.nets.faceLandmark68TinyNet.isLoaded ||
        !faceapi.nets.faceRecognitionNet.isLoaded
      ) {
        throw new FaceApiError(
          'MODELS_NOT_READY',
          'Face models finished loading but one or more nets are not ready.',
        )
      }

      modelsLoaded = true
    })().catch((err: unknown) => {
      modelsPromise = null
      modelsLoaded = false
      throw err
    })
  }

  return modelsPromise
}

export function areFaceModelsLoaded(): boolean {
  return modelsLoaded
}

function getMediaSize(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
): { width: number; height: number } | null {
  if (input instanceof HTMLVideoElement) {
    if (!input.videoWidth || !input.videoHeight) {
      return null
    }
    return { width: input.videoWidth, height: input.videoHeight }
  }
  if (input instanceof HTMLImageElement) {
    if (!input.naturalWidth || !input.naturalHeight) {
      return null
    }
    return { width: input.naturalWidth, height: input.naturalHeight }
  }
  if (!input.width || !input.height) {
    return null
  }
  return { width: input.width, height: input.height }
}

function snapshotToCanvas(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
  maxWidth = 640,
): HTMLCanvasElement | null {
  const size = getMediaSize(input)
  if (!size) {
    return null
  }

  const scale = size.width > maxWidth ? maxWidth / size.width : 1
  const width = Math.max(1, Math.round(size.width * scale))
  const height = Math.max(1, Math.round(size.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return null
  }

  ctx.drawImage(input, 0, 0, width, height)
  return canvas
}

function brightenCanvasInPlace(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    return
  }

  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = image.data
  let totalLuma = 0
  const pixelCount = canvas.width * canvas.height

  for (let i = 0; i < data.length; i += 4) {
    totalLuma += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
  }

  const avgLuma = totalLuma / Math.max(1, pixelCount)
  if (avgLuma >= 120) {
    return
  }

  const gain = Math.min(2.4, 150 / Math.max(avgLuma, 1))
  const lift = avgLuma < 80 ? 24 : 12

  for (let i = 0; i < data.length; i += 4) {
    data[i] = Math.min(255, data[i] * gain + lift)
    data[i + 1] = Math.min(255, data[i + 1] * gain + lift)
    data[i + 2] = Math.min(255, data[i + 2] * gain + lift)
  }

  ctx.putImageData(image, 0, 0)
}

function scaleBox(
  box: FaceBoundingBox,
  from: { width: number; height: number },
  to: { width: number; height: number },
): FaceBoundingBox {
  return {
    x: (box.x / from.width) * to.width,
    y: (box.y / from.height) * to.height,
    width: (box.width / from.width) * to.width,
    height: (box.height / from.height) * to.height,
  }
}

function boxesFromDetections(
  detections: ReadonlyArray<{ box: { x: number; y: number; width: number; height: number } }>,
): FaceBoundingBox[] {
  return detections.map((item) => ({
    x: item.box.x,
    y: item.box.y,
    width: item.box.width,
    height: item.box.height,
  }))
}

async function detectBoxes(
  canvas: HTMLCanvasElement,
): Promise<{ boxes: FaceBoundingBox[]; engine: string }> {
  const ssdStrict = await faceapi.detectAllFaces(
    canvas,
    new faceapi.SsdMobilenetv1Options({ minConfidence: 0.15 }),
  )
  if (ssdStrict.length > 0) {
    return { boxes: boxesFromDetections(ssdStrict), engine: 'ssd@0.15' }
  }

  const ssdLoose = await faceapi.detectAllFaces(
    canvas,
    new faceapi.SsdMobilenetv1Options({ minConfidence: 0.05 }),
  )
  if (ssdLoose.length > 0) {
    return { boxes: boxesFromDetections(ssdLoose), engine: 'ssd@0.05' }
  }

  const tiny = await faceapi.detectAllFaces(
    canvas,
    new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.1 }),
  )
  if (tiny.length > 0) {
    return { boxes: boxesFromDetections(tiny), engine: 'tiny@0.1' }
  }

  return { boxes: [], engine: 'none' }
}

// enforces strict single-face presence before extracting 128-d face descriptor
export async function detectSingleFaceAndExtract(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
): Promise<FaceExtractionResult> {
  await loadFaceModels()

  const inputSize = getMediaSize(input)
  if (!inputSize) {
    return { status: 'NO_FACE', faceCount: 0, debug: 'video not ready' }
  }

  const backend = getTfRuntime().getBackend()
  const attempts: Array<{ label: string; brighten: boolean }> = [
    { label: 'raw', brighten: false },
    { label: 'bright', brighten: true },
  ]

  let lastDebug = `backend=${backend}; ${inputSize.width}x${inputSize.height}`

  for (const attempt of attempts) {
    const canvas = snapshotToCanvas(input)
    if (!canvas) {
      return { status: 'NO_FACE', faceCount: 0, debug: 'canvas snapshot failed' }
    }

    if (attempt.brighten) {
      brightenCanvasInPlace(canvas)
    }

    const { boxes, engine } = await detectBoxes(canvas)
    lastDebug = `backend=${backend}; ${attempt.label}; engine=${engine}; faces=${boxes.length}; frame=${inputSize.width}x${inputSize.height}`

    if (boxes.length === 0) {
      continue
    }

    const canvasSize = { width: canvas.width, height: canvas.height }

    if (boxes.length > 1) {
      return {
        status: 'MULTIPLE_FACES',
        faceCount: boxes.length,
        boxes: boxes.map((box) => scaleBox(box, canvasSize, inputSize)),
        debug: lastDebug,
      }
    }

    // re-run full descriptor pipeline on the same canvas now that a face is confirmed
    const full = await faceapi
      .detectAllFaces(canvas, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.05 }))
      .withFaceLandmarks(true)
      .withFaceDescriptors()

    let matched = full
    if (matched.length === 0) {
      matched = await faceapi
        .detectAllFaces(
          canvas,
          new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.1 }),
        )
        .withFaceLandmarks(true)
        .withFaceDescriptors()
    }

    if (matched.length === 0) {
      return {
        status: 'NO_FACE',
        faceCount: 0,
        debug: `${lastDebug}; descriptor-stage empty`,
      }
    }

    if (matched.length > 1) {
      return {
        status: 'MULTIPLE_FACES',
        faceCount: matched.length,
        boxes: matched.map((item) =>
          scaleBox(
            {
              x: item.detection.box.x,
              y: item.detection.box.y,
              width: item.detection.box.width,
              height: item.detection.box.height,
            },
            canvasSize,
            inputSize,
          ),
        ),
        debug: lastDebug,
      }
    }

    const single = matched[0]
    return {
      status: 'OK',
      faceCount: 1,
      descriptor: Array.from(single.descriptor),
      box: scaleBox(
        {
          x: single.detection.box.x,
          y: single.detection.box.y,
          width: single.detection.box.width,
          height: single.detection.box.height,
        },
        canvasSize,
        inputSize,
      ),
      debug: lastDebug,
    }
  }

  return { status: 'NO_FACE', faceCount: 0, debug: lastDebug }
}

// captures video frame to a scaled, compressed jpeg blob for r2 upload
export async function captureCompressedJpeg(
  videoElement: HTMLVideoElement,
  quality = 0.8,
  maxWidth = 720,
): Promise<Blob> {
  const sourceWidth = videoElement.videoWidth
  const sourceHeight = videoElement.videoHeight

  if (!sourceWidth || !sourceHeight) {
    throw new FaceApiError('VIDEO_NOT_READY', 'Webcam video stream is not ready yet.')
  }

  const scale = sourceWidth > maxWidth ? maxWidth / sourceWidth : 1
  const targetWidth = Math.round(sourceWidth * scale)
  const targetHeight = Math.round(sourceHeight * scale)

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new FaceApiError(
      'CANVAS_UNAVAILABLE',
      'Unable to initialize canvas context for frame capture.',
    )
  }

  ctx.drawImage(videoElement, 0, 0, targetWidth, targetHeight)

  const clampedQuality = Math.min(1, Math.max(0.1, quality))

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new FaceApiError('ENCODE_FAILED', 'Failed to encode captured frame as JPEG.'))
          return
        }
        resolve(blob)
      },
      'image/jpeg',
      clampedQuality,
    )
  })
}
