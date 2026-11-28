import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '@/integrations/supabase/client';
import { appEnv } from '@/utils/env';
import { AppError } from '@/utils/errors';
import { resolveApiBaseUrl } from './ai.service';

export function getAuthRedirectBaseUrl(): string | undefined {
  if (appEnv.appUrl) {
    return appEnv.appUrl.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return undefined;
}

export interface SignUpInput {
  fullName: string;
  email: string;
  password: string;
}

export interface SignUpResult {
  user: User | null;
  session: Session | null;
  requiresEmailConfirmation: boolean;
}

export interface SignInInput {
  email: string;
  password: string;
}

export function mapSupabaseAuthError(error: { message?: string; status?: number }): AppError {
  const raw = (error.message ?? '').toLowerCase();

  if (raw.includes('invalid login credentials')) {
    return new AppError(
      'UNAUTHORIZED',
      'Correo o contraseña incorrectos. Verifica tus datos e inténtalo nuevamente.',
      { status: error.status },
    );
  }
  if (raw.includes('email not confirmed')) {
    return new AppError(
      'UNAUTHORIZED',
      'Tu correo aún no ha sido confirmado. Revisa tu bandeja de entrada para activar la cuenta.',
      { status: error.status },
    );
  }
  if (raw.includes('user already registered') || raw.includes('already exists')) {
    return new AppError(
      'VALIDATION_ERROR',
      'Ya existe una cuenta registrada con este correo electrónico.',
      { status: error.status },
    );
  }
  if (raw.includes('password should be at least') || raw.includes('weak password')) {
    return new AppError(
      'VALIDATION_ERROR',
      'La contraseña debe tener al menos 8 caracteres y combinar letras y números.',
      { status: error.status },
    );
  }
  if (raw.includes('email rate limit exceeded') || raw.includes('over_email_send_rate_limit')) {
    return new AppError(
      'NETWORK_ERROR',
      'Supabase alcanzó el límite de envío de correos. Verifica que Custom SMTP esté activo en Supabase (Authentication → SMTP Settings) y sube el límite en Rate Limits.',
      { status: 429 },
    );
  }
  const waitSecondsMatch = raw.match(/after\s+(\d+)\s+seconds?/i);
  if (waitSecondsMatch) {
    return new AppError(
      'NETWORK_ERROR',
      `Por seguridad de Supabase, espera ${waitSecondsMatch[1]} segundos antes de solicitar otro correo para esta dirección.`,
      { status: 429 },
    );
  }
  if (raw.includes('rate limit') || raw.includes('too many requests')) {
    return new AppError(
      'NETWORK_ERROR',
      'Supabase bloqueó temporalmente la petición por límite de frecuencia (429). Espera unos minutos o amplía el límite en Supabase → Authentication → Rate Limits.',
      { status: 429 },
    );
  }

  return new AppError(
    'UNEXPECTED_ERROR',
    error.message || 'No fue posible completar la operación de autenticación.',
    { status: error.status },
  );
}

export const authService = {
  isAvailable(): boolean {
    return isSupabaseConfigured();
  },

  async getSession(): Promise<Session | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      const msg = (error.message ?? '').toLowerCase();
      if (
        msg.includes('refresh token') ||
        msg.includes('invalid_grant') ||
        msg.includes('session not found') ||
        error.status === 400
      ) {
        // Stale or revoked session (e.g. deleted test account): clear local tokens cleanly
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        return null;
      }
      throw mapSupabaseAuthError(error);
    }
    return data.session;
  },

  onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
    const supabase = getSupabaseClient();
    const { data } = supabase.auth.onAuthStateChange(callback);
    return data.subscription;
  },

  async signUp(input: SignUpInput): Promise<SignUpResult> {
    const supabase = getSupabaseClient();
    const normalizedEmail = input.email.trim().toLowerCase();
    const cleanName = input.fullName.trim();

    // 1. Prefer instant server-side registration (`email_confirm: true`) when `/api/auth-register`
    // is configured on Vercel, avoiding SMTP timeouts or email confirmation hoops completely.
    try {
      const base = resolveApiBaseUrl();
      const apiRes = await fetch(`${base}/api/auth-register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: cleanName,
          email: normalizedEmail,
          password: input.password,
        }),
      });

      const contentType = apiRes.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const payload = (await apiRes.json()) as { ok?: boolean; code?: string; error?: string };

        if (apiRes.ok && payload.ok) {
          const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
            email: normalizedEmail,
            password: input.password,
          });
          if (signInErr || !signInData.session) {
            throw mapSupabaseAuthError(signInErr ?? { message: 'Cuenta creada, inicia sesión.' });
          }
          return {
            user: signInData.user,
            session: signInData.session,
            requiresEmailConfirmation: false,
          };
        }

        if (apiRes.status === 409 || payload.code === 'USER_ALREADY_EXISTS') {
          throw new AppError(
            'VALIDATION_ERROR',
            payload.error || 'Ya existe una cuenta registrada con este correo electrónico.',
            { status: 409 },
          );
        }

        if (apiRes.status === 400) {
          throw new AppError(
            'VALIDATION_ERROR',
            payload.error || 'Verifica los datos ingresados.',
            { status: 400 },
          );
        }
      }
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      // Network/local Vite dev fallback -> proceed with direct Supabase client signUp
    }

    // 2. Direct Supabase Auth signUp without emailRedirectTo (requires Confirm email = OFF in Supabase)
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: input.password,
      options: {
        data: {
          full_name: cleanName,
        },
      },
    });

    if (error) {
      throw mapSupabaseAuthError(error);
    }

    // Supabase returns a user with empty identities[] when the email is already registered
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Ya existe una cuenta registrada con este correo electrónico. Inicia sesión o usa "¿Olvidaste tu contraseña?".',
        { status: 409 },
      );
    }

    return {
      user: data.user,
      session: data.session,
      requiresEmailConfirmation: Boolean(data.user && !data.session),
    };
  },

  async signIn(input: SignInInput): Promise<{ user: User; session: Session }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: input.email.trim().toLowerCase(),
      password: input.password,
    });

    if (error || !data.user || !data.session) {
      throw mapSupabaseAuthError(error ?? { message: 'Invalid login credentials' });
    }

    return { user: data.user, session: data.session };
  },

  async signOut(): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      // Always guarantee localStorage tokens are wiped even if the account/session was already deleted server-side
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
    }
  },

  async requestPasswordReset(email: string): Promise<void> {
    const supabase = getSupabaseClient();
    const baseUrl = getAuthRedirectBaseUrl();
    const redirectTo = baseUrl ? `${baseUrl}/auth/reset-password` : undefined;

    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo,
    });

    if (error) {
      throw mapSupabaseAuthError(error);
    }
  },

  async updatePassword(newPassword: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw mapSupabaseAuthError(error);
    }
  },
};
