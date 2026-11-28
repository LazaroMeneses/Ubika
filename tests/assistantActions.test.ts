import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAIProvider } from '../api/_lib/ai-provider';
import {
  assistantActionsService,
  slugifyReportFilename,
  type ExecutedAssistantAction,
} from '@/services/assistant-actions.service';
import { decisionService } from '@/services/decision.service';
import { documentService } from '@/services/document.service';
import { processService } from '@/services/process.service';
import { projectService, type ProjectDetailItem } from '@/services/project.service';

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
    uploadAndProcessDocument: vi.fn(),
  },
}));

vi.mock('@/services/user.service', () => ({
  userService: {
    listOrganizationMembers: vi.fn(),
  },
}));

const SAMPLE_PROJECT: ProjectDetailItem = {
  id: 'prj-web-1',
  organizationId: 'org-1',
  name: 'Desarrollo de página web',
  code: 'WEB-01',
  description: 'Sitio corporativo UBIKA',
  status: 'active',
  priority: 'high',
  ownerId: 'user-owner',
  ownerName: 'Lázaro Meneses',
  startDate: '2026-11-01',
  targetDate: '2026-12-13',
  pendingItems: ['Definir arquitectura', 'Configurar dominio'],
  linkedDocuments: [
    {
      id: 'doc-spec-1',
      title: 'Especificación Web',
      fileName: 'spec.pdf',
      storagePath: 'org-1/doc-spec-1/spec.pdf',
    },
  ],
  linkedDecisions: [],
  createdBy: 'user-owner',
  createdAt: '2026-11-01T10:00:00Z',
  updatedAt: '2026-11-20T10:00:00Z',
};

describe('UBIKA Agentic Assistant — Actions, RBAC, Delete Safeguards & Executive Reports', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(projectService.listProjects).mockResolvedValue([SAMPLE_PROJECT]);
    vi.mocked(decisionService.listDecisions).mockResolvedValue([]);
    vi.mocked(processService.listProcesses).mockResolvedValue([]);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('slugifies executive report filenames removing Spanish diacritics and unsafe characters', () => {
    const file = slugifyReportFilename('Informe Estratégico Q4 — Revisión de Proyectos!');
    expect(file).toMatch(/^informe-estrategico-q4-revision-de-proyectos-\d{4}-\d{2}-\d{2}\.md$/);

    const fallback = slugifyReportFilename('   !!!   ');
    expect(fallback).toMatch(/^reporte-ubika-\d{4}-\d{2}-\d{2}\.md$/);
  });

  it('blocks ALL write and delete actions for viewer role without calling any mutation service', async () => {
    const results = await assistantActionsService.executeProposedActions({
      organizationId: 'org-1',
      userId: 'user-viewer',
      userRole: 'viewer',
      actions: [
        { type: 'create_project', name: 'Intento no autorizado' },
        { type: 'update_project', targetId: 'prj-web-1', status: 'completed' },
        { type: 'delete_project', targetId: 'prj-web-1', targetLabel: 'Desarrollo de página web' },
        { type: 'create_decision', title: 'Acuerdo', description: 'Detalle' },
        { type: 'create_process', title: 'Proceso', summary: 'Resumen', steps: ['Paso 1'] },
      ],
    });

    expect(results).toHaveLength(5);
    expect(results.every((r) => r.status === 'blocked')).toBe(true);
    expect(projectService.listProjects).not.toHaveBeenCalled();
    expect(projectService.createProject).not.toHaveBeenCalled();
    expect(projectService.updateProject).not.toHaveBeenCalled();
    expect(projectService.deleteProject).not.toHaveBeenCalled();
    expect(decisionService.createDecision).not.toHaveBeenCalled();
    expect(processService.createProcess).not.toHaveBeenCalled();
  });

  it('allows member role to create/update records preserving linked documents, while blocking deletions', async () => {
    vi.mocked(projectService.createProject).mockResolvedValue('prj-new-2');
    vi.mocked(projectService.updateProject).mockResolvedValue(undefined);
    vi.mocked(decisionService.createDecision).mockResolvedValue('dec-new-1');
    vi.mocked(processService.createProcess).mockResolvedValue('proc-new-1');

    const results = await assistantActionsService.executeProposedActions({
      organizationId: 'org-1',
      userId: 'user-member',
      userRole: 'member',
      actions: [
        {
          type: 'update_project',
          targetId: 'prj-web-1',
          addPendingItems: ['Pruebas móviles', 'Definir arquitectura'],
          removePendingItems: ['Configurar dominio'],
          targetDate: '2026-12-20',
        },
        {
          type: 'create_project',
          name: 'Portal de Clientes',
          priority: 'high',
          targetDate: '2027-01-15',
          pendingItems: ['Levantar requerimientos'],
        },
        {
          type: 'create_decision',
          title: 'Adoptar despliegue continuo',
          description: 'Publicar en Vercel tras validación CI.',
          rationale: 'Reduce errores manuales.',
        },
        {
          type: 'create_process',
          title: 'Onboarding técnico',
          category: 'Tecnología y TI',
          summary: 'Incorporación estándar de ingenieros.',
          steps: ['Crear cuentas', 'Entregar guía', 'Asignar mentor'],
        },
        {
          type: 'delete_project',
          targetId: 'prj-web-1',
          targetLabel: 'Desarrollo de página web',
        },
      ],
    });

    expect(results.map((r) => r.status)).toEqual([
      'executed',
      'executed',
      'executed',
      'executed',
      'blocked',
    ]);

    // Verify update_project merged pending items deduplicated & kept existing linkedDocuments
    expect(projectService.updateProject).toHaveBeenCalledWith(
      'prj-web-1',
      expect.objectContaining({
        organizationId: 'org-1',
        actorId: 'user-member',
        targetDate: '2026-12-20',
        pendingItems: ['Definir arquitectura', 'Pruebas móviles'],
        documentIds: ['doc-spec-1'],
      }),
    );

    expect(projectService.createProject).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Portal de Clientes',
        priority: 'high',
        targetDate: '2027-01-15',
      }),
    );
    expect(decisionService.createDecision).toHaveBeenCalledTimes(1);
    expect(processService.createProcess).toHaveBeenCalledTimes(1);
    expect(projectService.deleteProject).not.toHaveBeenCalled();
  });

  it('NEVER auto-deletes for owner/admin — returns pending_confirmation until executeConfirmedDeletion is called', async () => {
    vi.mocked(projectService.deleteProject).mockResolvedValue(undefined);

    const results = await assistantActionsService.executeProposedActions({
      organizationId: 'org-1',
      userId: 'user-owner',
      userRole: 'owner',
      actions: [
        {
          type: 'delete_project',
          targetLabel: 'Desarrollo de página web',
        },
      ],
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.status).toBe('pending_confirmation');
    expect(results[0]?.entityId).toBe('prj-web-1');
    expect(results[0]?.entityLabel).toBe('Desarrollo de página web');
    expect(projectService.deleteProject).not.toHaveBeenCalled();

    // Non-manager cannot bypass confirmed deletion
    await expect(
      assistantActionsService.executeConfirmedDeletion({
        organizationId: 'org-1',
        userId: 'user-member',
        userRole: 'member',
        action: results[0] as ExecutedAssistantAction,
      }),
    ).rejects.toThrow(/Owner o Admin/i);
    expect(projectService.deleteProject).not.toHaveBeenCalled();

    // Explicit owner confirmation executes the deletion
    await assistantActionsService.executeConfirmedDeletion({
      organizationId: 'org-1',
      userId: 'user-owner',
      userRole: 'owner',
      action: results[0] as ExecutedAssistantAction,
    });
    expect(projectService.deleteProject).toHaveBeenCalledWith(
      'org-1',
      'prj-web-1',
      'Desarrollo de página web',
      'user-owner',
    );
  });

  it('saves generated Markdown reports directly to Memory via documentService', async () => {
    vi.mocked(documentService.uploadAndProcessDocument).mockResolvedValue({
      documentId: 'doc-rep-1',
      chunkCount: 3,
      status: 'indexed',
      processingError: null,
    });

    const saved = await assistantActionsService.saveReportToMemory({
      organizationId: 'org-1',
      userId: 'user-owner',
      report: {
        title: 'Reporte Ejecutivo Mensual',
        category: 'Dirección',
        markdown: '# Reporte Ejecutivo Mensual\n\nTodo al día.',
      },
    });

    expect(saved).toEqual({ documentId: 'doc-rep-1', chunkCount: 3 });
    expect(documentService.uploadAndProcessDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        userId: 'user-owner',
        title: 'Reporte Ejecutivo Mensual',
        category: 'Dirección',
        tags: ['reporte', 'ubika-assistant'],
        file: expect.any(File),
      }),
    );
  });

  it('parses valid actions and reports from Gemini, strips invalid action types, and strips all actions for viewer role', async () => {
    process.env.GEMINI_API_KEY = 'test-server-only-key';

    const fakePayload = {
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  summary: 'Actualicé el proyecto y preparé el reporte ejecutivo.',
                  sourcedClaims: [],
                  inferences: [],
                  missingInformation: [],
                  actions: [
                    {
                      type: 'update_project',
                      targetId: 'prj-web-1',
                      addPendingItems: ['Revisar SEO técnico'],
                    },
                    {
                      type: 'drop_database',
                      targetId: 'illegal',
                    },
                  ],
                  report: {
                    title: 'Estado Operativo de Proyectos',
                    category: 'Dirección',
                    markdown: '# Estado Operativo\n\n- Desarrollo de página web: Activo',
                  },
                }),
              },
            ],
          },
        },
      ],
    };

    const provider = getAIProvider();

    // Owner call keeps valid action + strips invalid action + keeps report
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(fakePayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const ownerResult = await provider.synthesizeGroundedAnswer({
      organizationName: 'Acme',
      query: 'Agrega pendiente SEO y haz un reporte',
      evidence: [],
      conversationHistory: [],
      userRole: 'owner',
    });

    expect(ownerResult.actions).toHaveLength(1);
    expect(ownerResult.actions[0]?.type).toBe('update_project');
    expect(ownerResult.actions[0]?.addPendingItems).toEqual(['Revisar SEO técnico']);
    expect(ownerResult.report?.title).toBe('Estado Operativo de Proyectos');

    // Viewer call strips ALL write actions server-side, while preserving executive report
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(fakePayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const viewerResult = await provider.synthesizeGroundedAnswer({
      organizationName: 'Acme',
      query: 'Agrega pendiente SEO y haz un reporte',
      evidence: [],
      conversationHistory: [],
      userRole: 'viewer',
    });

    expect(viewerResult.actions).toEqual([]);
    expect(viewerResult.report?.title).toBe('Estado Operativo de Proyectos');
  });
});
