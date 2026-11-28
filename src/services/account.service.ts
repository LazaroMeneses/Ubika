import { getSupabaseClient, isSupabaseConfigured } from '@/integrations/supabase/client';
import { AppError } from '@/utils/errors';
import { resolveApiBaseUrl } from './ai.service';

export type AccountDeletionEmailDelivery = 'resend' | 'supabase_otp';

export interface AccountDeletionStatus {
  configured: boolean;
  emailDelivery: AccountDeletionEmailDelivery;
  reachable: boolean;
}

export interface OrganizationRef {
  id: string;
  name: string;
}

export interface AccountDeletionPreflight {
  canDelete: boolean;
  blockingOrganizations: OrganizationRef[];
  soloOrganizations: OrganizationRef[];
  emailDelivery: AccountDeletionEmailDelivery;
}

export interface RequestAccountDeletionResult {
  ok: true;
  deliveryMethod: AccountDeletionEmailDelivery;
  maskedEmail: string;
  requestedAt: string;
  expiresAt: string;
}

export interface ConfirmAccountDeletionResult {
  ok: true;
  deletedEmail: string;
  deletedSoloOrgNames: string[];
  confirmationEmailSent: boolean;
}

async function getAccessToken(): Promise<string> {
  if (!isSupabaseConfigured()) {
    throw new AppError('CONFIGURATION_MISSING', 'Supabase no está configurado en este entorno.');
  }
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new AppError('UNAUTHORIZED', 'Tu sesión ha expirado. Inicia sesión nuevamente.');
  }
  return token;
}

function decodeBrowserJwtPayload(
  jwt: string,
): { amr?: Array<{ method?: string; timestamp?: number }> } | null {
  const parts = jwt.split('.');
  if (parts.length !== 3 || !parts[1]) return null;
  try {
    const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    return JSON.parse(atob(padded)) as { amr?: Array<{ method?: string; timestamp?: number }> };
  } catch {
    return null;
  }
}

export const accountService = {
  async getDeletionStatus(): Promise<AccountDeletionStatus> {
    const fallback: AccountDeletionStatus = {
      configured: false,
      emailDelivery: 'supabase_otp',
      reachable: false,
    };

    try {
      const base = resolveApiBaseUrl();
      const res = await fetch(`${base}/api/account-delete`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return fallback;
      const ct = res.headers.get('content-type') ?? '';
      if (!ct.includes('application/json')) return fallback;

      const data = (await res.json()) as Partial<AccountDeletionStatus>;
      return {
        configured: Boolean(data.configured),
        emailDelivery: data.emailDelivery === 'resend' ? 'resend' : 'supabase_otp',
        reachable: true,
      };
    } catch {
      return fallback;
    }
  },

  async preflightDeletion(): Promise<AccountDeletionPreflight> {
    const token = await getAccessToken();
    const base = resolveApiBaseUrl();
    const res = await fetch(`${base}/api/account-delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action: 'preflight' }),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<AccountDeletionPreflight> & {
      error?: string;
    };

    if (!res.ok) {
      throw new AppError(
        res.status === 503 ? 'CONFIGURATION_MISSING' : 'UNEXPECTED_ERROR',
        data.error || 'No fue posible verificar el estado de tus organizaciones.',
      );
    }

    return {
      canDelete: Boolean(data.canDelete),
      blockingOrganizations: data.blockingOrganizations ?? [],
      soloOrganizations: data.soloOrganizations ?? [],
      emailDelivery: data.emailDelivery === 'resend' ? 'resend' : 'supabase_otp',
    };
  },

  async requestDeletionEmail(): Promise<RequestAccountDeletionResult> {
    const token = await getAccessToken();
    const base = resolveApiBaseUrl();
    const res = await fetch(`${base}/api/account-delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action: 'request' }),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<RequestAccountDeletionResult> & {
      error?: string;
    };

    if (!res.ok || !data.ok) {
      throw new AppError(
        res.status === 409
          ? 'FORBIDDEN'
          : res.status === 503
            ? 'CONFIGURATION_MISSING'
            : 'UNEXPECTED_ERROR',
        data.error || 'No se pudo enviar el correo de verificación.',
      );
    }

    return data as RequestAccountDeletionResult;
  },

  async confirmDeletion(input: {
    confirmationText: string;
    verificationCode?: string;
  }): Promise<ConfirmAccountDeletionResult> {
    const token = await getAccessToken();
    const base = resolveApiBaseUrl();
    const res = await fetch(`${base}/api/account-delete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: 'confirm',
        confirmationText: input.confirmationText,
        verificationCode: input.verificationCode?.trim() || undefined,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<ConfirmAccountDeletionResult> & {
      error?: string;
    };

    if (!res.ok || !data.ok) {
      throw new AppError(
        res.status === 403 || res.status === 409 ? 'FORBIDDEN' : 'VALIDATION_ERROR',
        data.error || 'No fue posible completar la eliminación de la cuenta.',
      );
    }

    return data as ConfirmAccountDeletionResult;
  },

  /**
   * Detects on the client whether the current Supabase session JWT carries a fresh
   * email OTP / magiclink `amr` claim (e.g. after the user clicked the verification email link).
   */
  async hasRecentEmailOtpSession(requestedAtIso?: string | null): Promise<boolean> {
    if (!isSupabaseConfigured()) return false;
    try {
      const supabase = getSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const jwt = data.session?.access_token;
      if (!jwt) return false;

      const payload = decodeBrowserJwtPayload(jwt);
      if (!payload || !Array.isArray(payload.amr)) return false;

      const thresholdUnix = requestedAtIso
        ? Math.floor(Date.parse(requestedAtIso) / 1000) - 10
        : Math.floor(Date.now() / 1000) - 15 * 60;

      return payload.amr.some((entry) => {
        const method = (entry.method ?? '').toLowerCase();
        const ts = typeof entry.timestamp === 'number' ? entry.timestamp : 0;
        return (method === 'otp' || method === 'magiclink') && ts >= thresholdUnix;
      });
    } catch {
      return false;
    }
  },
};
