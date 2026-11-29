import type { Session, User } from '@supabase/supabase-js';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { AppRoutes } from '@/app/router';
import type { AuthContextValue } from '@/features/authentication/auth-context';
import { dashboardService } from '@/services/dashboard.service';

vi.mock('@/services/dashboard.service', () => ({
  dashboardService: {
    getOrganizationSnapshot: vi.fn(),
  },
}));

function createAuthState(overrides?: Partial<AuthContextValue>): AuthContextValue {
  const user = {
    id: 'user-1',
    email: 'laura@acme.com',
    app_metadata: {},
    user_metadata: { full_name: 'Laura Méndez' },
    aud: 'authenticated',
    created_at: '2026-11-27T00:00:00Z',
  } as User;

  const organization = {
    id: 'org-1',
    name: 'Acme Operaciones',
    slug: 'acme-operaciones',
    companySize: '11-50',
    industry: 'Servicios B2B',
    onboardingMetadata: {
      knowledge_sources: ['Documentos internos (PDF / DOCX / TXT)'],
    },
    createdBy: 'user-1',
    createdAt: '2026-11-27T00:00:00Z',
    updatedAt: '2026-11-27T00:00:00Z',
  };

  const membership = {
    membershipId: 'mem-1',
    role: 'owner' as const,
    department: 'Operaciones',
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
      id: 'user-1',
      fullName: 'Laura Méndez',
      email: 'laura@acme.com',
      avatarUrl: null,
      jobTitle: 'COO',
      department: 'Operaciones',
      onboardingCompleted: true,
      defaultOrganizationId: 'org-1',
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
    ...overrides,
  };
}

function renderAt(initialPath: string, authState: AuthContextValue) {
  return render(
    <AppProviders authOverride={authState}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AppRoutes />
      </MemoryRouter>
    </AppProviders>,
  );
}

describe('UBIKA Route Protection & AppShell', () => {
  beforeEach(() => {
    vi.mocked(dashboardService.getOrganizationSnapshot).mockResolvedValue({
      documents: { total: 0, indexed: 0, processing: 0, uploaded: 0, failed: 0 },
      sources: [
        {
          id: 'src-1',
          name: 'Documentos internos UBIKA',
          sourceType: 'manual_upload',
          status: 'active',
          lastSyncedAt: null,
        },
      ],
      recentConversations: [],
      totalConversations: 0,
      activeProjects: [],
      totalActiveProjects: 0,
      totalProjects: 0,
      recentDecisions: [],
      totalDecisions: 0,
      totalProcesses: 0,
      totalMembers: 1,
      recentActivity: [
        {
          id: 'act-1',
          action: 'organization.created',
          entityType: 'organization',
          actorName: 'Laura Méndez',
          metadata: { name: 'Acme Operaciones' },
          createdAt: '2026-11-27T19:00:00Z',
        },
      ],
      fetchedAt: '2026-11-27T20:00:00Z',
    });
  });

  it('redirects unauthenticated users from protected workspace to /auth/login', () => {
    renderAt(
      '/',
      createAuthState({
        session: null,
        user: null,
        profile: null,
        memberships: [],
        activeMembership: null,
        activeOrganization: null,
        activeRole: null,
        needsOnboarding: false,
      }),
    );

    expect(screen.getByRole('heading', { name: /Iniciar sesión/i })).toBeInTheDocument();
  });

  it('redirects authenticated users without organization to /onboarding', () => {
    renderAt(
      '/',
      createAuthState({
        memberships: [],
        activeMembership: null,
        activeOrganization: null,
        activeRole: null,
        needsOnboarding: true,
      }),
    );

    expect(
      screen.getByRole('heading', { name: /Configura tu memoria empresarial/i }),
    ).toBeInTheDocument();
  });

  it('renders authenticated Dashboard with real fetched sources and activity on root route', async () => {
    renderAt('/', createAuthState());

    expect(
      screen.getByRole('heading', { name: /Hola, Laura\. Tu empresa tiene memoria\./i }),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Documentos internos UBIKA/i)).toBeInTheDocument();
    expect(screen.queryByText(/Mycelium Graph API/i)).toBeNull();
    expect(screen.getByText(/creó el espacio de la organización/i)).toBeInTheDocument();
  });

  it('renders live Workspace navigation links across all 8 operational modules', async () => {
    renderAt('/', createAuthState());

    expect(await screen.findByText(/Documentos internos UBIKA/i)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Memory/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /UBIKA Assistant/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Reuniones/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Projects/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Decisions/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Processes/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Settings/i }).length).toBeGreaterThan(0);
  });
});
