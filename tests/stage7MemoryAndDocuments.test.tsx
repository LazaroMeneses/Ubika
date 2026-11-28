import type { Session, User } from '@supabase/supabase-js';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppProviders } from '@/app/providers';
import { AppRoutes } from '@/app/router';
import type { AuthContextValue } from '@/features/authentication/auth-context';
import { parseTagsInput } from '@/features/memory/schemas';
import { documentService } from '@/services/document.service';
import {
  chunkExtractedSegments,
  extractAndChunkFile,
  splitMarkdownSegments,
  validateDocumentFile,
} from '@/services/file-processing.service';
import type { OrganizationRole } from '@/types/domain';
import { formatFileSize } from '@/utils/format';

vi.mock('@/services/document.service', () => ({
  documentService: {
    listDocuments: vi.fn(),
    listConnectedSources: vi.fn(),
    listDocumentChunks: vi.fn(),
    uploadAndProcessDocument: vi.fn(),
    reprocessDocument: vi.fn(),
    updateDocumentMetadata: vi.fn(),
    deleteDocumentSafely: vi.fn(),
    createSignedDownloadUrl: vi.fn(),
    createConnectedSource: vi.fn(),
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

describe('Stage 7 — Verified File Processing, Chunk Traceability & Memory UI', () => {
  beforeEach(() => {
    vi.mocked(documentService.listDocuments).mockResolvedValue([
      {
        id: 'doc-1',
        organizationId: 'org-1',
        sourceId: 'src-1',
        sourceName: 'Documentos internos UBIKA',
        title: 'Manual de Incorporación 2026',
        fileName: 'manual-onboarding.md',
        mimeType: 'text/markdown',
        fileSizeBytes: 2450,
        storagePath: 'org-1/doc-1/manual-onboarding.md',
        category: 'RRHH y Talento',
        tags: ['onboarding', 'rrhh'],
        status: 'indexed',
        processingError: null,
        chunkCount: 2,
        checksumSha256: 'a'.repeat(64),
        uploadedBy: 'user-1',
        uploaderName: 'Laura Méndez',
        createdAt: '2026-11-27T18:00:00Z',
        updatedAt: '2026-11-27T18:05:00Z',
      },
    ]);

    vi.mocked(documentService.listConnectedSources).mockResolvedValue([
      {
        id: 'src-1',
        organizationId: 'org-1',
        sourceType: 'manual_upload',
        name: 'Documentos internos UBIKA',
        status: 'active',
        configMetadata: {},
        lastSyncedAt: null,
        createdAt: '2026-11-27T17:00:00Z',
      },
    ]);

    vi.mocked(documentService.listDocumentChunks).mockResolvedValue([
      {
        id: 'chk-1',
        documentId: 'doc-1',
        chunkIndex: 0,
        content: 'Paso 1: Solicitar accesos TI 48 horas antes del ingreso del colaborador.',
        tokenCount: 16,
        metadata: { section: 'Preparación previa', file_name: 'manual-onboarding.md' },
        createdAt: '2026-11-27T18:05:00Z',
      },
    ]);
  });

  it('validates supported formats (PDF, DOCX, TXT, MD) and rejects unsupported binaries', () => {
    const mdFile = new File(['# Manual\nContenido'], 'guia.md', { type: '' });
    expect(validateDocumentFile(mdFile).canonicalMimeType).toBe('text/markdown');

    const pdfFile = new File(['%PDF-1.4'], 'contrato.pdf', { type: 'application/pdf' });
    expect(validateDocumentFile(pdfFile).format).toBe('pdf');

    const exeFile = new File(['binary'], 'installer.exe', { type: 'application/octet-stream' });
    expect(() => validateDocumentFile(exeFile)).toThrow(/Formato no soportado/i);

    const emptyFile = new File([], 'vacio.txt', { type: 'text/plain' });
    expect(() => validateDocumentFile(emptyFile)).toThrow(/vacío/i);
  });

  it('extracts Markdown sections and produces traceable chunks with metadata', async () => {
    const content = [
      '# Incorporación de Empleados',
      'Antes del primer día, Operaciones coordina accesos con TI y entrega de laptop.',
      '',
      '## Día 1 y Semana 1',
      'Se realiza sesión de bienvenida, lectura de políticas y asignación de mentor.',
    ].join('\n');

    const file = new File([content], 'onboarding.md', { type: 'text/markdown' });
    const extracted = await extractAndChunkFile(file);

    expect(extracted.format).toBe('md');
    expect(extracted.extractor).toBe('utf8_markdown_sections');
    expect(extracted.chunks.length).toBe(2);
    expect(extracted.chunks[0]?.metadata.section).toBe('Incorporación de Empleados');
    expect(extracted.chunks[1]?.metadata.section).toBe('Día 1 y Semana 1');
    expect(extracted.chunks[0]?.metadata.file_name).toBe('onboarding.md');
  });

  it('splits large paragraphs into overlapping chunks preserving page numbers', () => {
    const longText = Array.from({ length: 40 }, (_, i) => `Oración operativa número ${i + 1}.`).join(
      ' ',
    );
    const chunks = chunkExtractedSegments([{ text: longText, page: 3 }], {
      fileName: 'manual.pdf',
      extractor: 'pdfjs-dist',
      maxChars: 300,
      overlapChars: 60,
    });

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.metadata.page === 3)).toBe(true);
    expect(chunks[0]?.chunkIndex).toBe(0);
    expect(chunks[1]?.chunkIndex).toBe(1);
    expect(splitMarkdownSegments('   ').length).toBe(0);
  });

  it('normalizes tags and file sizes cleanly', () => {
    expect(parseTagsInput(' Onboarding, RRHH, onboarding,  Procesos ')).toEqual([
      'onboarding',
      'rrhh',
      'procesos',
    ]);
    expect(formatFileSize(512)).toBe('512 B');
    expect(formatFileSize(2048)).toBe('2.0 KB');
  });

  it('renders Memory page with indexed document, inspector chunks, and enforces viewer read-only', async () => {
    const { unmount } = render(
      <AppProviders authOverride={buildAuth('owner')}>
        <MemoryRouter initialEntries={['/memory']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Manual de Incorporación 2026/i)).toBeInTheDocument();
    const uploadBtn = screen.getByRole('button', { name: /Subir documento/i });
    expect(uploadBtn).toBeInTheDocument();

    // Open upload SideDrawer & verify content
    fireEvent.click(uploadBtn);
    expect(await screen.findByRole('dialog', { name: /Incorporar documento a la memoria/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cerrar panel de subida de documento/i }));

    // Open document inspector & inspect chunks
    fireEvent.click(screen.getByText(/Manual de Incorporación 2026/i));
    fireEvent.click(await screen.findByRole('button', { name: /Fragmentos \(2\)/i }));
    expect(
      await screen.findByText(/Paso 1: Solicitar accesos TI 48 horas antes/i),
    ).toBeInTheDocument();

    unmount();

    // Viewer should not see upload button or drawer
    render(
      <AppProviders authOverride={buildAuth('viewer')}>
        <MemoryRouter initialEntries={['/memory']}>
          <AppRoutes />
        </MemoryRouter>
      </AppProviders>,
    );

    expect(await screen.findByText(/Manual de Incorporación 2026/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Subir documento/i })).toBeNull();
    expect(screen.getByText(/Tu rol actual es/i)).toBeInTheDocument();
  });
});
