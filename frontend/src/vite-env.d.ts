/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_ORIGIN?: string
  readonly VITE_DEMO_MODE?: string
  readonly VITE_DEMO_PASSWORD?: string
  readonly VITE_DEMO_ADMIN_EMAIL?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}
