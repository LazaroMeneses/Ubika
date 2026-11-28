import type { Session, User } from '@supabase/supabase-js';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiRequest, ApiResponse } from '../api/_lib/http';
import memberProfileHandler from '../api/member-profile';
import { AppProviders } from '@/app/providers';
import { AppRoutes } from '@/app/router';
import type { AuthContextValue } from '@/features/authentication/auth-context';
import { describeActivityAction } from '@/features/dashboard/activityLabels';
import {
  inviteMemberSchema,
  organizationSettingsSchema,
  profileSettingsSchema,
} from '@/features/settings/schemas';
import { userService } from '@/services/user.service';
import type { OrganizationRole } from '@/types/domain';
import {
  canEditEmployeeProfiles,
  canManageMembers,
  canManageOrganization,
  canWriteWorkspaceContent,
} from '@/utils/format';

vi.mock('@/services/user.service', () => ({
  userService: {
    listOrganizationMembers: vi.fn(),
    listOrganizationInvitations: vi.fn(),
    updateMyProfile: vi.fn(),
    updateEmployeeProfileByOwner: vi.fn(),
    updateOrganizationDetails: vi.fn(),
    updateMemberRole: vi.fn(),
    removeOrganizationMember: vi.fn(),
    createOrganizationInvitation: vi.fn(),
    revokeOrganizationInvitation: vi.fn(),
  },
}));

function buildAuth(role: OrganizationRole): AuthContextValue {
  const user = {
    id: 'user-1',
    email: 'carlos@norte.com',
    app_metadata: {},
    user_metadata: { full_name: 'Carlos Navarro' },
    aud: 'authenticated',
    created_at: '2026-11-27T00:00:00Z',
  } as User;

  const organization = {
    id: 'org-1',
    name: 'Norte Operaciones',
    slug: 'norte-operaciones',
    companySize: '11-50',
    industry: 'Logística',
    onboardingMetadata: {
      knowledge_sources: ['Google Drive / Workspace'],
      goals: ['Centralizar y consultar procedimientos operativos'],
    },
    createdBy: 'user-1',
    createdAt: '2026-11-27T00:00:00Z',
    updatedAt: '2026-11-27T00:00:00Z',
  };

  const membership = {
    membershipId: 'mem-1',
    role,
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
      fullName: 'Carlos Navarro',
      email: 'carlos@norte.com',
      avatarUrl: null,
      jobTitle: 'Director de Operaciones',
      department: 'Operaciones',
      onboardingCompleted: true,
      defaultOrganizationId: 'org-1',
      createdAt: '2026-11-27T00:00:00Z',
      updatedAt: '2026-11-27T00:00:00Z',
    },
    memberships: [membership],
    activeMembership: membership,
    activeOrganization: organization,
    activeRole: role,
    needsOnboarding: false,
    contextError: null,
    refreshWorkspaceContext: vi.fn().mockResolvedValue(undefined),
    switchOrganization: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
    clearPasswordRecovery: vi.fn(),
  };
}

describe('Stage 6 — RBAC, Schemas, Activity Labels & Settings UI', () => {
  beforeEach(() => {
    vi.mocked(userService.listOrganizationMembers).mockResolvedValue([
      {
        membershipId: 'mem-1',
        organizationId: 'org-1',
        userId: 'user-1',
        role: 'owner',
        department: 'Operaciones',
        joinedAt: '2026-11-27T00:00:00Z',
        fullName: 'Carlos Navarro',
        email: 'carlos@norte.com',
        jobTitle: 'Director de Operaciones',
      },
      {
        membershipId: 'mem-2',
        organizationId: 'org-1',
        userId: 'user-2',
        role: 'member',
        department: 'RRHH',
        joinedAt: '2026-11-27T01:00:00Z',
        fullName: 'Sofía Ruiz',
        email: 'sofia@norte.com',
        jobTitle: 'Especialista RRHH',
      },
    ]);
    vi.mocked(userService.listOrganizationInvitations).mockResolvedValue([]);
  });

  it('enforces RBAC capability helpers accurately across all 4 roles', () => {
    expect(canManageOrganization('owner')).toBe(true);
    expect(canManageOrganization('admin')).toBe(true);
    expect(canManageOrganization('member')).toBe(false);
    expect(canManageOrganization('viewer')).toBe(false);

    expect(canManageMembers('admin')).toBe(true);
    expect(canManageMembers('member')).toBe(false);

    expect(canEditEmployeeProfiles('owner')).toBe(true);
    expect(canEditEmployeeProfiles('admin')).toBe(false);
    expect(canEditEmployeeProfiles('member')).toBe(false);
    expect(canEditEmployeeProfiles('viewer')).toBe(false);

    expect(canWriteWorkspaceContent('member')).toBe(true);
    expect(canWriteWorkspaceContent('viewer')).toBe(false);
  });

  it('validates settings Zod schemas cleanly', () => {
    expect(profileSettingsSchema.safeParse({ fullName: 'A' }).success).toBe(false);
    expect(profileSettingsSchema.safeParse({ fullName: 'Carlos Navarro' }).success).toBe(true);

    expect(
      organizationSettingsSchema.safeParse({
        name: 'Norte Operaciones',
        companySize: '11-50',
        industry: 'Logística',
      }).success,
    ).toBe(true);

    expect(
      inviteMemberSchema.safeParse({
        email: 'bad-email',
        role: 'member',
        department: 'Operaciones',
        jobTitle: 'Analista',
      }).success,
    ).toBe(false);
    // Missing Owner-defined department or jobTitle must fail
    expect(
      inviteMemberSchema.safeParse({ email: 'nuevo@norte.com', role: 'admin' }).success,
    ).toBe(false);
    expect(
      inviteMemberSchema.safeParse({
        email: 'nuevo@norte.com',
        role: 'admin',
        department: 'Operaciones',
        jobTitle: 'Coordinador Operativo',
      }).success,
    ).toBe(true);
  });

  it('formats real activity_logs actions into clear Spanish text', () => {
    expect(describeActivityAction('organization.created', { name: 'Norte Operaciones' })).toBe(
      'creó el espacio de la organización: Norte Operaciones',
    );
    expect(describeActivityAction('invitation.created', { email: 'nuevo@norte.com' })).toBe(
      'generó una invitación para un nuevo miembro: nuevo@norte.com',
    );
  });

  it('allows ONLY owner to edit employee profiles and roles via SideDrawer in Usuarios y roles', async () => {
    vi.mocked(userService.updateEmployeeProfileByOwner).mockResolvedValue(undefined);

    const { unmount } = render(
      <AppProviders authOverride={buildAuth('owner')}>
        <MemoryRouter initialEntries={['/settings']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    // Owner CAN edit their own profile in Settings -> Perfil
    expect(screen.getByRole('button', { name: /Guardar cambios de perfil/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /Usuarios y roles/i }));

    expect(await screen.findByText(/Sofía Ruiz/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Invitar miembros/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Cambiar rol de Sofía Ruiz/i)).toBeInTheDocument();

    // Owner opens SideDrawer to edit employee department & jobTitle
    fireEvent.click(screen.getByRole('button', { name: /Editar perfil de Sofía Ruiz/i }));
    expect(
      await screen.findByRole('dialog', { name: /Editar perfil del colaborador/i }),
    ).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Cargo \/ puesto oficial/i), {
      target: { value: 'Coordinadora de RRHH' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Guardar perfil/i }));

    await waitFor(() => {
      expect(userService.updateEmployeeProfileByOwner).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-1',
          membershipId: 'mem-2',
          fullName: 'Sofía Ruiz',
          jobTitle: 'Coordinadora de RRHH',
        }),
      );
    });

    unmount();

    // Non-owner (e.g. member or admin) CANNOT edit profile in Settings -> Perfil OR edit employee profiles
    render(
      <AppProviders authOverride={buildAuth('admin')}>
        <MemoryRouter initialEntries={['/settings']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(screen.getByText(/Perfil administrado por la empresa/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Guardar cambios de perfil/i })).toBeNull();
    expect(screen.getByLabelText(/Nombre completo/i)).toBeDisabled();
    expect(screen.getByLabelText(/Departamento/i)).toBeDisabled();

    fireEvent.click(screen.getByRole('tab', { name: /Usuarios y roles/i }));
    expect(await screen.findByText(/Sofía Ruiz/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Invitar miembros/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Editar perfil de Sofía Ruiz/i })).toBeNull();
    expect(screen.queryByLabelText(/Cambiar rol de Sofía Ruiz/i)).toBeNull();
  });

  it('keeps viewer in read-only mode in Settings -> Organización and hides invitation tools', async () => {
    render(
      <AppProviders authOverride={buildAuth('viewer')}>
        <MemoryRouter initialEntries={['/settings']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    fireEvent.click(screen.getByRole('tab', { name: /Organización/i }));
    expect(screen.getByText(/Solo usuarios con rol/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Guardar datos de organización/i })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: /Usuarios y roles/i }));
    expect(await screen.findByText(/Sofía Ruiz/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Invitar miembros/i })).toBeNull();
  });

  it('rejects unauthenticated or wrong-method requests on /api/member-profile', async () => {
    let status = 200;
    const res: ApiResponse = {
      status(code) {
        status = code;
        return res;
      },
      setHeader() {
        // noop
      },
      json() {
        // noop
      },
      end() {
        // noop
      },
    };

    await memberProfileHandler({ method: 'GET', headers: {} } as ApiRequest, res);
    expect(status).toBe(405);

    await memberProfileHandler({ method: 'POST', headers: {} } as ApiRequest, res);
    expect(status).toBe(401);
  });
});
