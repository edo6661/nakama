import 'i18next'

import type assets from './locales/en/assets.json'
import type attendance from './locales/en/attendance.json'
import type audit from './locales/en/audit.json'
import type auth from './locales/en/auth.json'
import type careers from './locales/en/careers.json'
import type chatbot from './locales/en/chatbot.json'
import type common from './locales/en/common.json'
import type companySettings from './locales/en/companySettings.json'
import type dashboard from './locales/en/dashboard.json'
import type employees from './locales/en/employees.json'
import type errors from './locales/en/errors.json'
import type face from './locales/en/face.json'
import type kpi from './locales/en/kpi.json'
import type landing from './locales/en/landing.json'
import type leave from './locales/en/leave.json'
import type masterData from './locales/en/masterData.json'
import type notifications from './locales/en/notifications.json'
import type offboarding from './locales/en/offboarding.json'
import type payroll from './locales/en/payroll.json'
import type recruitment from './locales/en/recruitment.json'
import type shell from './locales/en/shell.json'
import type superadmin from './locales/en/superadmin.json'
import type validation from './locales/en/validation.json'
import type verify from './locales/en/verify.json'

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
      employees: typeof employees
      face: typeof face
      attendance: typeof attendance
      leave: typeof leave
      kpi: typeof kpi
      payroll: typeof payroll
      recruitment: typeof recruitment
      careers: typeof careers
      masterData: typeof masterData
      companySettings: typeof companySettings
      audit: typeof audit
      superadmin: typeof superadmin
      chatbot: typeof chatbot
      landing: typeof landing
      verify: typeof verify
      offboarding: typeof offboarding
      assets: typeof assets
    }
  }
}
