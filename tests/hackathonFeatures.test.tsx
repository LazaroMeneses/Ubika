import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AppProviders } from '@/app/providers';
import { CommandPalette } from '@/components/ui/CommandPalette';
import { MemoryAlertsBell } from '@/components/ui/MemoryAlertsBell';
import type { AuthContextValue } from '@/features/authentication/auth-context';
import { MemoryKnowledgeGraph } from '@/features/memory/components/MemoryKnowledgeGraph';
import {
  buildPublicMeetingShareUrl,
  MeetingsPage,
  parseMeetingRoomInput,
} from '@/pages/MeetingsPage';
import { aiService } from '@/services/ai.service';
import type { DecisionDetailItem } from '@/services/decision.service';
import type { OrganizationDocumentItem } from '@/services/document.service';
import {
  buildMemoryGraphModel,
  evaluateMemoryHealth,
} from '@/services/memory-intelligence.service';
import type { ProcessDetailItem } from '@/services/process.service';
import type { ProjectDetailItem } from '@/services/project.service';

const MOCK_DOC: OrganizationDocumentItem = {
  id: 'doc-1',
  organizationId: 'org-1',
  sourceId: null,
  sourceName: null,
  title: 'Política Comercial B2B 2026',
  fileName: 'politica-b2b.md',
  mimeType: 'text/markdown',
  fileSizeBytes: 2048,
  storagePath: 'org-1/politica-b2b.md',
  category: 'Finanzas y Legal',
  tags: ['b2b', 'sla'],
  status: 'indexed',
  processingError: null,
  chunkCount: 4,
  checksumSha256: 'abc123',
  uploadedBy: 'user-1',
  uploaderName: 'Ana Gómez',
  createdAt: '2026-11-28T10:00:00Z',
  updatedAt: '2026-11-28T10:00:00Z',
};

const MOCK_LINKED_PROJECT: ProjectDetailItem = {
  id: 'prj-1',
  organizationId: 'org-1',
  name: 'Expansión Enterprise Q4',
  code: 'ENT-Q4',
  description: 'Despliegue corporativo anual',
  status: 'active',
  priority: 'high',
  ownerId: 'user-1',
  ownerName: 'Ana Gómez',
  startDate: '2026-11-01',
  targetDate: '2026-12-15',
  pendingItems: ['Validar SLA'],
  linkedDocuments: [
    {
      id: 'doc-1',
      title: 'Política Comercial B2B 2026',
      fileName: 'politica-b2b.md',
      storagePath: 'org-1/politica-b2b.md',
    },
  ],
  linkedDecisions: [],
  createdBy: 'user-1',
  createdAt: '2026-11-28T10:00:00Z',
  updatedAt: '2026-11-28T10:00:00Z',
};

const MOCK_AT_RISK_PROJECT: ProjectDetailItem = {
  id: 'prj-2',
  organizationId: 'org-1',
  name: 'Portal Auditoría Clientes v2',
  code: 'AUD-V2',
  description: 'Retraso en alcance',
  status: 'at_risk',
  priority: 'critical',
  ownerId: 'user-1',
  ownerName: 'Ana Gómez',
  startDate: '2026-11-10',
  targetDate: null,
  pendingItems: ['Definir plan de mitigación'],
  linkedDocuments: [],
  linkedDecisions: [],
  createdBy: 'user-1',
  createdAt: '2026-11-28T10:00:00Z',
  updatedAt: '2026-11-28T10:00:00Z',
};

const MOCK_SUPERSEDED_DECISION: DecisionDetailItem = {
  id: 'dec-1',
  organizationId: 'org-1',
  projectId: 'prj-1',
  projectName: 'Expansión Enterprise Q4',
  title: 'Conciliación manual por CSV',
  description: 'Esquema anterior manual',
  decisionDate: '2026-10-01',
  ownerId: 'user-1',
  ownerName: 'Ana Gómez',
  rationale: 'Etapa piloto inicial',
  expectedOutcome: null,
  status: 'superseded',
  linkedDocuments: [],
  createdBy: 'user-1',
  createdAt: '2026-10-01T10:00:00Z',
  updatedAt: '2026-11-28T10:00:00Z',
};

const MOCK_PROCESS: ProcessDetailItem = {
  id: 'proc-1',
  organizationId: 'org-1',
  title: 'Onboarding Enterprise 5 días',
  category: 'Operaciones',
  summary: 'Puesta en marcha de cuentas corporativas',
  steps: ['Crear organización', 'Cargar manuales', 'Validar con Copiloto'],
  ownerId: 'user-1',
  ownerName: 'Ana Gómez',
  status: 'active',
  version: 1,
  linkedDocuments: [
    {
      id: 'doc-1',
      title: 'Política Comercial B2B 2026',
      fileName: 'politica-b2b.md',
      storagePath: 'org-1/politica-b2b.md',
    },
  ],
  createdBy: 'user-1',
  createdAt: '2026-11-28T10:00:00Z',
  updatedAt: '2026-11-28T10:00:00Z',
};

describe('Hackathon Differentiator Suite (Graph, Gap Radar, Meeting Capture & Ctrl+K)', () => {
  it('builds a connected graph model with accurate degrees, edges, and alert flags', () => {
    const graph = buildMemoryGraphModel({
      documents: [MOCK_DOC],
      projects: [MOCK_LINKED_PROJECT, MOCK_AT_RISK_PROJECT],
      decisions: [MOCK_SUPERSEDED_DECISION],
      processes: [MOCK_PROCESS],
    });

    expect(graph.nodes).toHaveLength(5);
    // Edges: prj-1 <-> doc-1, dec-1 <-> prj-1, proc-1 <-> doc-1 = 3 unique edges
    expect(graph.edges).toHaveLength(3);
    expect(graph.counts.isolatedNodes).toBe(1); // prj-2 has 0 edges

    const docNode = graph.nodes.find((n) => n.id === 'document:doc-1');
    expect(docNode?.degree).toBe(2);

    const riskNode = graph.nodes.find((n) => n.id === 'project:prj-2');
    expect(riskNode?.isAlert).toBe(true);
  });

  it('detects real proactive memory gaps (unbacked at-risk projects & superseded decisions on active projects)', () => {
    const report = evaluateMemoryHealth({
      documents: [MOCK_DOC],
      projects: [MOCK_LINKED_PROJECT, MOCK_AT_RISK_PROJECT],
      decisions: [MOCK_SUPERSEDED_DECISION],
      processes: [MOCK_PROCESS],
    });

    expect(report.totalEntities).toBe(5);
    const ids = report.findings.map((f) => f.id);
    expect(ids).toContain('at-risk-unbacked-projects');
    expect(ids).toContain('stale-decisions-active-projects');
    expect(report.score).toBeLessThan(85);
  });

  it('extracts structured decisions, projects, and processes from raw meeting notes via fallback', async () => {
    const raw = [
      'Acordamos aprobar el contrato anual con soporte prioritario.',
      'El proyecto Migración Pasarela entra en riesgo por pruebas pendientes.',
      'Definimos el proceso de escalamiento técnico paso a paso.',
    ].join('\n');

    const extracted = await aiService.extractMeetingIntelligence({
      organizationId: 'org-1',
      organizationName: 'Empresa Demo',
      rawNotes: raw,
      meetingTitle: 'Comité Semanal',
    });

    expect(extracted.documentTitle).toBe('Comité Semanal');
    expect(extracted.decisions.length).toBeGreaterThanOrEqual(1);
    expect(extracted.projects[0]?.status).toBe('at_risk');
    expect(extracted.processes.length).toBeGreaterThanOrEqual(1);
    expect(extracted.structuredMarkdown).toContain('# Comité Semanal');
  });

  it('renders interactive MemoryKnowledgeGraph and updates inspector on node click', () => {
    render(
      <MemoryRouter>
        <MemoryKnowledgeGraph
          documents={[MOCK_DOC]}
          projects={[MOCK_LINKED_PROJECT, MOCK_AT_RISK_PROJECT]}
          decisions={[MOCK_SUPERSEDED_DECISION]}
          processes={[MOCK_PROCESS]}
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('img', { name: /grafo interactivo de memoria empresarial conectada/i }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Alertas \(2\)/i }));
    expect(screen.getByText(/vínculos activos/i)).toBeInTheDocument();
  });

  it('renders global Ctrl+K CommandPalette and offers direct Copilot query option', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <CommandPalette open onClose={() => { }} organizationId={undefined} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const input = screen.getByLabelText(/buscar en toda la memoria empresarial/i);
    fireEvent.change(input, { target: { value: 'Auditar proyectos Q4' } });

    expect(
      screen.getByText(/Preguntar a UBIKA: “Auditar proyectos Q4”/i),
    ).toBeInTheDocument();
  });

  it('renders MemoryAlertsBell in header and opens slide-over drawer when clicked', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <MemoryAlertsBell organizationId={undefined} />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const bell = screen.getByRole('button', { name: /salud y alertas de memoria empresarial/i });
    fireEvent.click(bell);

    expect(
      screen.getByRole('dialog', { name: /Alertas y Salud de Memoria/i }),
    ).toBeInTheDocument();
  });

  it('launches a live meeting room, records transcript lines, and generates AI summary on end call', async () => {
    const authMock = {
      isConfigured: false,
      isLoading: false,
      isPasswordRecovery: false,
      session: null,
      user: { id: 'user-1', email: 'ana@ubika.app' } as AuthContextValue['user'],
      profile: {
        id: 'user-1',
        fullName: 'Ana Gómez',
        email: 'ana@ubika.app',
        avatarUrl: null,
        jobTitle: 'CEO',
        department: 'Dirección',
        onboardingCompleted: true,
        defaultOrganizationId: 'org-1',
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
      },
      memberships: [],
      activeMembership: null,
      activeOrganization: {
        id: 'org-1',
        name: 'Ubika Corp',
        slug: 'ubika-corp',
        companySize: '11-50',
        industry: 'SaaS',
        onboardingMetadata: {},
        createdBy: 'user-1',
        createdAt: '2026-11-28T00:00:00Z',
        updatedAt: '2026-11-28T00:00:00Z',
      },
      activeRole: 'owner',
      needsOnboarding: false,
      contextError: null,
      refreshWorkspaceContext: async () => { },
      switchOrganization: async () => { },
      signOut: async () => { },
      clearPasswordRecovery: () => { },
    } satisfies AuthContextValue;

    render(
      <AppProviders authOverride={authMock}>
        <MemoryRouter>
          <MeetingsPage />
        </MemoryRouter>
      </AppProviders>,
    );

    // Phase 1: Lobby -> Open live room
    fireEvent.click(screen.getByRole('button', { name: /Abrir sala en vivo ahora/i }));

    // Phase 2: In Call -> Insert demo transcript & finish with AI
    expect(await screen.findByText(/EN VIVO ·/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Insertar diálogo de ejemplo/i }));
    fireEvent.click(screen.getByRole('button', { name: /Finalizar y resumir con IA/i }));

    // Phase 3: Post-Meeting AI Summary screen
    expect(
      await screen.findByRole('heading', { name: /Resumen y apuntes generados por IA/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Guardar Acta Indexada y Vincular Todo en UBIKA/i }),
    ).toBeInTheDocument();
  });

  it('never leaks localhost when sharing meeting URLs from Android APK and parses full links or codes', () => {
    const androidShareUrl = buildPublicMeetingShareUrl('comite-q4-ab12', 'Comité Q4', {
      protocol: 'https:',
      hostname: 'localhost',
      origin: 'https://localhost',
    });

    expect(androidShareUrl).not.toContain('localhost');
    expect(androidShareUrl).toContain('/meetings?room=comite-q4-ab12');

    expect(parseMeetingRoomInput(androidShareUrl)).toEqual({
      slug: 'comite-q4-ab12',
      title: 'Comité Q4',
    });
    expect(parseMeetingRoomInput('comite-q4-ab12')).toEqual({
      slug: 'comite-q4-ab12',
    });
  });
});
