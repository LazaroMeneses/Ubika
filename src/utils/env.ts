import { z } from 'zod';

const optionalUrlSchema = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined))
  .refine(
    (value) => {
      if (!value) return true;
      try {
        const parsed = new URL(value);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'Debe ser una URL HTTP/HTTPS válida.' },
  );

const envSchema = z.object({
  VITE_SUPABASE_URL: optionalUrlSchema,
  VITE_SUPABASE_ANON_KEY: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined))
    .refine((value) => !value || !/[\r\n\s]/.test(value), {
      message: 'VITE_SUPABASE_ANON_KEY no puede contener espacios ni saltos de línea.',
    }),
  VITE_APP_NAME: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : 'UBIKA')),
  VITE_APP_ENV: z
    .enum(['development', 'staging', 'production'])
    .optional()
    .default('development'),
  VITE_APP_URL: optionalUrlSchema,
  VITE_ENABLE_DEMO_MODE: z
    .string()
    .optional()
    .transform((value) => value === 'true'),
  VITE_MYCELIUM_PROXY_URL: optionalUrlSchema,
});

export interface AppEnvironment {
  appName: string;
  appEnv: 'development' | 'staging' | 'production';
  appUrl?: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  isSupabaseConfigured: boolean;
  myceliumProxyUrl?: string;
  isMyceliumProxyConfigured: boolean;
  isDemoModeEnabled: boolean;
  validationErrors: string[];
}

export function parseAppEnvironment(
  rawEnv: Record<string, string | boolean | undefined>,
): AppEnvironment {
  const normalized: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(rawEnv)) {
    if (typeof value === 'string') {
      normalized[key] = value;
    } else if (typeof value === 'boolean') {
      normalized[key] = String(value);
    }
  }

  const parsed = envSchema.safeParse(normalized);

  if (!parsed.success) {
    const errors = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`,
    );
    return {
      appName: 'UBIKA',
      appEnv: 'development',
      isSupabaseConfigured: false,
      isMyceliumProxyConfigured: false,
      isDemoModeEnabled: false,
      validationErrors: errors,
    };
  }

  const data = parsed.data;
  const isSupabaseConfigured = Boolean(data.VITE_SUPABASE_URL && data.VITE_SUPABASE_ANON_KEY);
  const isMyceliumProxyConfigured = Boolean(data.VITE_MYCELIUM_PROXY_URL);

  return {
    appName: data.VITE_APP_NAME,
    appEnv: data.VITE_APP_ENV,
    appUrl: data.VITE_APP_URL?.replace(/\/+$/, ''),
    supabaseUrl: data.VITE_SUPABASE_URL,
    supabaseAnonKey: data.VITE_SUPABASE_ANON_KEY,
    isSupabaseConfigured,
    myceliumProxyUrl: data.VITE_MYCELIUM_PROXY_URL,
    isMyceliumProxyConfigured,
    isDemoModeEnabled: data.VITE_ENABLE_DEMO_MODE,
    validationErrors: [],
  };
}

export const appEnv: AppEnvironment = parseAppEnvironment(
  import.meta.env as Record<string, string | boolean | undefined>,
);
