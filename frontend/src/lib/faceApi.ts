import * as faceapi from '@vladmandic/face-api'

const MODEL_URI = '/models'

export interface FaceBoundingBox {
  x: number
  y: number
  width: number
  height: number
}

export type FaceDetectionStatus = 'NO_FACE' | 'MULTIPLE_FACES' | 'OK'

export interface FaceExtractionResult {
  status: FaceDetectionStatus
  descriptor?: number[]
  box?: FaceBoundingBox
  boxes?: FaceBoundingBox[]
  faceCount: number
}

let modelsPromise: Promise<void> | null = null
let modelsLoaded = false

// singleton loader prevents duplicate model fetches across components and scopes
export async function loadFaceModels(): Promise<void> {
  if (modelsLoaded) {
    return
  }

  if (!modelsPromise) {
    modelsPromise = Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URI),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URI),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URI),
    ])
      .then(() => {
        modelsLoaded = true
      })
      .catch((err: unknown) => {
        modelsPromise = null
        throw err
      })
  }

  return modelsPromise
}

export function areFaceModelsLoaded(): boolean {
  return modelsLoaded
}

// enforces strict single-face presence before extracting 128-d face descriptor
export async function detectSingleFaceAndExtract(
  input: HTMLVideoElement | HTMLCanvasElement | HTMLImageElement,
): Promise<FaceExtractionResult> {
  await loadFaceModels()

  const detectorOptions = new faceapi.TinyFaceDetectorOptions({
    inputSize: 320,
    scoreThreshold: 0.5,
  })

  const detections = await faceapi
    .detectAllFaces(input, detectorOptions)
    .withFaceLandmarks(true)
    .withFaceDescriptors()

  if (detections.length === 0) {
    return { status: 'NO_FACE', faceCount: 0 }
  }

  if (detections.length > 1) {
    return {
      status: 'MULTIPLE_FACES',
      faceCount: detections.length,
      boxes: detections.map((item) => ({
        x: item.detection.box.x,
        y: item.detection.box.y,
        width: item.detection.box.width,
        height: item.detection.box.height,
      })),
    }
  }

  const single = detections[0]
  const rawBox = single.detection.box

  return {
    status: 'OK',
    faceCount: 1,
    descriptor: Array.from(single.descriptor),
    box: {
      x: rawBox.x,
      y: rawBox.y,
      width: rawBox.width,
      height: rawBox.height,
    },
  }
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
    throw new Error('Webcam video stream is not ready yet.')
  }

  const scale = sourceWidth > maxWidth ? maxWidth / sourceWidth : 1
  const targetWidth = Math.round(sourceWidth * scale)
  const targetHeight = Math.round(sourceHeight * scale)

  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('Unable to initialize canvas context for frame capture.')
  }

  ctx.drawImage(videoElement, 0, 0, targetWidth, targetHeight)

  const clampedQuality = Math.min(1, Math.max(0.1, quality))

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode captured frame as JPEG.'))
          return
        }
        resolve(blob)
      },
      'image/jpeg',
      clampedQuality,
    )
  })
}
