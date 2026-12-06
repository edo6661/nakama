import i18n from 'i18next'
import resourcesToBackend from 'i18next-resources-to-backend'
import { initReactI18next } from 'react-i18next'

import { ACTIVE_I18N_NAMESPACES, DEFAULT_I18N_NAMESPACE } from '@/i18n/namespaces'

export const SUPPORTED_LANGUAGES = ['en', 'id'] as const
export type AppLanguage = (typeof SUPPORTED_LANGUAGES)[number]

export const DEFAULT_LANGUAGE: AppLanguage = 'en'
export const LANG_STORAGE_KEY = 'nakama.lang'

// vite splits each locale json file into an async chunk loaded on demand
const localeModules = import.meta.glob<{ default: Record<string, unknown> }>(
  './locales/*/*.json',
)

export function isSupportedLanguage(value: string | null | undefined): value is AppLanguage {
  return value === 'en' || value === 'id'
}

export function readStoredLanguage(): AppLanguage {
  if (typeof window === 'undefined') {
    return DEFAULT_LANGUAGE
  }
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY)
    if (isSupportedLanguage(raw)) {
      return raw
    }
  } catch {
    // storage may be unavailable in restricted or private browser modes
  }
  return DEFAULT_LANGUAGE
}

export function persistLanguage(language: AppLanguage): void {
  if (typeof window === 'undefined') {
    return
  }
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, language)
  } catch {
    // ignore persistence failures when storage is blocked
  }
}

export function applyDocumentLanguage(language: AppLanguage): void {
  if (typeof document === 'undefined') {
    return
  }
  document.documentElement.lang = language
}

export function getActiveLanguage(): AppLanguage {
  const current = i18n.resolvedLanguage ?? i18n.language
  return isSupportedLanguage(current) ? current : DEFAULT_LANGUAGE
}

export async function changeAppLanguage(language: AppLanguage): Promise<void> {
  if (!isSupportedLanguage(language)) {
    return
  }
  await i18n.changeLanguage(language)
  persistLanguage(language)
  applyDocumentLanguage(language)
}

const initialLanguage = readStoredLanguage()
applyDocumentLanguage(initialLanguage)

i18n.on('languageChanged', (lng) => {
  if (isSupportedLanguage(lng)) {
    applyDocumentLanguage(lng)
  }
})

export const i18nReady: Promise<void> = i18n
  .use(
    resourcesToBackend((language: string, namespace: string) => {
      const loader = localeModules[`./locales/${language}/${namespace}.json`]
      if (!loader) {
        return Promise.reject(new Error(`Missing i18n resource: ${language}/${namespace}`))
      }
      return loader().then((mod) => mod.default)
    }),
  )
  .use(initReactI18next)
  .init({
    lng: initialLanguage,
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    defaultNS: DEFAULT_I18N_NAMESPACE,
    ns: [...ACTIVE_I18N_NAMESPACES],
    interpolation: {
      escapeValue: false,
    },
    returnNull: false,
    react: {
      useSuspense: true,
    },
  })
  .then(() => undefined)

export default i18n
