import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '@/integrations/supabase/client';
import { appEnv } from '@/utils/env';
import { AppError } from '@/utils/errors';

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
  if (raw.includes('rate limit') || raw.includes('too many requests')) {
    return new AppError(
      'NETWORK_ERROR',
      'Has realizado demasiados intentos. Espera unos minutos antes de volver a intentarlo.',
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
    const baseUrl = getAuthRedirectBaseUrl();
    const emailRedirectTo = baseUrl ? `${baseUrl}/auth/login` : undefined;

    const { data, error } = await supabase.auth.signUp({
      email: input.email.trim().toLowerCase(),
      password: input.password,
      options: {
        emailRedirectTo,
        data: {
          full_name: input.fullName.trim(),
        },
      },
    });

    if (error) {
      throw mapSupabaseAuthError(error);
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
      throw mapSupabaseAuthError(error);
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
