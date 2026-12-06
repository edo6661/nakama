import 'i18next'

import type auth from './locales/en/auth.json'
import type common from './locales/en/common.json'
import type dashboard from './locales/en/dashboard.json'
import type errors from './locales/en/errors.json'
import type notifications from './locales/en/notifications.json'
import type shell from './locales/en/shell.json'
import type validation from './locales/en/validation.json'

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'common'
    returnNull: false
    resources: {
      common: typeof common
      errors: typeof errors
      validation: typeof validation
      shell: typeof shell
      auth: typeof auth
      notifications: typeof notifications
      dashboard: typeof dashboard
    }
  }
}
