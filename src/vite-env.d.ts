/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_APP_NAME?: string;
  readonly VITE_APP_ENV?: 'development' | 'staging' | 'production';
  readonly VITE_APP_URL?: string;
  readonly VITE_ENABLE_DEMO_MODE?: string;
  readonly VITE_MYCELIUM_PROXY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
