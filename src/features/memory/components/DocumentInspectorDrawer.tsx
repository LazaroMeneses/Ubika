import { useState, type FormEvent } from 'react';
import {
  Download,
  FileText,
  Layers,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useAuth } from '@/features/authentication/auth-context';
import { DOCUMENT_CATEGORIES, DOCUMENT_STATUS_LABELS } from '@/features/memory/constants';
import {
  useDeleteDocumentMutation,
  useDocumentChunks,
  useReprocessDocumentMutation,
  useUpdateDocumentMetadataMutation,
} from '@/features/memory/hooks';
import { parseTagsInput, updateDocumentMetadataSchema } from '@/features/memory/schemas';
import {
  documentService,
  type OrganizationDocumentItem,
} from '@/services/document.service';
import type { DocumentStatus } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import {
  canManageOrganization,
  formatFileSize,
  formatRelativeTime,
  formatShortDate,
} from '@/utils/format';

const STATUS_BADGE_VARIANT: Record<DocumentStatus, BadgeVariant> = {
  indexed: 'verified',
  processing: 'info',
  uploaded: 'neutral',
  failed: 'danger',
};

interface DocumentInspectorDrawerProps {
  document: OrganizationDocumentItem;
  onClose: () => void;
  onDeleted: () => void;
}

export function DocumentInspectorDrawer({
  document: doc,
  onClose,
  onDeleted,
}: DocumentInspectorDrawerProps) {
  const { user, activeRole } = useAuth();
  const chunksQuery = useDocumentChunks(doc.organizationId, doc.id);
  const updateMetadataMutation = useUpdateDocumentMetadataMutation();
  const reprocessMutation = useReprocessDocumentMutation();
  const deleteMutation = useDeleteDocumentMutation();

  const canModify =
    canManageOrganization(activeRole) || (activeRole === 'member' && doc.uploadedBy === user?.id);

  const [activeView, setActiveView] = useState<'metadata' | 'chunks'>('metadata');
  const [title, setTitle] = useState(doc.title);
  const [category, setCategory] = useState(doc.category ?? 'General');
  const [tagsInput, setTagsInput] = useState(doc.tags.join(', '));
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; message: string } | null>(
    null,
  );
  const [isDownloading, setIsDownloading] = useState(false);

  async function handleSaveMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !canModify) return;
    setFeedback(null);

    const parsed = updateDocumentMetadataSchema.safeParse({ title, category, tagsInput });
    if (!parsed.success) {
      setFeedback({
        type: 'danger',
        message: parsed.error.issues[0]?.message ?? 'Metadatos inválidos.',
      });
      return;
    }

    try {
      await updateMetadataMutation.mutateAsync({
        organizationId: doc.organizationId,
        documentId: doc.id,
        actorId: user.id,
        title: parsed.data.title,
        category: parsed.data.category,
        tags: parseTagsInput(parsed.data.tagsInput),
      });
      setFeedback({ type: 'success', message: 'Clasificación y metadatos guardados.' });
    } catch (err) {
      setFeedback({ type: 'danger', message: toAppError(err).message });
    }
  }

  async function handleOpenOriginal() {
    setFeedback(null);
    setIsDownloading(true);
    try {
      const signedUrl = await documentService.createSignedDownloadUrl(doc.storagePath, 120);
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({ type: 'danger', message: toAppError(err).message });
    } finally {
      setIsDownloading(false);
    }
  }

  async function handleReprocess() {
    if (!user || !canModify) return;
    setFeedback(null);
    try {
      const result = await reprocessMutation.mutateAsync({ doc, actorId: user.id });
      if (result.status === 'indexed') {
        setFeedback({
          type: 'success',
          message: `Reprocesamiento completado: ${result.chunkCount} fragmentos indexados.`,
        });
      } else {
        setFeedback({
          type: 'danger',
          message: result.processingError ?? 'El reprocesamiento falló.',
        });
      }
    } catch (err) {
      setFeedback({ type: 'danger', message: toAppError(err).message });
    }
  }

  async function handleDelete() {
    if (!canModify) return;
    const confirmed = window.confirm(
      `¿Confirmas eliminar "${doc.title}"? Se eliminarán sus fragmentos indexados del motor de búsqueda y se registrará la eliminación en activity_logs.`,
    );
    if (!confirmed) return;

    setFeedback(null);
    try {
      await deleteMutation.mutateAsync(doc);
      onDeleted();
    } catch (err) {
      setFeedback({ type: 'danger', message: toAppError(err).message });
    }
  }

  return (
    <div
      className="keyboard-safe-dialog fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end"
      role="dialog"
      aria-modal="true"
    >
      <div className="fixed inset-0 bg-navy/45 backdrop-blur-[2px]" onClick={onClose} />
      <div className="keyboard-safe-sheet safe-pb relative flex h-[92dvh] w-full max-w-xl flex-col rounded-t-2xl bg-surface shadow-[var(--shadow-elevated)] sm:safe-pt sm:h-full sm:rounded-none">
        {/* Mobile Sheet Handle */}
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border-strong sm:hidden" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border-subtle px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={STATUS_BADGE_VARIANT[doc.status]}>
                {DOCUMENT_STATUS_LABELS[doc.status]}
              </Badge>
              <span className="font-mono text-[11px] text-ink-muted">
                {doc.chunkCount} fragmentos
              </span>
            </div>
            <h2 className="line-clamp-2 break-words font-sans text-base font-bold text-navy sm:truncate">
              {doc.title}
            </h2>
            <p className="truncate font-mono text-[11px] text-ink-muted">{doc.fileName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar inspector de documento"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-ink-secondary hover:bg-surface-subtle hover:text-navy cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Action Strip */}
        <div className="flex flex-col gap-2.5 border-b border-border-subtle bg-cloud px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5 sm:py-2.5">
          <div className="grid grid-cols-2 rounded-lg border border-border-subtle bg-surface p-0.5 sm:inline-flex">
            <button
              type="button"
              onClick={() => setActiveView('metadata')}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium cursor-pointer sm:h-7 ${
                activeView === 'metadata'
                  ? 'bg-navy text-cloud'
                  : 'text-ink-secondary hover:text-navy'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Metadatos
            </button>
            <button
              type="button"
              onClick={() => setActiveView('chunks')}
              className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium cursor-pointer sm:h-7 ${
                activeView === 'chunks'
                  ? 'bg-navy text-cloud'
                  : 'text-ink-secondary hover:text-navy'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Fragmentos ({doc.chunkCount})
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:items-center">
            <Button
              variant="secondary"
              size="sm"
              className="h-9 sm:h-8"
              onClick={() => void handleOpenOriginal()}
              isLoading={isDownloading}
            >
              <Download className="h-3.5 w-3.5" />
              Original
            </Button>
            {canModify && (
              <Button
                variant="secondary"
                size="sm"
                className="h-9 sm:h-8"
                onClick={() => void handleReprocess()}
                isLoading={reprocessMutation.isPending}
                title="Re-extraer texto y regenerar fragmentos"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reprocesar
              </Button>
            )}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {feedback && <Alert variant={feedback.type}>{feedback.message}</Alert>}

          {doc.status === 'failed' && doc.processingError && (
            <Alert variant="danger" title="Error de procesamiento registrado">
              {doc.processingError}
            </Alert>
          )}

          {activeView === 'metadata' ? (
            <>
              <form onSubmit={handleSaveMetadata} className="space-y-4">
                <Input
                  label="Título"
                  name="editTitle"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  disabled={!canModify || updateMetadataMutation.isPending}
                />

                <Select
                  label="Categoría"
                  name="editCategory"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  options={DOCUMENT_CATEGORIES}
                  disabled={!canModify || updateMetadataMutation.isPending}
                />

                <Input
                  label="Etiquetas (separadas por coma)"
                  name="editTags"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  disabled={!canModify || updateMetadataMutation.isPending}
                />

                {canModify && (
                  <Button
                    type="submit"
                    size="sm"
                    isLoading={updateMetadataMutation.isPending}
                  >
                    <Save className="h-3.5 w-3.5" />
                    Guardar clasificación
                  </Button>
                )}
              </form>

              <dl className="grid grid-cols-1 gap-3 rounded-xl border border-border-subtle bg-cloud p-4 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-ink-muted">Tamaño</dt>
                  <dd className="mt-0.5 font-mono text-navy">{formatFileSize(doc.fileSizeBytes)}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">MIME</dt>
                  <dd className="mt-0.5 truncate font-mono text-navy">{doc.mimeType}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Subido por</dt>
                  <dd className="mt-0.5 text-navy">{doc.uploaderName}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Fuente</dt>
                  <dd className="mt-0.5 text-navy">{doc.sourceName ?? 'Carga directa'}</dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Fecha de carga</dt>
                  <dd className="mt-0.5 text-navy">
                    {formatShortDate(doc.createdAt)} ({formatRelativeTime(doc.createdAt)})
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-muted">Última actualización</dt>
                  <dd className="mt-0.5 text-navy">{formatRelativeTime(doc.updatedAt)}</dd>
                </div>
                {doc.checksumSha256 && (
                  <div className="sm:col-span-2">
                    <dt className="text-ink-muted">SHA-256</dt>
                    <dd className="mt-0.5 break-all font-mono text-[10px] text-ink-secondary">
                      {doc.checksumSha256}
                    </dd>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <dt className="text-ink-muted">Ruta en Storage privado</dt>
                  <dd className="mt-0.5 break-all font-mono text-[10px] text-ink-secondary">
                    {doc.storagePath}
                  </dd>
                </div>
              </dl>

              {canModify && (
                <div className="rounded-xl border border-danger/20 bg-danger-surface/40 p-4">
                  <p className="text-xs font-semibold text-danger">Eliminación segura</p>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    Ejecuta la RPC <code>soft_delete_document</code>, elimina los fragmentos
                    indexados, registra el evento en <code>activity_logs</code> y limpia el archivo
                    del bucket privado.
                  </p>
                  <Button
                    variant="danger"
                    size="sm"
                    className="mt-3"
                    isLoading={deleteMutation.isPending}
                    onClick={() => void handleDelete()}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Eliminar documento
                  </Button>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-ink-secondary">
                Cada fragmento conserva su vínculo exacto hacia este documento original (
                <code className="text-[11px]">document_chunks.document_id</code>) e indexación
                automática en español (<code className="text-[11px]">search_tsv</code>).
              </p>

              {chunksQuery.isLoading ? (
                <div className="space-y-2">
                  <div className="h-20 animate-pulse rounded-lg bg-surface-subtle" />
                  <div className="h-20 animate-pulse rounded-lg bg-surface-subtle" />
                </div>
              ) : chunksQuery.error ? (
                <Alert variant="danger">{toAppError(chunksQuery.error).message}</Alert>
              ) : (chunksQuery.data?.length ?? 0) === 0 ? (
                <Alert variant="info">
                  Este documento todavía no tiene fragmentos indexados. Si el archivo tiene texto
                  seleccionable, pulsa <strong>Reprocesar</strong>.
                </Alert>
              ) : (
                (chunksQuery.data ?? []).map((chunk) => (
                  <div
                    key={chunk.id}
                    className="rounded-xl border border-border-subtle bg-cloud p-3.5"
                  >
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-ink-muted">
                      <span>Fragmento #{chunk.chunkIndex + 1}</span>
                      <div className="flex items-center gap-2">
                        {typeof chunk.metadata.page === 'number' && (
                          <span>Pág. {chunk.metadata.page}</span>
                        )}
                        {typeof chunk.metadata.section === 'string' && chunk.metadata.section && (
                          <span className="max-w-[180px] truncate">{chunk.metadata.section}</span>
                        )}
                        {chunk.tokenCount && <span>~{chunk.tokenCount} tokens</span>}
                      </div>
                    </div>
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-navy">
                      {chunk.content}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
