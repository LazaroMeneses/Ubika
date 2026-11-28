import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Sparkles,
  User,
} from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import type { AssistantMessageItem } from '@/services/assistant.service';
import { documentService } from '@/services/document.service';
import type { AssistantCitation } from '@/services/knowledge-retrieval.service';
import { toAppError } from '@/utils/errors';
import { formatRelativeTime } from '@/utils/format';

interface StructuredMessageCardProps {
  message: AssistantMessageItem;
}

export function StructuredMessageCard({ message }: StructuredMessageCardProps) {
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [showCitations, setShowCitations] = useState(false);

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
  const isDemo = Boolean(structured?.isDemoData || message.engineUsed === 'demo_sandbox');
  const hasClaims = Boolean(structured && structured.sourcedClaims.length > 0);
  const hasInferences = Boolean(structured && structured.inferences.length > 0);
  const hasMissing = Boolean(structured && structured.missingInformation.length > 0);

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

  return (
    <div className="flex justify-start">
      <div className="min-w-0 w-full max-w-3xl space-y-3.5 rounded-2xl rounded-tl-sm border border-border-subtle bg-surface p-3.5 shadow-[var(--shadow-card)] sm:space-y-4 sm:p-5">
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
                Gemini · Memoria real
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

        {/* Executive Primary Answer */}
        <div className="break-words whitespace-pre-line text-sm leading-relaxed text-navy">
          {structured?.summary ?? message.content}
        </div>

        {/* 1. Evidence-backed key points (only when adding real detail beyond the summary) */}
        {hasClaims && structured && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-mint-dark">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Puntos clave respaldados ({structured.sourcedClaims.length})
              </span>
            </div>
            <ul className="space-y-1.5">
              {structured.sourcedClaims.map((claim, index) => (
                <li
                  key={`${message.id}-claim-${index}`}
                  className="break-words rounded-xl border border-mint/25 border-l-2 border-l-mint bg-mint/5 px-3 py-2 text-xs leading-relaxed text-navy"
                >
                  {claim.statement}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 2. Grounded Operational Inferences (only when genuinely insightful) */}
        {hasInferences && structured && (
          <div className="rounded-xl border border-electric/25 border-l-2 border-l-electric bg-electric/5 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-electric-dark">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Lectura operativa
              </span>
            </div>
            <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-navy">
              {structured.inferences.map((inf, idx) => (
                <li key={`${message.id}-inf-${idx}`} className="break-words">
                  • {inf}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 3. Actionable Missing Gaps (only when relevant to the user's question) */}
        {hasMissing && structured && (
          <div className="rounded-xl border border-warning/25 border-l-2 border-l-warning bg-warning-surface/60 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-warning">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Información pendiente de documentar
              </span>
            </div>
            <ul className="mt-1.5 space-y-1 text-xs leading-relaxed text-navy">
              {structured.missingInformation.map((gap, idx) => (
                <li key={`${message.id}-gap-${idx}`} className="break-words">
                  • {gap}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 4. Compact Interactive Source Strip + Expandable Verifiable Citations */}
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
