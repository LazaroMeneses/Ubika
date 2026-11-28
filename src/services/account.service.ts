import { getSupabaseClient, isSupabaseConfigured } from '@/integrations/supabase/client';
import { AppError } from '@/utils/errors';
import { resolveApiBaseUrl } from './ai.service';

export interface AccountDeletionStatus {
  configured: boolean;
  verificationMode: 'password';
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
}

export interface ConfirmAccountDeletionResult {
  ok: true;
  deletedEmail: string;
  deletedSoloOrgNames: string[];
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

export const accountService = {
  async getDeletionStatus(): Promise<AccountDeletionStatus> {
    const fallback: AccountDeletionStatus = {
      configured: false,
      verificationMode: 'password',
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
        verificationMode: 'password',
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
    };
  },

  async confirmDeletion(input: {
    currentPassword: string;
    confirmationText: string;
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
        currentPassword: input.currentPassword,
        confirmationText: input.confirmationText,
      }),
    });

    const data = (await res.json().catch(() => ({}))) as Partial<ConfirmAccountDeletionResult> & {
      error?: string;
    };

    if (!res.ok || !data.ok) {
      throw new AppError(
        res.status === 403 || res.status === 409
          ? 'FORBIDDEN'
          : res.status === 503
            ? 'CONFIGURATION_MISSING'
            : 'VALIDATION_ERROR',
        data.error || 'No fue posible completar la eliminación de la cuenta.',
      );
    }

    return data as ConfirmAccountDeletionResult;
  },
};
