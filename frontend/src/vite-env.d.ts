/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string
  readonly VITE_AI_MAX_INPUT_CHARS?: string
  readonly VITE_AI_MAX_HISTORY_MESSAGES?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

