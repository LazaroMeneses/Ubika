import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

export interface ApiResponse {
  status(code: number): ApiResponse;
  setHeader(name: string, value: string): void;
  json(payload: unknown): void;
  end(): void;
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://ubika-nine.vercel.app',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
  'http://localhost',
  'https://localhost',
  'capacitor://localhost',
];

export function applyCorsHeaders(req: ApiRequest, res: ApiResponse): void {
  const originHeader = req.headers.origin;
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
  const customAppUrl = process.env.APP_URL?.replace(/\/+$/, '');
  const allowedOrigins = customAppUrl
    ? [...DEFAULT_ALLOWED_ORIGINS, customAppUrl]
    : DEFAULT_ALLOWED_ORIGINS;

  if (origin && (allowedOrigins.includes(origin) || origin.endsWith('.vercel.app'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  } else {
    res.setHeader('Access-Control-Allow-Origin', 'https://ubika-nine.vercel.app');
  }

  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
}

export function readJsonBody<T>(req: ApiRequest): T | null {
  if (!req.body) return null;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as T;
    } catch {
      return null;
    }
  }
  if (typeof req.body === 'object') {
    return req.body as T;
  }
  return null;
}

export interface VerifiedSupabaseCaller {
  userId: string;
  email: string | null;
  userJwt: string;
  supabase: SupabaseClient;
}

export function getSupabaseServerConfig(): {
  supabaseUrl: string | undefined;
  supabaseAnonKey: string | undefined;
  supabaseServiceKey: string | undefined;
} {
  return {
    supabaseUrl: (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL)?.trim() || undefined,
    supabaseAnonKey:
      (process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY)?.trim() || undefined,
    supabaseServiceKey:
      (process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY)?.trim() ||
      undefined,
  };
}

/**
 * Returns a server-only admin client using SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEY.
 * Returns null if not yet configured in Vercel Server Environment Variables.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const { supabaseUrl, supabaseServiceKey } = getSupabaseServerConfig();
  if (!supabaseUrl || !supabaseServiceKey) return null;

  return createClient(supabaseUrl, supabaseServiceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Returns an anonymous Supabase client configured with implicit flow so email
 * verification links sent from serverless routes work seamlessly in browsers
 * without requiring a browser-side PKCE code_verifier.
 */
export function createSupabaseAnonClient(): SupabaseClient | null {
  const { supabaseUrl, supabaseAnonKey } = getSupabaseServerConfig();
  if (!supabaseUrl || !supabaseAnonKey) return null;

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, flowType: 'implicit' },
  });
}

export interface DecodedSupabaseJwt {
  sub?: string;
  email?: string;
  iat?: number;
  amr?: Array<{ method?: string; timestamp?: number }>;
}

export function decodeJwtPayload(jwt: string): DecodedSupabaseJwt | null {
  const parts = jwt.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const decoded = Buffer.from(padded, 'base64').toString('utf8');
    return JSON.parse(decoded) as DecodedSupabaseJwt;
  } catch {
    return null;
  }
}

export function resolveRequestOrigin(req: ApiRequest): string {
  const envUrl = (process.env.APP_URL ?? process.env.VITE_APP_URL)?.trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;

  const originHeader = req.headers.origin;
  const origin = (Array.isArray(originHeader) ? originHeader[0] : originHeader)?.trim();
  if (origin && (origin.startsWith('https://') || origin.startsWith('http://localhost'))) {
    return origin.replace(/\/+$/, '');
  }
  return 'https://ubika-nine.vercel.app';
}

/**
 * Validates the caller's Supabase JWT and returns a user-scoped Supabase client
 * so Row Level Security (RLS) stays strictly enforced inside server API routes.
 */
export async function verifySupabaseCaller(
  req: ApiRequest,
): Promise<{ caller?: VerifiedSupabaseCaller; status?: number; error?: string }> {
  const authHeaderRaw = req.headers.authorization ?? req.headers.Authorization;
  const authHeader = Array.isArray(authHeaderRaw) ? authHeaderRaw[0] : authHeaderRaw;

  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return { status: 401, error: 'Se requiere autenticación Bearer JWT de Supabase.' };
  }

  const userJwt = authHeader.slice(7).trim();
  if (!userJwt) {
    return { status: 401, error: 'Token JWT vacío.' };
  }

  const { supabaseUrl, supabaseAnonKey } = getSupabaseServerConfig();

  if (!supabaseUrl || !supabaseAnonKey) {
    return { status: 500, error: 'Configuración de Supabase incompleta en el servidor.' };
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${userJwt}`,
      },
    },
  });

  const { data, error } = await supabase.auth.getUser(userJwt);
  if (error || !data.user) {
    return { status: 401, error: 'Sesión inválida o expirada.' };
  }

  return {
    caller: {
      userId: data.user.id,
      email: data.user.email ?? null,
      userJwt,
      supabase,
    },
  };
}
