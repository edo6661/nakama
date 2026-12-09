export const DEFAULT_I18N_NAMESPACE = 'common' as const

// active namespaces present under src/i18n/locales/{en,id}/
export const ACTIVE_I18N_NAMESPACES = [
  'common',
  'errors',
  'validation',
  'shell',
  'auth',
  'notifications',
  'dashboard',
  'employees',
  'face',
  'attendance',
  'leave',
  'kpi',
  'payroll',
  'recruitment',
  'careers',
  'masterData',
  'companySettings',
  'audit',
  'superadmin',
  'chatbot',
  'landing',
  'verify',
  'offboarding',
  'assets',
] as const

// central registry of all namespaces planned across i18n scopes; each file is added in its own scope
export const PLANNED_I18N_NAMESPACES = [
  'common',
  'errors',
  'validation',
  'shell',
  'auth',
  'notifications',
  'dashboard',
  'employees',
  'face',
  'attendance',
  'leave',
  'kpi',
  'payroll',
  'recruitment',
  'careers',
  'masterData',
  'companySettings',
  'audit',
  'superadmin',
  'chatbot',
  'landing',
  'verify',
  'offboarding',
  'assets',
] as const

export type ActiveI18nNamespace = (typeof ACTIVE_I18N_NAMESPACES)[number]
export type PlannedI18nNamespace = (typeof PLANNED_I18N_NAMESPACES)[number]
