import { toast, type ExternalToast } from 'sonner'

import i18n from '@/i18n'
import { getApiErrorMessage } from '@/i18n/errors'

export type NotifyParams = Record<string, string | number | boolean>

export interface NotifyOptions extends Omit<ExternalToast, 'description'> {
  description?: string
  values?: NotifyParams
  descriptionValues?: NotifyParams
  error?: unknown
}

function translateRuntimeKey(key: string, values?: NotifyParams): string {
  return i18n.t(key, { defaultValue: key, ...values })
}

function translateKeyOrCodeOrLiteral(
  keyOrCodeOrText: string,
  values?: NotifyParams,
): string {
  if (i18n.exists(keyOrCodeOrText)) {
    return translateRuntimeKey(keyOrCodeOrText, values)
  }

  const codeKey = `errors:code.${keyOrCodeOrText}`
  if (i18n.exists(codeKey)) {
    return translateRuntimeKey(codeKey, values)
  }

  const errorsKey = `errors:${keyOrCodeOrText}`
  if (i18n.exists(errorsKey)) {
    return translateRuntimeKey(errorsKey, values)
  }

  return keyOrCodeOrText
}

function splitOptions(options?: NotifyOptions | NotifyParams): {
  toastOptions: ExternalToast
  values?: NotifyParams
  descriptionKey?: string
  descriptionValues?: NotifyParams
  error?: unknown
} {
  if (!options) {
    return { toastOptions: {} }
  }

  const maybeNotifyOptions = options as NotifyOptions
  const toastOptions: ExternalToast = {}

  if ('duration' in maybeNotifyOptions && maybeNotifyOptions.duration !== undefined) {
    toastOptions.duration = maybeNotifyOptions.duration
  }
  if ('id' in maybeNotifyOptions && maybeNotifyOptions.id !== undefined) {
    toastOptions.id = maybeNotifyOptions.id
  }
  if ('dismissible' in maybeNotifyOptions && maybeNotifyOptions.dismissible !== undefined) {
    toastOptions.dismissible = maybeNotifyOptions.dismissible
  }
  if ('position' in maybeNotifyOptions && maybeNotifyOptions.position !== undefined) {
    toastOptions.position = maybeNotifyOptions.position
  }
  if ('action' in maybeNotifyOptions && maybeNotifyOptions.action !== undefined) {
    toastOptions.action = maybeNotifyOptions.action
  }
  if ('cancel' in maybeNotifyOptions && maybeNotifyOptions.cancel !== undefined) {
    toastOptions.cancel = maybeNotifyOptions.cancel
  }
  if ('onDismiss' in maybeNotifyOptions && maybeNotifyOptions.onDismiss !== undefined) {
    toastOptions.onDismiss = maybeNotifyOptions.onDismiss
  }
  if ('onAutoClose' in maybeNotifyOptions && maybeNotifyOptions.onAutoClose !== undefined) {
    toastOptions.onAutoClose = maybeNotifyOptions.onAutoClose
  }

  if (maybeNotifyOptions.values !== undefined) {
    return {
      toastOptions,
      values: maybeNotifyOptions.values,
      descriptionKey: maybeNotifyOptions.description,
      descriptionValues: maybeNotifyOptions.descriptionValues,
      error: maybeNotifyOptions.error,
    }
  }

  // also allow flat interpolation params like notify.error('validation:minLength', { min: 5 })
  const reservedKeys = new Set([
    'description',
    'descriptionValues',
    'error',
    'values',
    'duration',
    'id',
    'dismissible',
    'position',
    'action',
    'cancel',
    'onDismiss',
    'onAutoClose',
    'className',
    'classNames',
    'style',
    'unstyled',
    'closeButton',
    'richColors',
    'invert',
    'icon',
    'testId',
  ])

  const flatValues: NotifyParams = {}
  for (const [key, value] of Object.entries(options)) {
    if (
      !reservedKeys.has(key) &&
      (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    ) {
      flatValues[key] = value
    }
  }

  return {
    toastOptions,
    values: Object.keys(flatValues).length > 0 ? flatValues : undefined,
    descriptionKey: maybeNotifyOptions.description,
    descriptionValues: maybeNotifyOptions.descriptionValues,
    error: maybeNotifyOptions.error,
  }
}

function buildToastArgs(
  keyOrCodeOrText: string,
  options?: NotifyOptions | NotifyParams,
): { title: string; toastOptions: ExternalToast } {
  const { toastOptions, values, descriptionKey, descriptionValues, error } =
    splitOptions(options)

  const title = translateKeyOrCodeOrLiteral(keyOrCodeOrText, values)

  if (error !== undefined) {
    toastOptions.description = getApiErrorMessage(error, {
      fallback: descriptionKey
        ? translateKeyOrCodeOrLiteral(descriptionKey, descriptionValues)
        : undefined,
    })
  } else if (descriptionKey !== undefined) {
    toastOptions.description = translateKeyOrCodeOrLiteral(
      descriptionKey,
      descriptionValues ?? values,
    )
  }

  return { title, toastOptions }
}

export const notify = {
  success(keyOrText: string, options?: NotifyOptions | NotifyParams): string | number {
    const { title, toastOptions } = buildToastArgs(keyOrText, options)
    return toast.success(title, toastOptions)
  },

  error(
    keyOrCodeOrError: unknown,
    options?: NotifyOptions | NotifyParams,
  ): string | number {
    if (typeof keyOrCodeOrError !== 'string') {
      const message = getApiErrorMessage(keyOrCodeOrError)
      const { toastOptions } = buildToastArgs(message, options)
      return toast.error(message, toastOptions)
    }

    const { title, toastOptions } = buildToastArgs(keyOrCodeOrError, options)
    return toast.error(title, toastOptions)
  },

  info(keyOrText: string, options?: NotifyOptions | NotifyParams): string | number {
    const { title, toastOptions } = buildToastArgs(keyOrText, options)
    return toast.info(title, toastOptions)
  },

  warning(keyOrText: string, options?: NotifyOptions | NotifyParams): string | number {
    const { title, toastOptions } = buildToastArgs(keyOrText, options)
    return toast.warning(title, toastOptions)
  },
}
