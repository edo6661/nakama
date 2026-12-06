import { AxiosError } from 'axios'
import type { ParseKeys, TFunction } from 'i18next'

import { getApiErrorMessage } from '@/i18n/errors'
import { ApiRequestError } from '@/lib/apiError'
import { FaceApiError, type FaceApiErrorCode } from '@/lib/faceApi'

export type FaceErrorKey = Extract<ParseKeys<'face'>, `errors.${string}`>

// keys / raw causes (not strings) are stored in ui state so a language switch re-renders the message
export type FaceErrorState = { key: FaceErrorKey } | { api: unknown } | { raw: string }

const FACE_API_ERROR_KEYS: Record<FaceApiErrorCode, FaceErrorKey> = {
  MODELS_NOT_READY: 'errors.modelsNotReady',
  WEBCAM_UNSUPPORTED: 'errors.unsupported',
  VIDEO_NOT_READY: 'errors.videoNotReady',
  CANVAS_UNAVAILABLE: 'errors.canvasUnavailable',
  ENCODE_FAILED: 'errors.encodeFailed',
}

// getUserMedia rejects with dom exceptions whose names are stable across browsers
const MEDIA_ERROR_KEYS: Record<string, FaceErrorKey> = {
  NotAllowedError: 'errors.permissionDenied',
  SecurityError: 'errors.permissionDenied',
  NotFoundError: 'errors.noCamera',
  DevicesNotFoundError: 'errors.noCamera',
  OverconstrainedError: 'errors.noCamera',
  NotReadableError: 'errors.cameraBusy',
  TrackStartError: 'errors.cameraBusy',
  AbortError: 'errors.cameraBusy',
}

export function toFaceErrorState(err: unknown, fallbackKey: FaceErrorKey): FaceErrorState {
  if (err instanceof FaceApiError) {
    return { key: FACE_API_ERROR_KEYS[err.code] }
  }

  if (err instanceof ApiRequestError || err instanceof AxiosError) {
    return { api: err }
  }

  if (err instanceof Error) {
    const mediaKey = MEDIA_ERROR_KEYS[err.name]
    if (mediaKey) {
      return { key: mediaKey }
    }
    if (err.message) {
      return { raw: err.message }
    }
  }

  return { key: fallbackKey }
}

export function translateFaceError(t: TFunction<'face'>, state: FaceErrorState): string {
  if ('key' in state) {
    return t(state.key)
  }
  if ('api' in state) {
    return getApiErrorMessage(state.api)
  }
  return state.raw
}
