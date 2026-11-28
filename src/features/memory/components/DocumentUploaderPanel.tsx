import { useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { FileUp, UploadCloud, X } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useAuth } from '@/features/authentication/auth-context';
import {
  DOCUMENT_CATEGORIES,
  VERIFIED_FORMAT_DESCRIPTIONS,
} from '@/features/memory/constants';
import { useUploadDocumentMutation } from '@/features/memory/hooks';
import { parseTagsInput, uploadDocumentMetadataSchema } from '@/features/memory/schemas';
import type { ConnectedSourceItem, UploadProgressPhase } from '@/services/document.service';
import { validateDocumentFile } from '@/services/file-processing.service';
import { cn } from '@/utils/cn';
import { toAppError } from '@/utils/errors';
import { formatFileSize } from '@/utils/format';

const PHASE_LABELS: Record<UploadProgressPhase, string> = {
  validating: 'Validando archivo y calculando SHA-256...',
  uploading_storage: 'Subiendo archivo al bucket privado de la organización...',
  registering_document: 'Registrando metadatos en Supabase (estado Uploaded)...',
  extracting_text: 'Extrayendo texto con procesador verificado (estado Processing)...',
  indexing_chunks: 'Indexando fragmentos trazables en document_chunks...',
  completed: 'Documento indexado correctamente.',
};

interface DocumentUploaderPanelProps {
  sources: ConnectedSourceItem[];
  onUploaded?: (documentId: string) => void;
  onCancel?: () => void;
  embedded?: boolean;
}

export function DocumentUploaderPanel({
  sources,
  onUploaded,
  onCancel,
  embedded = false,
}: DocumentUploaderPanelProps) {
  const { user, activeOrganization } = useAuth();
  const uploadMutation = useUploadDocumentMutation();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const defaultManualSource = sources.find((s) => s.sourceType === 'manual_upload')?.id ?? '';

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Operaciones');
  const [tagsInput, setTagsInput] = useState('');
  const [sourceId, setSourceId] = useState(defaultManualSource);
  const [isDragging, setIsDragging] = useState(false);
  const [progressPhase, setProgressPhase] = useState<UploadProgressPhase | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<{
    variant: 'success' | 'warning';
    message: string;
  } | null>(null);

  function acceptCandidateFile(file: File | undefined) {
    if (!file) return;
    setErrorMessage(null);
    setResultBanner(null);

    try {
      validateDocumentFile(file);
      setSelectedFile(file);
      const baseTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setTitle(baseTitle || file.name);
    } catch (err) {
      setSelectedFile(null);
      setErrorMessage(toAppError(err).message);
    }
  }

  function handleFileInputChange(event: ChangeEvent<HTMLInputElement>) {
    acceptCandidateFile(event.target.files?.[0]);
    event.target.value = '';
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    acceptCandidateFile(event.dataTransfer.files?.[0]);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !activeOrganization || !selectedFile) return;

    setErrorMessage(null);
    setResultBanner(null);

    const effectiveSourceId = sourceId || defaultManualSource || null;
    const parsed = uploadDocumentMetadataSchema.safeParse({
      title,
      category,
      tagsInput,
      sourceId: effectiveSourceId,
    });

    if (!parsed.success) {
      setErrorMessage(parsed.error.issues[0]?.message ?? 'Verifica los metadatos del documento.');
      return;
    }

    try {
      const result = await uploadMutation.mutateAsync({
        organizationId: activeOrganization.id,
        userId: user.id,
        file: selectedFile,
        title: parsed.data.title,
        category: parsed.data.category,
        tags: parseTagsInput(parsed.data.tagsInput),
        sourceId: effectiveSourceId,
        onProgress: (phase) => setProgressPhase(phase),
      });

      setSelectedFile(null);
      setTitle('');
      setTagsInput('');
      setProgressPhase(null);

      if (result.status === 'indexed') {
        setResultBanner({
          variant: 'success',
          message: `Documento incorporado e indexado correctamente (${result.chunkCount} fragmentos trazables).`,
        });
      } else {
        setResultBanner({
          variant: 'warning',
          message: `Archivo guardado en Storage, pero la extracción falló: ${result.processingError ?? 'revisa el inspector del documento'}.`,
        });
      }

      onUploaded?.(result.documentId);
    } catch (err) {
      setProgressPhase(null);
      setErrorMessage(toAppError(err).message);
    }
  }

  const sourceOptions = [
    ...sources.map((s) => ({ value: s.id, label: s.name })),
  ];

  const formContent = (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {embedded && (
        <div className="flex flex-wrap gap-1.5">
          {VERIFIED_FORMAT_DESCRIPTIONS.map((fmt) => (
            <Badge key={fmt.ext} variant="neutral" className="font-mono text-[10px]">
              {fmt.label}
            </Badge>
          ))}
        </div>
      )}
      {errorMessage && <Alert variant="danger">{errorMessage}</Alert>}
      {resultBanner && <Alert variant={resultBanner.variant}>{resultBanner.message}</Alert>}

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          'flex flex-col items-center justify-center rounded-xl border border-dashed px-5 py-6 text-center transition-colors',
          isDragging
            ? 'border-electric bg-electric/5'
            : 'border-border-strong bg-cloud hover:border-navy/40',
        )}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
          onChange={handleFileInputChange}
          className="hidden"
          aria-label="Seleccionar archivo documental"
        />

        {selectedFile ? (
          <div className="flex w-full max-w-lg items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface px-4 py-3 text-left">
            <div className="flex min-w-0 items-center gap-3">
              <FileUp className="h-5 w-5 shrink-0 text-electric-dark" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-navy">{selectedFile.name}</p>
                <p className="font-mono text-[11px] text-ink-muted">
                  {formatFileSize(selectedFile.size)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedFile(null)}
              disabled={uploadMutation.isPending}
              aria-label="Quitar archivo seleccionado"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-surface-subtle hover:text-navy cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <>
            <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface text-navy">
              <UploadCloud className="h-5 w-5" />
            </div>
            <p className="text-xs font-semibold text-navy">
              Arrastra un archivo aquí o selecciónalo desde tu dispositivo
            </p>
            <p className="mt-1 text-[11px] text-ink-muted">
              Formatos verificados: PDF (texto seleccionable), DOCX, TXT y MD · Máximo 50 MB
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3 h-10 w-full sm:h-8 sm:w-auto"
              onClick={() => fileInputRef.current?.click()}
            >
              Elegir archivo
            </Button>
          </>
        )}
      </div>

      {selectedFile && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Input
              label="Título del documento"
              name="docTitle"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Manual de Incorporación de Personal v2"
              disabled={uploadMutation.isPending}
            />
          </div>

          <Select
            label="Categoría"
            name="docCategory"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            options={DOCUMENT_CATEGORIES}
            disabled={uploadMutation.isPending}
          />

          {sourceOptions.length > 0 && (
            <Select
              label="Fuente de origen"
              name="docSource"
              value={sourceId || defaultManualSource}
              onChange={(e) => setSourceId(e.target.value)}
              options={sourceOptions}
              disabled={uploadMutation.isPending}
            />
          )}

          <div className="sm:col-span-2">
            <Input
              label="Etiquetas (separadas por coma, opcional)"
              name="docTags"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="ej. onboarding, rrhh, procedimientos"
              disabled={uploadMutation.isPending}
            />
          </div>
        </div>
      )}

      {progressPhase && uploadMutation.isPending && (
        <Alert variant="info">{PHASE_LABELS[progressPhase]}</Alert>
      )}

      {selectedFile && (
        <div className="flex flex-col-reverse gap-2 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-end">
          <Button
            variant="secondary"
            size="sm"
            className="h-10 w-full sm:h-9 sm:w-auto"
            onClick={() => {
              setSelectedFile(null);
              onCancel?.();
            }}
            disabled={uploadMutation.isPending}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            size="sm"
            className="h-10 w-full sm:h-9 sm:w-auto"
            isLoading={uploadMutation.isPending}
          >
            Subir e indexar documento
          </Button>
        </div>
      )}
    </form>
  );

  if (embedded) {
    return formContent;
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Incorporar documento a la memoria</CardTitle>
            <CardDescription>
              Sube archivos al bucket privado de tu organización y extrae fragmentos trazables con
              procesadores verificados.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {VERIFIED_FORMAT_DESCRIPTIONS.map((fmt) => (
              <Badge key={fmt.ext} variant="neutral" className="font-mono text-[10px]">
                {fmt.label}
              </Badge>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>{formContent}</CardContent>
    </Card>
  );
}
