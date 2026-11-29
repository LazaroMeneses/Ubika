import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  BookOpenCheck,
  CheckCircle2,
  FileText,
  FolderKanban,
  GitCommitHorizontal,
  Mic,
  MicOff,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { SideDrawer } from '@/components/ui/SideDrawer';
import { useVoiceDictation } from '@/hooks/useVoiceDictation';
import { aiService, type ExtractedMeetingIntelligence } from '@/services/ai.service';
import { decisionService } from '@/services/decision.service';
import { documentService } from '@/services/document.service';
import { processService } from '@/services/process.service';
import { projectService } from '@/services/project.service';
import { cn } from '@/utils/cn';
import { toAppError } from '@/utils/errors';

interface MeetingCaptureDrawerProps {
  open: boolean;
  onClose: () => void;
  organizationId: string;
  organizationName: string;
  userId: string;
  onCompleted?: (summaryMessage: string) => void;
}

const SAMPLE_MEETING_NOTE = `Comité Operativo Semanal — Expansión B2B y Plataforma:
- Acordamos aprobar a Stripe Billing como pasarela principal para cobros recurrentes en dólares porque reduce 3 semanas de integración frente al desarrollo propio.
- Decidimos congelar temporalmente las personalizaciones a medida para clientes pequeños y priorizar cuentas corporativas con contrato anual.
- El proyecto Migración Portal Clientes v2 pasa a estado en riesgo (prioridad crítica) porque falta validar las pruebas de carga antes del viernes; pendientes: ejecutar test de estrés con 500 usuarios concurrentes, documentar plan de rollback y confirmar ventana de mantenimiento.
- Definimos el nuevo proceso de Respuesta ante Incidentes Críticos en Producción: 1) Clasificar severidad en menos de 15 minutos, 2) Abrir canal dedicado y asignar comandante de incidente, 3) Ejecutar mitigación o rollback verificado, 4) Publicar post-mortem en UBIKA en máximo 24 horas.`;

function slugifyFileName(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'acta-reunion'}.md`;
}

export function MeetingCaptureDrawer({
  open,
  onClose,
  organizationId,
  organizationName,
  userId,
  onCompleted,
}: MeetingCaptureDrawerProps) {
  const queryClient = useQueryClient();

  const [meetingTitle, setMeetingTitle] = useState('');
  const [rawNotes, setRawNotes] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [extracted, setExtracted] = useState<ExtractedMeetingIntelligence | null>(null);
  const [selectedDecisions, setSelectedDecisions] = useState<Record<number, boolean>>({});
  const [selectedProjects, setSelectedProjects] = useState<Record<number, boolean>>({});
  const [selectedProcesses, setSelectedProcesses] = useState<Record<number, boolean>>({});

  const voice = useVoiceDictation({
    onFinalTranscript: (chunk) => {
      setRawNotes((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
    },
  });

  function resetAndClose() {
    voice.stopListening();
    setErrorMessage(null);
    setExtracted(null);
    onClose();
  }

  async function handleExtract() {
    if (rawNotes.trim().length < 15) {
      setErrorMessage('Escribe o dicta al menos una nota breve de reunión (mínimo 15 caracteres).');
      return;
    }

    voice.stopListening();
    setErrorMessage(null);
    setIsExtracting(true);

    try {
      const result = await aiService.extractMeetingIntelligence({
        organizationId,
        organizationName,
        rawNotes: rawNotes.trim(),
        meetingTitle: meetingTitle.trim() || undefined,
      });

      setExtracted(result);
      setSelectedDecisions(
        Object.fromEntries(result.decisions.map((_, idx) => [idx, true])),
      );
      setSelectedProjects(
        Object.fromEntries(result.projects.map((_, idx) => [idx, true])),
      );
      setSelectedProcesses(
        Object.fromEntries(result.processes.map((_, idx) => [idx, true])),
      );
    } catch (err) {
      setErrorMessage(toAppError(err).message);
    } finally {
      setIsExtracting(false);
    }
  }

  async function handlePersistAll() {
    if (!extracted) return;
    setErrorMessage(null);
    setIsSaving(true);

    try {
      const fileName = slugifyFileName(extracted.documentTitle);
      const mdFile = new File([extracted.structuredMarkdown], fileName, {
        type: 'text/markdown',
      });

      const uploaded = await documentService.uploadAndProcessDocument({
        organizationId,
        userId,
        file: mdFile,
        title: extracted.documentTitle,
        category: extracted.category || 'Decisiones y Actas',
        tags: extracted.tags.length > 0 ? extracted.tags : ['acta', 'reunion'],
      });

      const docId = uploaded.documentId;
      const today = new Date().toISOString().slice(0, 10);

      let firstCreatedProjectId: string | null = null;
      let createdProjectsCount = 0;
      for (let i = 0; i < extracted.projects.length; i += 1) {
        if (!selectedProjects[i]) continue;
        const prj = extracted.projects[i];
        if (!prj) continue;
        const projectId = await projectService.createProject({
          organizationId,
          actorId: userId,
          name: prj.name,
          code: prj.code || null,
          description: prj.description,
          status: prj.status,
          priority: prj.priority,
          ownerId: userId,
          startDate: today,
          targetDate: null,
          pendingItems: prj.pendingItems.slice(0, 12),
          documentIds: [docId],
        });
        if (!firstCreatedProjectId) firstCreatedProjectId = projectId;
        createdProjectsCount += 1;
      }

      let createdDecisionsCount = 0;
      for (let i = 0; i < extracted.decisions.length; i += 1) {
        if (!selectedDecisions[i]) continue;
        const dec = extracted.decisions[i];
        if (!dec) continue;
        await decisionService.createDecision({
          organizationId,
          actorId: userId,
          projectId: firstCreatedProjectId,
          title: dec.title,
          description: dec.description,
          decisionDate: today,
          ownerId: userId,
          rationale: dec.rationale,
          expectedOutcome: dec.expectedOutcome || null,
          status: dec.status,
          documentIds: [docId],
        });
        createdDecisionsCount += 1;
      }

      let createdProcessesCount = 0;
      for (let i = 0; i < extracted.processes.length; i += 1) {
        if (!selectedProcesses[i]) continue;
        const proc = extracted.processes[i];
        if (!proc) continue;
        await processService.createProcess({
          organizationId,
          actorId: userId,
          title: proc.title,
          category: proc.category || 'Operaciones',
          summary: proc.summary,
          steps: proc.steps.length > 0 ? proc.steps : [proc.summary],
          ownerId: userId,
          status: 'active',
          version: 1,
          documentIds: [docId],
        });
        createdProcessesCount += 1;
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['memory', 'documents'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'decisions'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'processes'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);

      const summary = `Acta indexada (${uploaded.chunkCount} fragmentos) y vinculada con ${createdDecisionsCount} decisiones, ${createdProjectsCount} proyectos y ${createdProcessesCount} procesos.`;
      setMeetingTitle('');
      setRawNotes('');
      setExtracted(null);
      onCompleted?.(summary);
      onClose();
    } catch (err) {
      setErrorMessage(toAppError(err).message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <SideDrawer
      open={open}
      onClose={resetAndClose}
      size="lg"
      badge={
        <>
          <Badge variant="info">De Voz / Acta a Memoria Viva</Badge>
          {extracted && (
            <Badge variant="verified">
              {extracted.provider === 'gemini' ? `Gemini (${extracted.model})` : 'Parser estructurado'}
            </Badge>
          )}
        </>
      }
      title="Capturar reunión o nota operativa"
      description="Dicta con tu micrófono o pega los apuntes de una reunión. UBIKA estructura el acta oficial, la indexa vectorialmente y vincula decisiones, proyectos y procesos en un solo paso."
      footer={
        !extracted ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" type="button" onClick={resetAndClose}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => void handleExtract()}
              isLoading={isExtracting}
              disabled={rawNotes.trim().length < 15}
            >
              <Sparkles className="h-4 w-4" />
              Analizar y extraer memoria con IA
            </Button>
          </div>
        ) : (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button
              variant="secondary"
              type="button"
              disabled={isSaving}
              onClick={() => setExtracted(null)}
            >
              Volver a editar nota
            </Button>
            <Button
              type="button"
              onClick={() => void handlePersistAll()}
              isLoading={isSaving}
            >
              <CheckCircle2 className="h-4 w-4" />
              Guardar e indexar todo en UBIKA
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        {errorMessage && <Alert variant="danger">{errorMessage}</Alert>}
        {voice.voiceError && <Alert variant="warning">{voice.voiceError}</Alert>}

        {!extracted ? (
          <>
            <Input
              label="Título opcional de la sesión"
              placeholder="Ej. Comité Ejecutivo Q4 — Pagos e Infraestructura"
              value={meetingTitle}
              onChange={(e) => setMeetingTitle(e.target.value)}
            />

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-navy">
                  Transcripción o apuntes en bruto
                </label>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMeetingTitle('Comité Operativo Semanal — Expansión B2B');
                      setRawNotes(SAMPLE_MEETING_NOTE);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border-subtle bg-cloud px-2.5 text-xs font-medium text-electric-dark transition-colors hover:border-electric hover:bg-surface cursor-pointer"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Cargar ejemplo realista
                  </button>

                  {voice.isSupported && (
                    <button
                      type="button"
                      onClick={voice.toggleListening}
                      className={cn(
                        'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer',
                        voice.isListening
                          ? 'border-danger bg-danger/10 text-danger animate-pulse'
                          : 'border-border-subtle bg-surface text-navy hover:border-electric',
                      )}
                    >
                      {voice.isListening ? (
                        <>
                          <MicOff className="h-3.5 w-3.5" />
                          Detener micrófono
                        </>
                      ) : (
                        <>
                          <Mic className="h-3.5 w-3.5 text-electric" />
                          Dictar con voz
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {voice.isListening && (
                <div className="rounded-xl border border-electric/30 bg-electric/5 px-3 py-2 text-xs text-navy">
                  <span className="font-semibold text-electric-dark">Escuchando en vivo: </span>
                  {voice.interimText || 'Habla con naturalidad para transcribir acuerdos y tareas...'}
                </div>
              )}

              <textarea
                rows={10}
                value={rawNotes}
                onChange={(e) => setRawNotes(e.target.value)}
                placeholder="Pega aquí las notas rápidas de la reunión o usa el micrófono para dictar acuerdos, riesgos de proyectos y nuevos procesos..."
                className="block w-full rounded-xl border border-border-subtle bg-cloud p-3.5 text-sm leading-relaxed text-navy placeholder:text-neutral-gray focus:border-electric focus:bg-surface focus:outline-none focus:ring-2 focus:ring-electric/20"
              />
            </div>
          </>
        ) : (
          <div className="space-y-4">
            {/* Document Preview Header */}
            <div className="rounded-xl border border-border-subtle bg-cloud/80 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-electric-dark">
                  <FileText className="h-3.5 w-3.5" />
                  Documento oficial que se indexará en Memory
                </span>
                <Badge variant="neutral">{extracted.category}</Badge>
              </div>
              <p className="font-sans text-sm font-bold text-navy">{extracted.documentTitle}</p>
              <p className="text-xs leading-relaxed text-ink-secondary">
                {extracted.executiveSummary}
              </p>
            </div>

            {/* Extracted Decisions */}
            {extracted.decisions.length > 0 && (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-navy">
                  <GitCommitHorizontal className="h-3.5 w-3.5 text-mint-dark" />
                  Decisiones detectadas ({extracted.decisions.length})
                </p>
                <div className="space-y-2">
                  {extracted.decisions.map((dec, idx) => (
                    <label
                      key={idx}
                      className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border-subtle bg-surface p-3 hover:border-electric"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(selectedDecisions[idx])}
                        onChange={(e) =>
                          setSelectedDecisions((prev) => ({ ...prev, [idx]: e.target.checked }))
                        }
                        className="mt-0.5 h-4 w-4 rounded border-border-strong text-electric"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-navy">{dec.title}</span>
                          <Badge variant={dec.status === 'approved' ? 'verified' : 'neutral'}>
                            {dec.status === 'approved' ? 'Aprobada' : 'Propuesta'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-ink-secondary">{dec.rationale}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Extracted Projects */}
            {extracted.projects.length > 0 && (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-navy">
                  <FolderKanban className="h-3.5 w-3.5 text-purple-600" />
                  Proyectos e iniciativas ({extracted.projects.length})
                </p>
                <div className="space-y-2">
                  {extracted.projects.map((prj, idx) => (
                    <label
                      key={idx}
                      className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border-subtle bg-surface p-3 hover:border-electric"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(selectedProjects[idx])}
                        onChange={(e) =>
                          setSelectedProjects((prev) => ({ ...prev, [idx]: e.target.checked }))
                        }
                        className="mt-0.5 h-4 w-4 rounded border-border-strong text-electric"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-navy">{prj.name}</span>
                          <Badge variant={prj.status === 'at_risk' ? 'warning' : 'verified'}>
                            {prj.status === 'at_risk' ? 'En riesgo' : 'Activo'}
                          </Badge>
                        </div>
                        <p className="mt-1 text-xs text-ink-secondary">{prj.description}</p>
                        {prj.pendingItems.length > 0 && (
                          <p className="mt-1 font-mono text-[11px] text-ink-muted">
                            {prj.pendingItems.length} tareas pendientes extraídas
                          </p>
                        )}
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Extracted Processes */}
            {extracted.processes.length > 0 && (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-navy">
                  <BookOpenCheck className="h-3.5 w-3.5 text-sky-600" />
                  Procesos operativos SOP ({extracted.processes.length})
                </p>
                <div className="space-y-2">
                  {extracted.processes.map((proc, idx) => (
                    <label
                      key={idx}
                      className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border-subtle bg-surface p-3 hover:border-electric"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(selectedProcesses[idx])}
                        onChange={(e) =>
                          setSelectedProcesses((prev) => ({ ...prev, [idx]: e.target.checked }))
                        }
                        className="mt-0.5 h-4 w-4 rounded border-border-strong text-electric"
                      />
                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-semibold text-navy">{proc.title}</span>
                        <p className="mt-1 text-xs text-ink-secondary">
                          {proc.steps.length} pasos estructurados · {proc.category}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </SideDrawer>
  );
}
