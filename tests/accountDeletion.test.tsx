import type { Session, User } from '@supabase/supabase-js';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    confirmDeletion: vi.fn(),
  },
}));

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

describe('Direct Account Deletion (Password + ELIMINAR Confirmation)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.clearAllMocks();
  });

  it('protects /api/account-delete with GET health status, 405 method guard, and strict 401 auth', async () => {
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;

    const getRes = createMockResponse();
    await accountDeleteHandler({ method: 'GET', headers: {} }, getRes.res);
    expect(getRes.statusCode).toBe(200);
    expect(getRes.body).toEqual({ configured: false, verificationMode: 'password' });

    const unauthPost = createMockResponse();
    await accountDeleteHandler(
      { method: 'POST', headers: {}, body: { action: 'confirm' } } as ApiRequest,
      unauthPost.res,
    );
    expect(unauthPost.statusCode).toBe(401);

    const badMethod = createMockResponse();
    await accountDeleteHandler({ method: 'DELETE', headers: {} }, badMethod.res);
    expect(badMethod.statusCode).toBe(405);
  });

  it('opens Settings -> Cuenta y seguridad via ?tab=account and requires password + ELIMINAR', async () => {
    vi.mocked(accountService.getDeletionStatus).mockResolvedValue({
      configured: true,
      verificationMode: 'password',
      reachable: true,
    });
    vi.mocked(accountService.preflightDeletion).mockResolvedValue({
      canDelete: true,
      blockingOrganizations: [],
      soloOrganizations: [{ id: 'org-del-1', name: 'Vargas Consultoría' }],
    });
    vi.mocked(accountService.confirmDeletion).mockResolvedValue({
      ok: true,
      deletedEmail: 'elena@empresa.com',
      deletedSoloOrgNames: ['Vargas Consultoría'],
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

    fireEvent.click(screen.getByRole('button', { name: /Eliminar mi cuenta/i }));

    expect(await screen.findByLabelText(/Contraseña actual/i)).toBeInTheDocument();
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
      await screen.findByText(/Tu cuenta fue eliminada permanentemente/i),
    ).toBeInTheDocument();
  });
});
