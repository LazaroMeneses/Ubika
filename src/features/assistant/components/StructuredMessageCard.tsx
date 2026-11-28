import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpRight,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  ShieldAlert,
  Trash2,
  User,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/features/authentication/auth-context';
import type { AssistantExecutiveReport } from '@/services/ai.service';
import type { AssistantMessageItem } from '@/services/assistant.service';
import {
  assistantActionsService,
  slugifyReportFilename,
  type ExecutedAssistantAction,
} from '@/services/assistant-actions.service';
import { documentService } from '@/services/document.service';
import type { AssistantCitation } from '@/services/knowledge-retrieval.service';
import { toAppError } from '@/utils/errors';
import { canWriteWorkspaceContent, formatRelativeTime } from '@/utils/format';

interface StructuredMessageCardProps {
  message: AssistantMessageItem;
}

const ACTION_TYPE_LABELS: Record<ExecutedAssistantAction['type'], string> = {
  create_project: 'Proyecto creado',
  update_project: 'Proyecto actualizado',
  delete_project: 'Eliminar proyecto',
  create_decision: 'Decisión registrada',
  update_decision: 'Decisión actualizada',
  delete_decision: 'Eliminar decisión',
  create_process: 'Proceso creado',
  update_process: 'Proceso actualizado',
  delete_process: 'Eliminar proceso',
};

const MODULE_LINK_LABELS: Record<ExecutedAssistantAction['modulePath'], string> = {
  '/projects': 'Ver en Projects',
  '/decisions': 'Ver en Decisions',
  '/processes': 'Ver en Processes',
};

export function StructuredMessageCard({ message }: StructuredMessageCardProps) {
  const queryClient = useQueryClient();
  const { user, activeOrganization, activeRole } = useAuth();
  const canWrite = canWriteWorkspaceContent(activeRole);

  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [showCitations, setShowCitations] = useState(false);

  // Interactive delete confirmation states per action ID
  const [actionStatusOverrides, setActionStatusOverrides] = useState<
    Record<string, { status: ExecutedAssistantAction['status']; note?: string }>
  >({});
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Report export / save state
  const [copiedReport, setCopiedReport] = useState(false);
  const [isSavingReport, setIsSavingReport] = useState(false);
  const [savedReportNotice, setSavedReportNotice] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  if (message.senderType === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[90%] rounded-2xl rounded-tr-sm bg-navy px-3.5 py-2.5 text-cloud shadow-[var(--shadow-card)] sm:max-w-2xl sm:px-4 sm:py-3">
          <div className="mb-1 flex items-center justify-between gap-4 text-[10px] text-neutral-gray">
            <span className="inline-flex items-center gap-1 font-medium">
              <User className="h-3 w-3" />
              Tú
            </span>
            <span className="font-mono">{formatRelativeTime(message.createdAt)}</span>
          </div>
          <p className="break-words whitespace-pre-wrap text-sm leading-relaxed">
            {message.content}
          </p>
        </div>
      </div>
    );
  }

  const structured = message.structuredResponse;
  const citations: AssistantCitation[] = structured?.citations ?? message.citations ?? [];
  const executedActions: ExecutedAssistantAction[] = structured?.executedActions ?? [];
  const report: AssistantExecutiveReport | undefined = structured?.report;
  const isDemo = Boolean(structured?.isDemoData || message.engineUsed === 'demo_sandbox');
  const isGeminiEngine =
    message.engineUsed === 'gemini_rag' || message.engineUsed === 'gemini_rag_mycelium';
  const fallbackDetails =
    !isGeminiEngine && structured && structured.sourcedClaims.length > 0
      ? structured.sourcedClaims
      : [];

  async function handleOpenCitation(citation: AssistantCitation) {
    if (!citation.storagePath) return;
    setOpenError(null);
    setOpeningId(citation.id);
    try {
      const url = await documentService.createSignedDownloadUrl(citation.storagePath, 120);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setOpenError(toAppError(err).message);
    } finally {
      setOpeningId(null);
    }
  }

  async function handleConfirmDelete(action: ExecutedAssistantAction) {
    if (!user || !activeOrganization) return;
    setBusyActionId(action.id);
    try {
      await assistantActionsService.executeConfirmedDeletion({
        organizationId: activeOrganization.id,
        userId: user.id,
        userRole: activeRole,
        action,
      });
      setActionStatusOverrides((prev) => ({
        ...prev,
        [action.id]: {
          status: 'executed',
          note: `"${action.entityLabel}" eliminado correctamente.`,
        },
      }));
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      void queryClient.invalidateQueries({ queryKey: ['decisions'] });
      void queryClient.invalidateQueries({ queryKey: ['processes'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      setActionStatusOverrides((prev) => ({
        ...prev,
        [action.id]: {
          status: 'failed',
          note: toAppError(err).message,
        },
      }));
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleCopyReport(rep: AssistantExecutiveReport) {
    try {
      await navigator.clipboard.writeText(rep.markdown);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2000);
    } catch {
      setReportError('No se pudo copiar al portapapeles en este navegador.');
    }
  }

  function handleDownloadReport(rep: AssistantExecutiveReport) {
    const filename = slugifyReportFilename(rep.title);
    const blob = new Blob([rep.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function handleSaveReportToMemory(rep: AssistantExecutiveReport) {
    if (!user || !activeOrganization || !canWrite) return;
    setReportError(null);
    setIsSavingReport(true);
    try {
      const saved = await assistantActionsService.saveReportToMemory({
        organizationId: activeOrganization.id,
        userId: user.id,
        report: rep,
      });
      setSavedReportNotice(
        `Guardado e indexado en Memory (${saved.chunkCount} fragmentos buscables).`,
      );
      void queryClient.invalidateQueries({ queryKey: ['memory'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      setReportError(toAppError(err).message);
    } finally {
      setIsSavingReport(false);
    }
  }

  return (
    <div className="flex justify-start">
      <div className="min-w-0 w-full max-w-3xl space-y-3 rounded-2xl rounded-tl-sm border border-border-subtle bg-surface p-3.5 shadow-[var(--shadow-card)] sm:space-y-3.5 sm:p-5">
        {/* Clean Assistant Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-2.5">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="font-sans text-xs font-bold tracking-wide text-navy">
              UBIKA Assistant
            </span>
            {isDemo ? (
              <Badge variant="demo" className="text-[10px]">
                MODO DEMO
              </Badge>
            ) : message.engineUsed === 'gemini_rag_mycelium' ? (
              <Badge variant="verified" className="text-[10px]">
                Gemini · Grafo + Memoria
              </Badge>
            ) : message.engineUsed === 'gemini_rag' ? (
              <Badge variant="verified" className="text-[10px]">
                Gemini · Copiloto operativo
              </Badge>
            ) : message.engineUsed === 'supabase_with_mycelium' ? (
              <Badge variant="verified" className="text-[10px]">
                Memoria + Grafo
              </Badge>
            ) : (
              <Badge variant="info" className="text-[10px]">
                Memoria documental
              </Badge>
            )}
          </div>
          <span className="shrink-0 font-mono text-[10px] text-ink-muted">
            {formatRelativeTime(message.createdAt)}
          </span>
        </div>

        {/* Clean Direct Assistant Response */}
        <div className="space-y-2 break-words whitespace-pre-line text-sm leading-relaxed text-navy">
          <p>{structured?.summary ?? message.content}</p>
          {fallbackDetails.length > 0 && (
            <ul className="list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-ink-secondary">
              {fallbackDetails.map((claim, idx) => (
                <li key={`${message.id}-detail-${idx}`}>{claim.statement}</li>
              ))}
            </ul>
          )}
        </div>

        {/* Real Operational Actions Executed / Pending Delete Confirmation */}
        {executedActions.length > 0 && (
          <div className="space-y-2">
            {executedActions.map((act) => {
              const override = actionStatusOverrides[act.id];
              const effectiveStatus = override?.status ?? act.status;
              const effectiveNote = override?.note ?? act.error ?? act.summary;

              if (effectiveStatus === 'pending_confirmation') {
                return (
                  <div
                    key={act.id}
                    className="space-y-2.5 rounded-xl border border-danger/30 bg-danger/5 p-3"
                  >
                    <div className="flex items-start gap-2">
                      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                      <div className="min-w-0 flex-1 text-xs">
                        <p className="font-semibold text-danger">
                          {ACTION_TYPE_LABELS[act.type]}: {act.entityLabel}
                        </p>
                        <p className="mt-0.5 text-ink-secondary">{effectiveNote}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        isLoading={busyActionId === act.id}
                        onClick={() => void handleConfirmDelete(act)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Confirmar eliminación
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={busyActionId === act.id}
                        onClick={() =>
                          setActionStatusOverrides((prev) => ({
                            ...prev,
                            [act.id]: {
                              status: 'cancelled',
                              note: 'Eliminación cancelada. El registro no fue modificado.',
                            },
                          }))
                        }
                      >
                        Cancelar
                      </Button>
                    </div>
                  </div>
                );
              }

              const isSuccess = effectiveStatus === 'executed';
              const isBlockedOrFailed =
                effectiveStatus === 'blocked' || effectiveStatus === 'failed';

              return (
                <div
                  key={act.id}
                  className={
                    isSuccess
                      ? 'flex flex-col gap-2 rounded-xl border border-mint/30 bg-mint/5 p-3 sm:flex-row sm:items-center sm:justify-between'
                      : isBlockedOrFailed
                        ? 'flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-surface/60 p-3'
                        : 'flex items-start gap-2 rounded-xl border border-border-subtle bg-cloud p-3'
                  }
                >
                  <div className="flex min-w-0 items-start gap-2 text-xs">
                    {isSuccess ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mint-dark" />
                    ) : isBlockedOrFailed ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-ink-muted" />
                    )}
                    <div className="min-w-0">
                      <p className="break-words font-semibold text-navy">
                        {ACTION_TYPE_LABELS[act.type]}: {act.entityLabel}
                      </p>
                      <p className="mt-0.5 break-words text-[11px] text-ink-secondary">
                        {effectiveNote}
                      </p>
                    </div>
                  </div>

                  {isSuccess && (
                    <Link
                      to={act.modulePath}
                      className="inline-flex shrink-0 items-center gap-1 self-start rounded-lg border border-mint/30 bg-surface px-2.5 py-1 text-[11px] font-medium text-navy transition-colors hover:border-mint sm:self-center"
                    >
                      {MODULE_LINK_LABELS[act.modulePath]}
                      <ArrowUpRight className="h-3 w-3 text-mint-dark" />
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Executive Report Card (Copy, Download .md, Save directly to Memory) */}
        {report && (
          <div className="overflow-hidden rounded-xl border border-border-strong bg-cloud">
            <div className="flex flex-col gap-2.5 border-b border-border-subtle bg-surface px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-2">
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-electric-dark" />
                <div className="min-w-0">
                  <p className="truncate font-sans text-xs font-bold text-navy">{report.title}</p>
                  <p className="font-mono text-[10px] text-ink-muted">
                    Reporte ejecutivo · {report.category}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleCopyReport(report)}
                >
                  {copiedReport ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-mint-dark" />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copiar
                    </>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handleDownloadReport(report)}
                >
                  <Download className="h-3.5 w-3.5" />
                  .md
                </Button>
                {canWrite && !isDemo && (
                  <Button
                    type="button"
                    size="sm"
                    isLoading={isSavingReport}
                    disabled={Boolean(savedReportNotice)}
                    onClick={() => void handleSaveReportToMemory(report)}
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    {savedReportNotice ? 'En Memory' : 'Guardar en Memory'}
                  </Button>
                )}
              </div>
            </div>

            {savedReportNotice && (
              <div className="border-b border-mint/25 bg-mint/10 px-3.5 py-2 text-xs font-medium text-mint-dark">
                {savedReportNotice}
              </div>
            )}
            {reportError && (
              <div className="border-b border-danger/25 bg-danger/10 px-3.5 py-2 text-xs text-danger">
                {reportError}
              </div>
            )}

            <div className="max-h-80 overflow-y-auto px-3.5 py-3">
              <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-navy">
                {report.markdown}
              </pre>
            </div>
          </div>
        )}

        {/* Compact Interactive Source Strip + Expandable Verifiable Citations */}
        {citations.length > 0 && (
          <div className="space-y-2.5 border-t border-border-subtle pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowCitations((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy hover:text-electric-dark cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                <span>
                  {citations.length === 1
                    ? '1 fuente verificada'
                    : `${citations.length} fuentes verificadas`}
                </span>
                {showCitations ? (
                  <ChevronUp className="h-3.5 w-3.5 text-ink-muted" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
                )}
              </button>

              {!showCitations && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {citations.slice(0, 3).map((cit) =>
                    cit.canOpenDocument && cit.storagePath ? (
                      <button
                        key={cit.id}
                        type="button"
                        onClick={() => void handleOpenCitation(cit)}
                        disabled={openingId === cit.id}
                        className="inline-flex max-w-[220px] items-center gap-1 rounded-full border border-border-subtle bg-cloud px-2.5 py-0.5 text-[11px] font-medium text-electric-dark hover:border-electric cursor-pointer disabled:opacity-50"
                      >
                        <span className="truncate">{cit.title}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                      </button>
                    ) : (
                      <button
                        key={cit.id}
                        type="button"
                        onClick={() => setShowCitations(true)}
                        className="inline-flex max-w-[220px] items-center rounded-full border border-border-subtle bg-cloud px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary hover:border-border-strong hover:text-navy cursor-pointer"
                      >
                        <span className="truncate">{cit.title}</span>
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>

            {openError && <p className="text-xs text-danger">{openError}</p>}

            {showCitations && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-2.5">
                {citations.map((cit) => (
                  <div
                    key={cit.id}
                    className="flex min-w-0 flex-col justify-between rounded-xl border border-border-subtle bg-cloud p-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 break-words font-mono text-[11px] font-semibold text-navy">
                          {cit.title}
                        </p>
                        {cit.canOpenDocument && cit.storagePath && (
                          <button
                            type="button"
                            onClick={() => void handleOpenCitation(cit)}
                            disabled={openingId === cit.id}
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-surface px-2 text-[11px] font-medium text-electric-dark hover:border-electric cursor-pointer disabled:opacity-50"
                          >
                            <ExternalLink className="h-3 w-3" />
                            {openingId === cit.id ? 'Abriendo...' : 'Abrir'}
                          </button>
                        )}
                      </div>
                      <p className="mt-0.5 break-words text-[10px] text-ink-muted">{cit.subtitle}</p>
                      <blockquote className="mt-2 break-words border-l-2 border-electric/60 pl-2 text-[11px] italic leading-relaxed text-ink-secondary">
                        {cit.excerpt}
                      </blockquote>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
