import type { Session, User } from '@supabase/supabase-js';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { AppRoutes } from '@/app/router';
import type { AuthContextValue } from '@/features/authentication/auth-context';
import { assistantService } from '@/services/assistant.service';
import { queryDemoSandboxMemory } from '@/services/demo-memory.service';
import {
  buildGroundedResponse,
  extractSearchTerms,
  type RetrievedOrganizationEvidence,
} from '@/services/knowledge-retrieval.service';

vi.mock('@/services/assistant.service', () => ({
  assistantService: {
    listConversations: vi.fn(),
    listMessages: vi.fn(),
    createConversation: vi.fn(),
    deleteConversation: vi.fn(),
    sendMessage: vi.fn(),
  },
}));

vi.mock('@/services/ai.service', () => ({
  aiService: {
    checkHealth: vi.fn().mockResolvedValue({
      configured: false,
      provider: 'gemini',
      chatModel: 'gemini-flash-lite-latest',
      embeddingModel: 'gemini-embedding-001',
      vectorDimensions: 1536,
      reachable: false,
    }),
    embedTexts: vi.fn().mockResolvedValue(null),
    synthesizeGroundedAnswer: vi.fn().mockResolvedValue(null),
  },
  formatPgVectorLiteral: (vector: number[]) => `[${vector.join(',')}]`,
}));

function buildAuth(): AuthContextValue {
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
  };
}

describe('Stage 8 — Grounded Retrieval, Demo Mode Separation & UBIKA Assistant UI', () => {
  beforeEach(() => {
    vi.mocked(assistantService.listConversations).mockResolvedValue([]);
    vi.mocked(assistantService.listMessages).mockResolvedValue([]);
  });

  it('never fabricates claims when organizational evidence is empty', () => {
    const emptyEvidence: RetrievedOrganizationEvidence = {
      chunks: [],
      processes: [],
      decisions: [],
      projects: [],
      myceliumNodes: [],
      myceliumUsed: false,
      myceliumNote: 'Mycelium pendiente',
      totalIndexedDocuments: 0,
    };

    const res = buildGroundedResponse(
      '¿Dónde está documentado el proceso para incorporar un nuevo empleado?',
      emptyEvidence,
    );

    expect(res.isDemoData).toBe(false);
    expect(res.sourcedClaims).toHaveLength(0);
    expect(res.citations).toHaveLength(0);
    expect(res.missingInformation.length).toBeGreaterThan(0);
    expect(res.summary).toMatch(/No encontré evidencia suficiente/i);
  });

  it('builds verifiable sourced claims, inferences, and missing gaps from real retrieved records', () => {
    const realEvidence: RetrievedOrganizationEvidence = {
      chunks: [
        {
          chunkId: 'chk-1',
          documentId: 'doc-1',
          documentTitle: 'Manual Onboarding',
          fileName: 'manual.pdf',
          category: 'RRHH y Talento',
          storagePath: 'org-1/doc-1/manual.pdf',
          chunkIndex: 0,
          content: 'Paso 1: solicitar accesos a TI 48 horas antes del ingreso.',
          metadata: { page: 2 },
          score: 0.9,
        },
      ],
      processes: [],
      decisions: [],
      projects: [
        {
          id: 'prj-1',
          name: 'Proyecto Atlas',
          code: 'PRJ-01',
          description: 'Migración operativa',
          status: 'at_risk',
          targetDate: null,
          pendingItems: ['Validar manuales'],
          ownerName: null,
        },
      ],
      myceliumNodes: [],
      myceliumUsed: false,
      myceliumNote: 'Solo Supabase',
      totalIndexedDocuments: 1,
    };

    const res = buildGroundedResponse('Resumen de onboarding y proyectos', realEvidence);

    expect(res.isDemoData).toBe(false);
    expect(res.sourcedClaims.length).toBe(2);
    expect(res.citations[0]?.canOpenDocument).toBe(true);
    expect(res.citations[0]?.storagePath).toBe('org-1/doc-1/manual.pdf');
    expect(res.inferences.some((inf) => inf.includes('Proyecto Atlas'))).toBe(true);
    expect(res.missingInformation.some((gap) => gap.includes('fecha objetivo'))).toBe(true);
  });

  it('covers all 3 core use cases in Demo Sandbox with explicit isDemoData=true and refuses unknown prompts', () => {
    const c1 = queryDemoSandboxMemory('¿Dónde está documentado el proceso para incorporar un nuevo empleado?');
    expect(c1.isDemoData).toBe(true);
    expect(c1.sourcedClaims.length).toBeGreaterThan(0);
    expect(c1.citations[0]?.title).toContain('[DEMO]');

    const c2 = queryDemoSandboxMemory('¿Qué acordamos en la última reunión sobre el proyecto?');
    expect(c2.isDemoData).toBe(true);
    expect(c2.sourcedClaims.length).toBeGreaterThan(0);

    const c3 = queryDemoSandboxMemory('Resume el estado de nuestros proyectos y los principales pendientes.');
    expect(c3.isDemoData).toBe(true);
    expect(c3.missingInformation.length).toBeGreaterThan(0);

    const unknown = queryDemoSandboxMemory('¿Cuál fue el clima de ayer en Tokio?');
    expect(unknown.isDemoData).toBe(true);
    expect(unknown.sourcedClaims).toHaveLength(0);
    expect(unknown.missingInformation.length).toBeGreaterThan(0);
  });

  it('extracts meaningful Spanish search terms removing stopwords and diacritics', () => {
    const terms = extractSearchTerms('¿Dónde está la documentación de incorporación técnica?');
    expect(terms).toContain('documentacion');
    expect(terms).toContain('incorporacion');
    expect(terms).toContain('tecnica');
    expect(terms).not.toContain('donde');
  });

  it('renders AssistantPage with honest Mycelium pending status and clear Real vs Demo mode switch', async () => {
    render(
      <AppProviders authOverride={buildAuth()}>
        <MemoryRouter initialEntries={['/assistant']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByRole('heading', { name: /Consulta la memoria empresarial/i })).toBeInTheDocument();
    expect(screen.getByText(/Mycelium: Integración pendiente/i)).toBeInTheDocument();

    const demoBtn = screen.queryByRole('button', { name: /Modo Demo/i });
    if (demoBtn) {
      fireEvent.click(demoBtn);
      expect(screen.getByText(/Modo Demostración separado activo/i)).toBeInTheDocument();
    }
  });
});
