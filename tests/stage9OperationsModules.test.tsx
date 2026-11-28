import type { Session, User } from '@supabase/supabase-js';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { AppRoutes } from '@/app/router';
import type { AuthContextValue } from '@/features/authentication/auth-context';
import { decisionFormSchema } from '@/features/decisions/schemas';
import { processFormSchema } from '@/features/processes/schemas';
import { parseMultilineItems, projectFormSchema } from '@/features/projects/schemas';
import { decisionService } from '@/services/decision.service';
import { documentService } from '@/services/document.service';
import { processService } from '@/services/process.service';
import { projectService } from '@/services/project.service';
import { SERVICE_REGISTRY } from '@/services/registry';
import { userService } from '@/services/user.service';
import type { OrganizationRole } from '@/types/domain';

vi.mock('@/services/project.service', () => ({
  projectService: {
    listProjects: vi.fn(),
    createProject: vi.fn(),
    updateProject: vi.fn(),
    deleteProject: vi.fn(),
  },
}));

vi.mock('@/services/decision.service', () => ({
  decisionService: {
    listDecisions: vi.fn(),
    createDecision: vi.fn(),
    updateDecision: vi.fn(),
    deleteDecision: vi.fn(),
  },
}));

vi.mock('@/services/process.service', () => ({
  processService: {
    listProcesses: vi.fn(),
    createProcess: vi.fn(),
    updateProcess: vi.fn(),
    deleteProcess: vi.fn(),
  },
}));

vi.mock('@/services/document.service', () => ({
  documentService: {
    listDocuments: vi.fn(),
    createSignedDownloadUrl: vi.fn(),
  },
}));

vi.mock('@/services/user.service', () => ({
  userService: {
    listOrganizationMembers: vi.fn(),
  },
}));

function buildAuth(role: OrganizationRole): AuthContextValue {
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
    onboardingMetadata: {},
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
    activeRole: role,
    needsOnboarding: false,
    contextError: null,
    refreshWorkspaceContext: vi.fn().mockResolvedValue(undefined),
    switchOrganization: vi.fn().mockResolvedValue(undefined),
    signOut: vi.fn().mockResolvedValue(undefined),
    clearPasswordRecovery: vi.fn(),
  };
}

describe('Stage 9 — Projects, Decisions & Processes Modules', () => {
  beforeEach(() => {
    vi.mocked(documentService.listDocuments).mockResolvedValue([]);
    vi.mocked(userService.listOrganizationMembers).mockResolvedValue([]);

    vi.mocked(projectService.listProjects).mockResolvedValue([
      {
        id: 'prj-1',
        organizationId: 'org-1',
        name: 'Proyecto Atlas',
        code: 'PRJ-01',
        description: 'Despliegue operativo de memoria empresarial',
        status: 'active',
        priority: 'high',
        ownerId: 'user-1',
        ownerName: 'Laura Méndez',
        startDate: '2026-11-01',
        targetDate: '2026-12-15',
        pendingItems: ['Validar 10 manuales de prueba'],
        linkedDocuments: [
          {
            id: 'doc-1',
            title: 'Plan Atlas.pdf',
            fileName: 'plan-atlas.pdf',
            storagePath: 'org-1/doc-1/plan-atlas.pdf',
          },
        ],
        linkedDecisions: [
          {
            id: 'dec-1',
            title: 'Priorizar Fase 1 operativa',
            decisionDate: '2026-11-18',
            status: 'approved',
          },
        ],
        createdBy: 'user-1',
        createdAt: '2026-11-01T00:00:00Z',
        updatedAt: '2026-11-27T00:00:00Z',
      },
    ]);

    vi.mocked(decisionService.listDecisions).mockResolvedValue([
      {
        id: 'dec-1',
        organizationId: 'org-1',
        projectId: 'prj-1',
        projectName: 'Proyecto Atlas',
        title: 'Priorizar Fase 1 operativa',
        description: 'Validar memoria documental y RBAC antes de integraciones externas.',
        decisionDate: '2026-11-18',
        ownerId: 'user-1',
        ownerName: 'Laura Méndez',
        rationale: 'Reduce riesgo de seguridad y valida adopción real.',
        expectedOutcome: '100% trazabilidad en piloto inicial.',
        status: 'approved',
        linkedDocuments: [],
        createdBy: 'user-1',
        createdAt: '2026-11-18T00:00:00Z',
        updatedAt: '2026-11-18T00:00:00Z',
      },
    ]);

    vi.mocked(processService.listProcesses).mockResolvedValue([
      {
        id: 'proc-1',
        organizationId: 'org-1',
        title: 'Incorporación de nuevos empleados',
        category: 'RRHH y Talento',
        summary: 'Procedimiento oficial de alta operativa e inducción.',
        steps: [
          'Solicitar accesos TI 48 h antes del ingreso',
          'Entregar equipo y políticas en Día 1',
        ],
        ownerId: 'user-1',
        ownerName: 'Laura Méndez',
        status: 'active',
        version: 2,
        linkedDocuments: [],
        createdBy: 'user-1',
        createdAt: '2026-11-10T00:00:00Z',
        updatedAt: '2026-11-20T00:00:00Z',
      },
    ]);
  });

  it('marks all 10 decoupled business services as implemented in SERVICE_REGISTRY', () => {
    expect(SERVICE_REGISTRY.length).toBe(10);
    expect(SERVICE_REGISTRY.every((s) => s.implemented)).toBe(true);
  });

  it('validates project dates, decision rationale, process steps, and multiline parsing', () => {
    const invalidDates = projectFormSchema.safeParse({
      name: 'Proyecto Test',
      status: 'active',
      priority: 'medium',
      startDate: '2026-12-10',
      targetDate: '2026-12-01',
    });
    expect(invalidDates.success).toBe(false);

    const validDecision = decisionFormSchema.safeParse({
      title: 'Acuerdo Comité',
      description: 'Se aprueba política de seguridad',
      decisionDate: '2026-11-27',
      rationale: 'Cumplimiento multi-tenant obligatorio',
      status: 'approved',
    });
    expect(validDecision.success).toBe(true);

    const validProcess = processFormSchema.safeParse({
      title: 'Onboarding',
      category: 'RRHH y Talento',
      summary: 'Guía oficial de ingreso de personal.',
      stepsText: '1. Crear cuentas\n2. Inducción',
      status: 'active',
      version: 1,
    });
    expect(validProcess.success).toBe(true);

    expect(parseMultilineItems('1. Paso uno\n- Paso dos\n\n• Paso tres')).toEqual([
      'Paso uno',
      'Paso dos',
      'Paso tres',
    ]);
  });

  it('renders ProjectsPage with linked decisions/documents and enforces viewer read-only', async () => {
    const { unmount } = render(
      <AppProviders authOverride={buildAuth('owner')}>
        <MemoryRouter initialEntries={['/projects']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Proyecto Atlas/i)).toBeInTheDocument();
    expect(screen.getByText(/Validar 10 manuales de prueba/i)).toBeInTheDocument();
    expect(screen.getByText(/Plan Atlas\.pdf/i)).toBeInTheDocument();
    const newProjectBtn = screen.getByRole('button', { name: /Nuevo proyecto/i });
    expect(newProjectBtn).toBeInTheDocument();

    // Opens right-hand/full-screen SideDrawer on create and closes cleanly on Escape
    fireEvent.click(newProjectBtn);
    expect(await screen.findByRole('dialog', { name: /Registrar nuevo proyecto/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Registrar nuevo proyecto/i })).toBeNull();

    unmount();

    render(
      <AppProviders authOverride={buildAuth('viewer')}>
        <MemoryRouter initialEntries={['/projects']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Proyecto Atlas/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Nuevo proyecto/i })).toBeNull();
  });

  it('renders DecisionsPage and ProcessesPage with real records', async () => {
    const { unmount } = render(
      <AppProviders authOverride={buildAuth('member')}>
        <MemoryRouter initialEntries={['/decisions']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Priorizar Fase 1 operativa/i)).toBeInTheDocument();
    expect(screen.getByText(/Reduce riesgo de seguridad/i)).toBeInTheDocument();

    unmount();

    render(
      <AppProviders authOverride={buildAuth('member')}>
        <MemoryRouter initialEntries={['/processes']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Incorporación de nuevos empleados/i)).toBeInTheDocument();
    expect(screen.getByText(/Solicitar accesos TI 48 h antes del ingreso/i)).toBeInTheDocument();
  });
});
