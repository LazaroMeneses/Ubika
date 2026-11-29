import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Database,
  FileText,
  Library,
  Mic,
  Network,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { SideDrawer } from '@/components/ui/SideDrawer';
import { useAuth } from '@/features/authentication/auth-context';
import { useOrganizationDecisions } from '@/features/decisions/hooks';
import {
  ConnectedSourcesPanel,
  DOCUMENT_CATEGORIES,
  DOCUMENT_STATUS_LABELS,
  DocumentInspectorDrawer,
  DocumentUploaderPanel,
  MeetingCaptureDrawer,
  MemoryKnowledgeGraph,
  useConnectedSources,
  useOrganizationDocuments,
} from '@/features/memory';
import { useOrganizationProcesses } from '@/features/processes/hooks';
import { useOrganizationProjects } from '@/features/projects/hooks';
import type { OrganizationDocumentItem } from '@/services/document.service';
import { enterpriseSeedService } from '@/services/enterprise-seed.service';
import type { DocumentStatus } from '@/types/domain';
import { cn } from '@/utils/cn';
import { toAppError } from '@/utils/errors';
import { canWriteWorkspaceContent, formatFileSize, formatRelativeTime } from '@/utils/format';

type MemoryTab = 'documents' | 'graph' | 'sources';

const STATUS_BADGE: Record<DocumentStatus, BadgeVariant> = {
  indexed: 'verified',
  processing: 'info',
  uploaded: 'neutral',
  failed: 'danger',
};

export function MemoryPage() {
  const { user, activeOrganization, activeRole } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const canUpload = canWriteWorkspaceContent(activeRole);

  const documentsQuery = useOrganizationDocuments(activeOrganization?.id);
  const sourcesQuery = useConnectedSources(activeOrganization?.id);
  const projectsQuery = useOrganizationProjects(activeOrganization?.id);
  const decisionsQuery = useOrganizationDecisions(activeOrganization?.id);
  const processesQuery = useOrganizationProcesses(activeOrganization?.id);

  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<MemoryTab>(
    initialTab === 'graph' ? 'graph' : initialTab === 'sources' ? 'sources' : 'documents',
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DocumentStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [selectedDocumentId, setSelectedDocumentId] = useState<string | null>(null);
  const [isUploadDrawerOpen, setIsUploadDrawerOpen] = useState(false);
  const [isMeetingDrawerOpen, setIsMeetingDrawerOpen] = useState(false);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  useEffect(() => {
    const requested = searchParams.get('tab');
    if (requested === 'graph' || requested === 'sources' || requested === 'documents') {
      setActiveTab(requested);
    }
  }, [searchParams]);

  function selectTab(tab: MemoryTab) {
    setActiveTab(tab);
    if (tab === 'documents') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab }, { replace: true });
    }
  }

  async function handleSeedEnterpriseCase() {
    if (!activeOrganization || !user) return;
    setSeedError(null);
    setActionBanner(null);
    setIsSeeding(true);
    try {
      const res = await enterpriseSeedService.seedRealisticEnterpriseCase({
        organizationId: activeOrganization.id,
        userId: user.id,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['memory', 'documents'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'decisions'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'processes'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setActionBanner(
        `Caso empresarial cargado: ${res.documentsCreated} documentos indexados, ${res.projectsCreated} proyectos, ${res.decisionsCreated} decisiones y ${res.processesCreated} procesos interconectados.`,
      );
      selectTab('graph');
    } catch (err) {
      setSeedError(toAppError(err).message);
    } finally {
      setIsSeeding(false);
    }
  }

  const documents = useMemo(() => documentsQuery.data ?? [], [documentsQuery.data]);
  const sources = useMemo(() => sourcesQuery.data ?? [], [sourcesQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const decisions = useMemo(() => decisionsQuery.data ?? [], [decisionsQuery.data]);
  const processes = useMemo(() => processesQuery.data ?? [], [processesQuery.data]);

  const statusCounts = useMemo(() => {
    const counts = { total: documents.length, indexed: 0, processing: 0, uploaded: 0, failed: 0 };
    for (const d of documents) {
      counts[d.status] += 1;
    }
    return counts;
  }, [documents]);

  const filteredDocuments = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return documents.filter((doc) => {
      if (statusFilter !== 'all' && doc.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && (doc.category ?? 'General') !== categoryFilter) return false;
      if (!q) return true;
      return (
        doc.title.toLowerCase().includes(q) ||
        doc.fileName.toLowerCase().includes(q) ||
        (doc.category ?? '').toLowerCase().includes(q) ||
        doc.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [categoryFilter, documents, searchTerm, statusFilter]);

  const selectedDocument: OrganizationDocumentItem | null = useMemo(
    () => documents.find((d) => d.id === selectedDocumentId) ?? null,
    [documents, selectedDocumentId],
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col gap-3 border-b border-border-subtle pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="verified">Memory · Almacenamiento privado RLS</Badge>
            <Badge variant="neutral" className="font-mono">
              {statusCounts.indexed}/{statusCounts.total} indexados
            </Badge>
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">
            Memoria documental y relacional
          </h1>
          <p className="max-w-2xl text-sm text-ink-secondary">
            Incorpora documentos, captura reuniones con voz e inspecciona el grafo vivo de{' '}
            <strong className="font-semibold text-navy">
              {activeOrganization?.name ?? 'tu organización'}
            </strong>{' '}
            con trazabilidad completa hacia cada fragmento.
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          <Button
            variant="secondary"
            size="sm"
            className="h-10 w-full sm:h-8 sm:w-auto"
            onClick={() => {
              void documentsQuery.refetch();
              void sourcesQuery.refetch();
              void projectsQuery.refetch();
              void decisionsQuery.refetch();
              void processesQuery.refetch();
            }}
            isLoading={documentsQuery.isFetching && !documentsQuery.isLoading}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Actualizar
          </Button>
          {canUpload && (
            <>
              <Button
                variant="secondary"
                size="sm"
                className="h-10 w-full sm:h-8 sm:w-auto"
                onClick={() => setIsMeetingDrawerOpen(true)}
              >
                <Mic className="h-3.5 w-3.5 text-electric" />
                Capturar reunión / voz
              </Button>
              <Button
                size="sm"
                className="h-10 w-full sm:h-8 sm:w-auto"
                onClick={() => setIsUploadDrawerOpen(true)}
              >
                <Plus className="h-4 w-4" />
                Subir documento
              </Button>
            </>
          )}
        </div>
      </header>

      {actionBanner && <Alert variant="success">{actionBanner}</Alert>}
      {seedError && <Alert variant="danger">{seedError}</Alert>}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="Vistas del módulo Memory"
        className="grid grid-cols-3 gap-1.5 border-b border-border-subtle pb-2.5 sm:flex"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'documents'}
          onClick={() => selectTab('documents')}
          className={cn(
            'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors cursor-pointer sm:h-9 sm:rounded-lg sm:px-3.5',
            activeTab === 'documents'
              ? 'bg-navy text-cloud'
              : 'bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-navy sm:bg-transparent',
          )}
        >
          <FileText className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Documentos ({statusCounts.total})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'graph'}
          onClick={() => selectTab('graph')}
          className={cn(
            'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors cursor-pointer sm:h-9 sm:rounded-lg sm:px-3.5',
            activeTab === 'graph'
              ? 'bg-navy text-cloud'
              : 'bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-navy sm:bg-transparent',
          )}
        >
          <Network className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Grafo vivo</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'sources'}
          onClick={() => selectTab('sources')}
          className={cn(
            'inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors cursor-pointer sm:h-9 sm:rounded-lg sm:px-3.5',
            activeTab === 'sources'
              ? 'bg-navy text-cloud'
              : 'bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-navy sm:bg-transparent',
          )}
        >
          <Database className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Fuentes ({sources.length})</span>
        </button>
      </div>

      {activeTab === 'documents' ? (
        <div className="space-y-6">
          {!canUpload && (
            <Alert variant="info">
              Tu rol actual es <strong>Lector</strong>. Puedes consultar documentos, metadatos y
              fragmentos indexados de la organización, pero no subir ni eliminar archivos.
            </Alert>
          )}

          {/* Filter Bar */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por título, archivo o etiqueta..."
                aria-label="Buscar documentos"
                className="h-10 w-full rounded-xl border border-border-subtle bg-surface pl-9 pr-3 text-sm text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20 sm:h-9 sm:rounded-lg sm:text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <select
                aria-label="Filtrar por estado"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | DocumentStatus)}
                className="h-10 min-w-0 rounded-xl border border-border-subtle bg-surface px-2.5 text-xs text-navy focus:border-electric focus:outline-none sm:h-9 sm:rounded-lg"
              >
                <option value="all">Todos los estados ({statusCounts.total})</option>
                <option value="indexed">Indexed ({statusCounts.indexed})</option>
                <option value="processing">Processing ({statusCounts.processing})</option>
                <option value="uploaded">Uploaded ({statusCounts.uploaded})</option>
                <option value="failed">Failed ({statusCounts.failed})</option>
              </select>

              <select
                aria-label="Filtrar por categoría"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-10 min-w-0 rounded-xl border border-border-subtle bg-surface px-2.5 text-xs text-navy focus:border-electric focus:outline-none sm:h-9 sm:rounded-lg"
              >
                <option value="all">Todas las categorías</option>
                {DOCUMENT_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.value}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {documentsQuery.error && (
            <Alert variant="danger">{toAppError(documentsQuery.error).message}</Alert>
          )}

          {/* Document List */}
          {documentsQuery.isLoading ? (
            <Card>
              <CardContent className="space-y-3 py-5">
                <div className="h-12 animate-pulse rounded-lg bg-surface-subtle" />
                <div className="h-12 animate-pulse rounded-lg bg-surface-subtle" />
                <div className="h-12 animate-pulse rounded-lg bg-surface-subtle" />
              </CardContent>
            </Card>
          ) : filteredDocuments.length === 0 ? (
            <div className="space-y-4">
              <EmptyState
                icon={<Library className="h-5 w-5" />}
                title={
                  documents.length === 0
                    ? 'Aún no hay documentos en la memoria empresarial'
                    : 'Ningún documento coincide con los filtros actuales'
                }
                description={
                  documents.length === 0
                    ? 'Sube tu primer manual operativo, captura una reunión con voz o carga un caso empresarial completo de ejemplo en 1 clic.'
                    : 'Ajusta el término de búsqueda o los filtros de estado y categoría.'
                }
              />
              {documents.length === 0 && canUpload && (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setIsMeetingDrawerOpen(true)}
                  >
                    <Mic className="h-3.5 w-3.5 text-electric" />
                    Capturar reunión con voz
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => void handleSeedEnterpriseCase()}
                    isLoading={isSeeding}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Cargar caso empresarial realista (1 clic)
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <Card>
              <CardContent className="divide-y divide-border-subtle p-0">
                {filteredDocuments.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setSelectedDocumentId(doc.id)}
                    className="flex w-full flex-col gap-2.5 px-4 py-4 text-left transition-colors hover:bg-cloud active:bg-cloud sm:flex-row sm:items-center sm:justify-between sm:px-5 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                        <span className="line-clamp-2 break-words text-sm font-semibold text-navy sm:truncate">
                          {doc.title}
                        </span>
                        <Badge variant={STATUS_BADGE[doc.status]}>
                          {DOCUMENT_STATUS_LABELS[doc.status]}
                        </Badge>
                        {doc.category && <Badge variant="neutral">{doc.category}</Badge>}
                      </div>
                      <p className="break-words font-mono text-[11px] text-ink-muted sm:truncate">
                        {doc.fileName} · {formatFileSize(doc.fileSizeBytes)} · {doc.chunkCount}{' '}
                        fragmentos · {doc.uploaderName}
                      </p>
                      {doc.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {doc.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                      {doc.status === 'failed' && doc.processingError && (
                        <p className="text-xs text-danger">{doc.processingError}</p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border-subtle/60 pt-2 text-xs text-ink-muted sm:justify-end sm:border-t-0 sm:pt-0">
                      <span className="font-mono text-[11px]">
                        {formatRelativeTime(doc.createdAt)}
                      </span>
                      <span className="font-medium text-electric-dark">Inspeccionar →</span>
                    </div>
                  </button>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      ) : activeTab === 'graph' ? (
        <MemoryKnowledgeGraph
          documents={documents}
          projects={projects}
          decisions={decisions}
          processes={processes}
          isLoading={
            documentsQuery.isLoading ||
            projectsQuery.isLoading ||
            decisionsQuery.isLoading ||
            processesQuery.isLoading
          }
          onInspectDocument={(docId) => setSelectedDocumentId(docId)}
          onSeedDemoCase={canUpload ? () => void handleSeedEnterpriseCase() : undefined}
          isSeeding={isSeeding}
        />
      ) : (
        <ConnectedSourcesPanel sources={sources} isLoading={sourcesQuery.isLoading} />
      )}

      {canUpload && (
        <SideDrawer
          open={isUploadDrawerOpen}
          onClose={() => setIsUploadDrawerOpen(false)}
          title="Incorporar documento a la memoria"
          description="Sube archivos al bucket privado de tu organización y extrae fragmentos trazables con procesadores verificados."
          badge={<Badge variant="verified">Memory · Almacenamiento privado</Badge>}
          closeLabel="Cerrar panel de subida de documento"
        >
          <DocumentUploaderPanel
            embedded
            sources={sources}
            onCancel={() => setIsUploadDrawerOpen(false)}
            onUploaded={(docId) => {
              setIsUploadDrawerOpen(false);
              setSelectedDocumentId(docId);
            }}
          />
        </SideDrawer>
      )}

      {canUpload && activeOrganization && user && (
        <MeetingCaptureDrawer
          open={isMeetingDrawerOpen}
          onClose={() => setIsMeetingDrawerOpen(false)}
          organizationId={activeOrganization.id}
          organizationName={activeOrganization.name}
          userId={user.id}
          onCompleted={(msg) => {
            setActionBanner(msg);
            selectTab('graph');
          }}
        />
      )}

      {selectedDocument && (
        <DocumentInspectorDrawer
          key={selectedDocument.id}
          document={selectedDocument}
          onClose={() => setSelectedDocumentId(null)}
          onDeleted={() => setSelectedDocumentId(null)}
        />
      )}
    </div>
  );
}
