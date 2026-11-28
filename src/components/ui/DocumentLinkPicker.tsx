import { useState } from 'react';
import { Check, ExternalLink, FileText } from 'lucide-react';
import { documentService, type OrganizationDocumentItem } from '@/services/document.service';
import type { LinkedDocumentSummary } from '@/services/project.service';
import { cn } from '@/utils/cn';
import { toAppError } from '@/utils/errors';

interface DocumentLinkPickerProps {
  documents: OrganizationDocumentItem[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  disabled?: boolean;
}

export function DocumentLinkPicker({
  documents,
  selectedIds,
  onChange,
  disabled = false,
}: DocumentLinkPickerProps) {
  function toggle(id: string) {
    if (disabled) return;
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((item) => item !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  }

  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-navy">
        Documentación relacionada ({selectedIds.length} seleccionados)
      </p>
      {documents.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border-subtle bg-cloud px-3 py-2.5 text-xs text-ink-muted">
          No hay documentos en Memory todavía. Puedes subirlos en <code>/memory</code> y vincularlos
          después.
        </p>
      ) : (
        <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-border-subtle bg-cloud p-2">
          {documents.map((doc) => {
            const selected = selectedIds.includes(doc.id);
            return (
              <button
                key={doc.id}
                type="button"
                disabled={disabled}
                onClick={() => toggle(doc.id)}
                className={cn(
                  'flex w-full items-center gap-2.5 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors cursor-pointer disabled:opacity-50',
                  selected
                    ? 'border-electric bg-surface text-navy'
                    : 'border-transparent bg-transparent text-ink-secondary hover:bg-surface/70',
                )}
              >
                <span
                  className={cn(
                    'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                    selected ? 'border-electric bg-electric text-white' : 'border-border-strong bg-white',
                  )}
                >
                  {selected && <Check className="h-3 w-3" />}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{doc.title}</span>
                <span className="shrink-0 font-mono text-[10px] text-ink-muted">{doc.fileName}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function LinkedDocumentsBadges({ documents }: { documents: LinkedDocumentSummary[] }) {
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (documents.length === 0) return null;

  async function handleOpen(doc: LinkedDocumentSummary) {
    setErrorMsg(null);
    setOpeningId(doc.id);
    try {
      const url = await documentService.createSignedDownloadUrl(doc.storagePath, 120);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setErrorMsg(toAppError(err).message);
    } finally {
      setOpeningId(null);
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {documents.map((doc) => (
          <button
            key={doc.id}
            type="button"
            onClick={() => void handleOpen(doc)}
            disabled={openingId === doc.id}
            className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-cloud px-2 py-1 text-[11px] font-medium text-navy transition-colors hover:border-electric hover:text-electric-dark cursor-pointer disabled:opacity-50"
          >
            <FileText className="h-3 w-3 shrink-0 text-ink-muted" />
            <span className="max-w-[180px] truncate">{doc.title}</span>
            <ExternalLink className="h-2.5 w-2.5 shrink-0" />
          </button>
        ))}
      </div>
      {errorMsg && <p className="text-[11px] text-danger">{errorMsg}</p>}
    </div>
  );
}
