import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import '@/i18n'
import { configureZodI18n } from '@/i18n/zod'
import { App } from '@/App'
import { AppProviders } from '@/app/providers'
import { I18nGate } from '@/i18n/I18nGate'
import '@/styles/globals.css'

configureZodI18n()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nGate>
      <AppProviders>
        <App />
      </AppProviders>
    </I18nGate>
  </StrictMode>,
)
