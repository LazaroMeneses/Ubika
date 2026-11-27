import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { appEnv } from '@/utils/env';
import { AppError } from '@/utils/errors';
import type { Database } from './database.types';

export type UbikaSupabaseClient = SupabaseClient<Database>;

export const STORAGE_BUCKETS = {
  ORGANIZATION_DOCUMENTS: 'organization-documents',
} as const;

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
] as const;

export const MAX_DOCUMENT_SIZE_BYTES = 50 * 1024 * 1024; // 50 MiB

let supabaseInstance: UbikaSupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return appEnv.isSupabaseConfigured;
}

export function getSupabaseClient(): UbikaSupabaseClient {
  if (!appEnv.supabaseUrl || !appEnv.supabaseAnonKey) {
    throw new AppError(
      'CONFIGURATION_MISSING',
      'Supabase no está configurado. Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local.',
    );
  }

  if (!supabaseInstance) {
    supabaseInstance = createClient<Database>(appEnv.supabaseUrl, appEnv.supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'ubika.auth.session',
      },
    });
  }

  return supabaseInstance;
}

export interface SupabaseHealthCheckResult {
  reachable: boolean;
  authVersion?: string;
  error?: string;
}

export async function checkSupabaseAuthHealth(): Promise<SupabaseHealthCheckResult> {
  if (!appEnv.supabaseUrl || !appEnv.supabaseAnonKey) {
    return { reachable: false, error: 'Variables VITE_SUPABASE_* no configuradas.' };
  }

  try {
    const base = appEnv.supabaseUrl.replace(/\/+$/, '');
    const res = await fetch(`${base}/auth/v1/health`, {
      method: 'GET',
      headers: { apikey: appEnv.supabaseAnonKey },
    });

    if (!res.ok) {
      return { reachable: false, error: `HTTP ${res.status} al verificar /auth/v1/health` };
    }

    const payload = (await res.json()) as { version?: string };
    return { reachable: true, authVersion: payload.version };
  } catch (error) {
    return {
      reachable: false,
      error: error instanceof Error ? error.message : 'Error de red al consultar Supabase Auth.',
    };
  }
}

/**
 * Generates a canonical multi-tenant storage path enforced by Storage RLS policies:
 * `{organizationId}/{documentId}/{sanitizedFileName}`
 */
export function buildOrganizationDocumentPath(
  organizationId: string,
  documentId: string,
  fileName: string,
): string {
  const sanitized = fileName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 180);

  return `${organizationId}/${documentId}/${sanitized || 'document'}`;
}
