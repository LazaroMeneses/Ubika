import type { Session, User } from '@supabase/supabase-js';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkRecentOtpVerification,
  generateSixDigitCode,
  hashVerificationCode,
  maskEmail,
  timingSafeMatch,
} from '../api/_lib/email';
import type { ApiRequest, ApiResponse } from '../api/_lib/http';
import accountDeleteHandler from '../api/account-delete';
import { AppProviders } from '@/app/providers';
import { AppRoutes } from '@/app/router';
import type { AuthContextValue } from '@/features/authentication/auth-context';
import { accountService } from '@/services/account.service';

vi.mock('@/services/account.service', () => ({
  accountService: {
    getDeletionStatus: vi.fn(),
    preflightDeletion: vi.fn(),
    requestDeletionEmail: vi.fn(),
    confirmDeletion: vi.fn(),
    hasRecentEmailOtpSession: vi.fn(),
  },
}));

function buildMockJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.signature`;
}

function createMockResponse(): {
  res: ApiResponse;
  statusCode: number;
  body: unknown;
  ended: boolean;
} {
  const state = {
    statusCode: 200,
    body: undefined as unknown,
    ended: false,
  };

  const res: ApiResponse = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    setHeader() {
      // noop
    },
    json(payload: unknown) {
      state.body = payload;
    },
    end() {
      state.ended = true;
    },
  };

  return {
    res,
    get statusCode() {
      return state.statusCode;
    },
    get body() {
      return state.body;
    },
    get ended() {
      return state.ended;
    },
  };
}

function buildAuth(): AuthContextValue {
  const user = {
    id: 'user-del-1',
    email: 'elena@empresa.com',
    app_metadata: {},
    user_metadata: { full_name: 'Elena Vargas' },
    aud: 'authenticated',
    created_at: '2026-11-27T00:00:00Z',
  } as User;

  const organization = {
    id: 'org-del-1',
    name: 'Vargas Consultoría',
    slug: 'vargas-consultoria',
    companySize: '1-10',
    industry: 'Consultoría',
    onboardingMetadata: {},
    createdBy: 'user-del-1',
    createdAt: '2026-11-27T00:00:00Z',
    updatedAt: '2026-11-27T00:00:00Z',
  };

  const membership = {
    membershipId: 'mem-del-1',
    role: 'owner' as const,
    department: 'Dirección',
    joinedAt: '2026-11-27T00:00:00Z',
    organization,
  };

  return {
    isConfigured: true,
    isLoading: false,
    isPasswordRecovery: false,
    session: { user } as Session,
    user,
    profile: {
      id: 'user-del-1',
      fullName: 'Elena Vargas',
      email: 'elena@empresa.com',
      avatarUrl: null,
      jobTitle: 'Directora',
      department: 'Dirección',
      onboardingCompleted: true,
      defaultOrganizationId: 'org-del-1',
      createdAt: '2026-11-27T00:00:00Z',
      updatedAt: '2026-11-27T00:00:00Z',
    },
    memberships: [membership],
    activeMembership: membership,
    activeOrganization: organization,
    activeRole: 'owner',
    needsOnboarding: false,
    contextError: null,
    refreshWorkspaceContext: vi.fn().mockResolvedValue(undefined),
    switchOrganization: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
    clearPasswordRecovery: vi.fn(),
  };
}

describe('Account Deletion with Real Email Verification', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('generates 6-digit verification codes, hashes securely, masks emails, and checks OTP amr timestamps', () => {
    const code = generateSixDigitCode();
    expect(code).toMatch(/^\d{6}$/);

    const hashA = hashVerificationCode('user-1', code);
    const hashB = hashVerificationCode('user-1', code);
    const hashWrong = hashVerificationCode('user-1', '000000');
    expect(timingSafeMatch(hashA, hashB)).toBe(true);
    expect(timingSafeMatch(hashA, hashWrong)).toBe(false);

    expect(maskEmail('elena@empresa.com')).toBe('el***@empresa.com');

    const requestedAtIso = '2026-11-27T20:00:00.000Z';
    const requestedUnix = Math.floor(Date.parse(requestedAtIso) / 1000);

    const freshOtpJwt = buildMockJwt({
      amr: [{ method: 'otp', timestamp: requestedUnix + 25 }],
    });
    const staleOtpJwt = buildMockJwt({
      amr: [{ method: 'otp', timestamp: requestedUnix - 120 }],
    });
    const passwordOnlyJwt = buildMockJwt({
      amr: [{ method: 'password', timestamp: requestedUnix + 30 }],
    });

    expect(checkRecentOtpVerification(freshOtpJwt, requestedAtIso)).toBe(true);
    expect(checkRecentOtpVerification(staleOtpJwt, requestedAtIso)).toBe(false);
    expect(checkRecentOtpVerification(passwordOnlyJwt, requestedAtIso)).toBe(false);
  });

  it('protects /api/account-delete with GET health status, CORS, and strict 401 auth', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;
    delete process.env.RESEND_API_KEY;

    const getRes = createMockResponse();
    await accountDeleteHandler({ method: 'GET', headers: {} }, getRes.res);
    expect(getRes.statusCode).toBe(200);
    expect(getRes.body).toEqual({ configured: false, emailDelivery: 'supabase_otp' });

    const unauthPost = createMockResponse();
    await accountDeleteHandler(
      { method: 'POST', headers: {}, body: { action: 'request' } } as ApiRequest,
      unauthPost.res,
    );
    expect(unauthPost.statusCode).toBe(401);

    const badMethod = createMockResponse();
    await accountDeleteHandler({ method: 'DELETE', headers: {} }, badMethod.res);
    expect(badMethod.statusCode).toBe(405);
  });

  it('opens Settings -> Cuenta y seguridad via ?tab=account and triggers verification email before deletion', async () => {
    vi.mocked(accountService.getDeletionStatus).mockResolvedValue({
      configured: true,
      emailDelivery: 'supabase_otp',
      reachable: true,
    });
    vi.mocked(accountService.preflightDeletion).mockResolvedValue({
      canDelete: true,
      blockingOrganizations: [],
      soloOrganizations: [{ id: 'org-del-1', name: 'Vargas Consultoría' }],
      emailDelivery: 'supabase_otp',
    });
    vi.mocked(accountService.hasRecentEmailOtpSession).mockResolvedValue(false);
    vi.mocked(accountService.requestDeletionEmail).mockResolvedValue({
      ok: true,
      deliveryMethod: 'supabase_otp',
      maskedEmail: 'el***@empresa.com',
      requestedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    });

    render(
      <AppProviders authOverride={buildAuth()}>
        <MemoryRouter initialEntries={['/settings?tab=account']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Zona de peligro · Eliminar cuenta/i)).toBeInTheDocument();
    expect(await screen.findByText(/Eres el único miembro de/i)).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Solicitar correo de verificación para eliminar cuenta/i }),
    );

    expect(
      await screen.findByText(/Paso 2 de 2 · Confirmación verificada por correo/i),
    ).toBeInTheDocument();
    expect(accountService.requestDeletionEmail).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/Escribe ELIMINAR para confirmar/i)).toBeInTheDocument();
  });

  it('displays account deletion confirmation banner on LoginPage when ?accountDeleted=1', async () => {
    const unauth: AuthContextValue = {
      ...buildAuth(),
      session: null,
      user: null,
      profile: null,
      memberships: [],
      activeMembership: null,
      activeOrganization: null,
      activeRole: null,
    };

    render(
      <AppProviders authOverride={unauth}>
        <MemoryRouter initialEntries={['/auth/login?accountDeleted=1']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(
      await screen.findByText(/Tu cuenta fue eliminada permanentemente tras verificar tu correo/i),
    ).toBeInTheDocument();
  });
});
