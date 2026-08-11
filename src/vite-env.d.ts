/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_NAVIGATE_API_URL?: string;
  readonly VITE_BUILD_VERSION?: string;
  readonly VITE_NOTICE_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
