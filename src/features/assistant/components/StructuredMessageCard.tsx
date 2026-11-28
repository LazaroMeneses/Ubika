import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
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
        {/* Assistant Header */}
        <div className="space-y-1.5 border-b border-border-subtle pb-2.5 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:space-y-0 sm:pb-3">
          <div className="flex items-center justify-between gap-2 sm:justify-start">
            <span className="font-sans text-xs font-bold tracking-wide text-navy">
              UBIKA Assistant
            </span>
            <span className="font-mono text-[10px] text-ink-muted sm:hidden">
              {formatRelativeTime(message.createdAt)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isDemo ? (
              <Badge variant="demo" className="max-w-full truncate text-[10px] sm:text-xs">
                MODO DEMO · Datos ficticios
              </Badge>
            ) : message.engineUsed === 'gemini_rag_mycelium' ? (
              <Badge variant="verified" className="max-w-full truncate text-[10px] sm:text-xs">
                Gemini ({structured?.aiModel ?? 'flash-lite'}) + Mycelium
              </Badge>
            ) : message.engineUsed === 'gemini_rag' ? (
              <Badge variant="verified" className="max-w-full truncate text-[10px] sm:text-xs">
                Gemini ({structured?.aiModel ?? 'flash-lite'}) · pgvector
              </Badge>
            ) : message.engineUsed === 'supabase_with_mycelium' ? (
              <Badge variant="verified" className="max-w-full truncate text-[10px] sm:text-xs">
                Supabase + Mycelium Graph
              </Badge>
            ) : (
              <Badge variant="info" className="max-w-full truncate text-[10px] sm:text-xs">
                Supabase Memory (FTS · RLS)
              </Badge>
            )}
            <span className="hidden font-mono text-[10px] text-ink-muted sm:inline">
              {formatRelativeTime(message.createdAt)}
            </span>
          </div>
        </div>

        {/* Summary */}
        <p className="break-words text-sm leading-relaxed text-navy">
          {structured?.summary ?? message.content}
        </p>

        {/* 1. Evidence-backed claims */}
        {structured && structured.sourcedClaims.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-mint-dark">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Evidencia respaldada ({structured.sourcedClaims.length})
              </span>
            </div>
            <ul className="space-y-2">
              {structured.sourcedClaims.map((claim, index) => (
                <li
                  key={`${message.id}-claim-${index}`}
                  className="break-words rounded-xl border border-mint/25 border-l-2 border-l-mint bg-mint/5 px-3 py-2.5 text-xs leading-relaxed text-navy sm:px-3.5"
                >
                  {claim.statement}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 2. Explicit Inferences */}
        {structured && structured.inferences.length > 0 && (
          <div className="rounded-xl border border-electric/25 border-l-2 border-l-electric bg-electric/5 p-3">
            <div className="flex items-center gap-1.5 text-electric-dark">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Inferencias explicitadas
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

        {/* 3. Missing Information */}
        {structured && structured.missingInformation.length > 0 && (
          <div className="rounded-xl border border-warning/25 border-l-2 border-l-warning bg-warning-surface/60 p-3">
            <div className="flex items-center gap-1.5 text-warning">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span className="text-[11px] font-semibold uppercase tracking-wide">
                Información no encontrada en las fuentes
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

        {/* 4. Verifiable References */}
        {citations.length > 0 && (
          <div className="space-y-2 border-t border-border-subtle pt-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-navy">
              <FileText className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              <span>Referencias trazables ({citations.length})</span>
            </div>
            {openError && <p className="text-xs text-danger">{openError}</p>}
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
          </div>
        )}

        {structured?.myceliumStatusNote && (
          <p className="break-words border-t border-border-subtle pt-2 font-mono text-[10px] text-ink-muted">
            {structured.myceliumStatusNote}
          </p>
        )}
      </div>
    </div>
  );
}
