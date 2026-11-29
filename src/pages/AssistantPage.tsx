import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ChevronRight,
  Database,
  FlaskConical,
  History,
  MessageSquarePlus,
  MessageSquareText,
  Mic,
  MicOff,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  StructuredMessageCard,
  useAIHealth,
  useAssistantConversations,
  useConversationMessages,
  useCreateConversationMutation,
  useDeleteConversationMutation,
  useSendAssistantMessageMutation,
} from '@/features/assistant';
import { useAuth } from '@/features/authentication/auth-context';
import { useMyceliumStatus } from '@/features/memory/hooks';
import { useVoiceDictation } from '@/hooks/useVoiceDictation';
import type { AssistantMode } from '@/services/assistant.service';
import { DEMO_PROMPT_PRESETS } from '@/services/demo-memory.service';
import { cn } from '@/utils/cn';
import { appEnv } from '@/utils/env';
import { toAppError } from '@/utils/errors';
import { formatRelativeTime } from '@/utils/format';

export function AssistantPage() {
  const { user, activeOrganization, activeRole } = useAuth();
  const myceliumStatusQuery = useMyceliumStatus();
  const aiHealthQuery = useAIHealth();

  const conversationsQuery = useAssistantConversations(activeOrganization?.id);
  const createConversationMutation = useCreateConversationMutation();
  const deleteConversationMutation = useDeleteConversationMutation();
  const sendMessageMutation = useSendAssistantMessageMutation();

  const [searchParams, setSearchParams] = useSearchParams();
  const [mode, setMode] = useState<AssistantMode>('real');
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [draftQuery, setDraftQuery] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const threadBottomRef = useRef<HTMLDivElement | null>(null);
  const handledPromptRef = useRef<string | null>(null);

  const voice = useVoiceDictation({
    onFinalTranscript: (chunk) => {
      setDraftQuery((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
    },
  });

  const conversations = useMemo(
    () => conversationsQuery.data ?? [],
    [conversationsQuery.data],
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConversationId) ?? null,
    [conversations, selectedConversationId],
  );

  const messagesQuery = useConversationMessages(
    activeOrganization?.id,
    activeConversation?.id,
  );
  const messages = useMemo(() => messagesQuery.data ?? [], [messagesQuery.data]);

  useEffect(() => {
    if (activeConversation) {
      setMode(activeConversation.isDemo ? 'demo' : 'real');
    }
  }, [activeConversation]);

  useEffect(() => {
    if (threadBottomRef.current && typeof threadBottomRef.current.scrollIntoView === 'function') {
      threadBottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, sendMessageMutation.isPending]);

  function handleSelectMode(nextMode: AssistantMode) {
    setMode(nextMode);
    setSubmitError(null);
    if (activeConversation && activeConversation.isDemo !== (nextMode === 'demo')) {
      setSelectedConversationId(null);
    }
  }

  async function handleStartNewConversation() {
    if (!user || !activeOrganization) return;
    setSubmitError(null);
    try {
      const created = await createConversationMutation.mutateAsync({
        organizationId: activeOrganization.id,
        userId: user.id,
        isDemo: mode === 'demo',
      });
      setSelectedConversationId(created.id);
      setMobileHistoryOpen(false);
    } catch (err) {
      setSubmitError(toAppError(err).message);
    }
  }

  async function handleDeleteConversation(conversationId: string) {
    if (!activeOrganization) return;
    setSubmitError(null);
    try {
      await deleteConversationMutation.mutateAsync({
        organizationId: activeOrganization.id,
        conversationId,
      });
      if (selectedConversationId === conversationId) {
        setSelectedConversationId(null);
      }
    } catch (err) {
      setSubmitError(toAppError(err).message);
    }
  }

  async function submitQuestion(rawQuestion: string, overrideMode?: AssistantMode) {
    const clean = rawQuestion.trim();
    if (!clean || !user || !activeOrganization) return;

    const effectiveMode = overrideMode ?? mode;
    setSubmitError(null);

    try {
      let targetConversationId = activeConversation?.id ?? null;

      // Always keep Real and Demo conversations strictly separated
      if (
        !targetConversationId ||
        (activeConversation && activeConversation.isDemo !== (effectiveMode === 'demo'))
      ) {
        const created = await createConversationMutation.mutateAsync({
          organizationId: activeOrganization.id,
          userId: user.id,
          title: `${effectiveMode === 'demo' ? '[DEMO] ' : ''}${clean.slice(0, 80)}`,
          isDemo: effectiveMode === 'demo',
        });
        targetConversationId = created.id;
        setSelectedConversationId(created.id);
      }

      const previousUserQueries = messages
        .filter((m) => m.senderType === 'user')
        .map((m) => m.content);

      const conversationHistory = messages
        .filter((m) => m.senderType === 'user' || m.senderType === 'assistant')
        .slice(-6)
        .map((m) => ({
          role: m.senderType as 'user' | 'assistant',
          content: m.content,
        }));

      setDraftQuery('');
      await sendMessageMutation.mutateAsync({
        organizationId: activeOrganization.id,
        organizationName: activeOrganization.name,
        userId: user.id,
        userRole: activeRole,
        conversationId: targetConversationId,
        query: clean,
        mode: effectiveMode,
        previousUserQueries,
        conversationHistory,
      });
    } catch (err) {
      setSubmitError(toAppError(err).message);
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    voice.stopListening();
    void submitQuestion(draftQuery);
  }

  useEffect(() => {
    const incomingPrompt = searchParams.get('prompt')?.trim();
    if (!incomingPrompt || !user || !activeOrganization) return;
    if (handledPromptRef.current === incomingPrompt) return;

    handledPromptRef.current = incomingPrompt;
    setMode('real');
    setSearchParams({}, { replace: true });
    void submitQuestion(incomingPrompt, 'real');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, user, activeOrganization]);

  const myceliumReady = myceliumStatusQuery.data?.state === 'ready';
  const aiConfigured = Boolean(aiHealthQuery.data?.configured);
  const aiModelLabel = aiHealthQuery.data?.chatModel ?? 'gemini-flash-lite-latest';

  function renderConversationList(onPicked?: () => void) {
    if (conversationsQuery.isLoading) {
      return (
        <div className="space-y-2 p-3">
          <div className="h-11 animate-pulse rounded-lg bg-surface-subtle" />
          <div className="h-11 animate-pulse rounded-lg bg-surface-subtle" />
        </div>
      );
    }

    if (conversations.length === 0) {
      return (
        <p className="px-4 py-8 text-center text-xs text-ink-muted">
          Sin conversaciones todavía. Escribe tu primera consulta para iniciar un hilo.
        </p>
      );
    }

    return conversations.map((conv) => {
      const isSelected = conv.id === activeConversation?.id;
      return (
        <div
          key={conv.id}
          className={cn(
            'group flex items-center justify-between gap-2 px-3.5 py-3 transition-colors',
            isSelected ? 'bg-cloud' : 'hover:bg-cloud/60',
          )}
        >
          <button
            type="button"
            onClick={() => {
              setSelectedConversationId(conv.id);
              onPicked?.();
            }}
            className="min-w-0 flex-1 text-left cursor-pointer"
          >
            <div className="flex items-center gap-1.5">
              {conv.isDemo && (
                <span className="shrink-0 rounded bg-navy px-1 py-0.5 font-mono text-[9px] text-cloud">
                  DEMO
                </span>
              )}
              <p className="truncate text-xs font-medium text-navy">{conv.title}</p>
            </div>
            <p className="mt-0.5 font-mono text-[10px] text-ink-muted">
              {formatRelativeTime(conv.updatedAt)}
            </p>
          </button>

          <button
            type="button"
            aria-label={`Eliminar conversación ${conv.title}`}
            onClick={() => void handleDeleteConversation(conv.id)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted opacity-75 hover:bg-surface-subtle hover:text-danger hover:opacity-100 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      );
    });
  }

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {/* Compact Editorial Header (collapses automatically on mobile while typing) */}
      <header className="keyboard-compact-hide flex flex-col gap-2.5 border-b border-border-subtle pb-3 lg:flex-row lg:items-end lg:justify-between lg:pb-4">
        <div className="min-w-0 space-y-1">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
            <Badge variant="info" className="shrink-0 text-[11px]">
              UBIKA Assistant
            </Badge>
            <Badge
              variant={aiConfigured ? 'verified' : 'warning'}
              className="shrink-0 font-mono text-[10px] sm:text-[11px]"
            >
              IA: {aiConfigured ? `Gemini (${aiModelLabel})` : 'Pendiente GEMINI_API_KEY'}
            </Badge>
            {myceliumReady && (
              <Badge variant="verified" className="shrink-0 font-mono text-[10px] sm:text-[11px]">
                Grafo activo
              </Badge>
            )}
          </div>
          <h1 className="font-sans text-lg font-bold tracking-tight text-navy sm:text-2xl">
            Consulta la memoria empresarial
          </h1>
          <p className="hidden max-w-2xl text-xs leading-relaxed text-ink-secondary lg:block">
            Respuestas basadas en evidencia real de{' '}
            <strong className="font-semibold text-navy">{activeOrganization?.name}</strong>,
            distinguiendo hechos citados, inferencias e información faltante.
          </p>
        </div>

        {/* Unified Controls Row: Real/Demo Toggle + Mobile History & New Chat */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex flex-1 rounded-xl border border-border-subtle bg-surface p-0.5 sm:flex-none">
            <button
              type="button"
              onClick={() => handleSelectMode('real')}
              className={cn(
                'inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer sm:flex-none sm:px-3',
                mode === 'real' ? 'bg-navy text-cloud' : 'text-ink-secondary hover:text-navy',
              )}
            >
              <Database className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Memoria real</span>
            </button>
            {appEnv.isDemoModeEnabled && (
              <button
                type="button"
                onClick={() => handleSelectMode('demo')}
                className={cn(
                  'inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors cursor-pointer sm:flex-none sm:px-3',
                  mode === 'demo' ? 'bg-navy text-cloud' : 'text-ink-secondary hover:text-navy',
                )}
              >
                <FlaskConical className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Modo Demo</span>
              </button>
            )}
          </div>

          {/* Mobile Quick History & New Thread Triggers */}
          <div className="flex shrink-0 items-center gap-1.5 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              aria-label={`Abrir historial (${conversations.length})`}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-2.5 text-xs font-medium text-navy active:bg-surface-subtle cursor-pointer"
            >
              <History className="h-3.5 w-3.5 text-ink-secondary" />
              <span className="font-mono text-[11px]">{conversations.length}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleStartNewConversation()}
              disabled={createConversationMutation.isPending}
              aria-label="Nueva conversación"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-surface text-navy active:bg-surface-subtle cursor-pointer disabled:opacity-50"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Honest Mode Banner */}
      {mode === 'demo' && (
        <Alert variant="warning" title="Modo Demostración separado activo">
          Respuestas sobre un <strong>conjunto de datos ficticio</strong> para mostrar citas,
          inferencias y vacíos sin mezclar datos reales de tu organización.
        </Alert>
      )}

      {/* Viewport-Locked Chat Workspace (Fits cleanly above mobile bottom bar) */}
      <div className="grid gap-4 lg:h-[calc(100dvh-16.5rem)] lg:min-h-[520px] lg:grid-cols-12">
        {/* Desktop Conversation History Sidebar */}
        <aside className="hidden min-h-0 flex-col overflow-hidden rounded-xl border border-border-subtle bg-surface shadow-[var(--shadow-card)] lg:col-span-4 lg:flex xl:col-span-3">
          <div className="flex shrink-0 items-center justify-between border-b border-border-subtle px-4 py-3">
            <span className="text-xs font-semibold text-navy">
              Historial ({conversations.length})
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleStartNewConversation()}
              isLoading={createConversationMutation.isPending}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Nueva
            </Button>
          </div>

          <div className="flex-1 divide-y divide-border-subtle overflow-y-auto overscroll-contain">
            {renderConversationList()}
          </div>
        </aside>

        {/* Active Chat Thread (Scrolls internally; composer stays permanently visible above keyboard) */}
        <section className="assistant-chat-viewport flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-cloud shadow-[var(--shadow-card)] lg:col-span-8 lg:rounded-xl xl:col-span-9">
          {/* Active Thread Context Strip on Mobile (only shown when inside an existing thread) */}
          {activeConversation && (
            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border-subtle bg-surface/90 px-3.5 py-2 lg:hidden">
              <div className="flex min-w-0 items-center gap-1.5">
                {activeConversation.isDemo && (
                  <span className="shrink-0 rounded bg-navy px-1.5 py-0.5 font-mono text-[9px] text-cloud">
                    DEMO
                  </span>
                )}
                <p className="truncate text-xs font-semibold text-navy">
                  {activeConversation.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedConversationId(null)}
                className="shrink-0 text-[11px] font-medium text-electric-dark"
              >
                Limpiar
              </button>
            </div>
          )}

          {/* Scrollable Messages Viewport */}
          <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain p-3 sm:space-y-4 sm:p-5">
            {messagesQuery.isLoading && activeConversation ? (
              <div className="space-y-3">
                <div className="h-14 animate-pulse rounded-xl bg-surface" />
                <div className="h-28 animate-pulse rounded-xl bg-surface" />
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto flex h-full max-w-2xl flex-col justify-center py-2 text-center sm:py-6">
                <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-surface text-navy sm:mb-3 sm:h-11 sm:w-11">
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <h2 className="font-sans text-sm font-semibold text-navy sm:text-base">
                  {mode === 'demo'
                    ? 'Prueba los 3 casos de uso en Modo Demostración'
                    : 'Pregunta sobre tu memoria empresarial'}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {mode === 'demo'
                    ? 'Toca un escenario para ver cómo UBIKA cita fuentes, declara inferencias y reporta vacíos.'
                    : 'Consulta tu memoria, genera reportes ejecutivos o pídele crear y actualizar proyectos, decisiones y procesos.'}
                </p>

                {/* Mobile: sleek vertical quick-prompt list; Desktop: 3-col cards */}
                <div className="mt-3.5 grid gap-2 text-left sm:mt-5 sm:grid-cols-3 sm:gap-2.5">
                  {(mode === 'demo'
                    ? DEMO_PROMPT_PRESETS
                    : [
                        {
                          id: 'report',
                          label: 'Reporte ejecutivo',
                          question:
                            'Genera un reporte ejecutivo completo con el estado actual de nuestros proyectos, decisiones y procesos.',
                        },
                        {
                          id: 'update-prj',
                          label: 'Gestionar proyectos',
                          question:
                            'Agrega 3 tareas pendientes clave al proyecto activo actual para cumplir su fecha meta.',
                        },
                        {
                          id: 'doc-proc',
                          label: 'Crear proceso',
                          question:
                            'Crea un proceso operativo de incorporación de nuevos miembros con 4 pasos claros.',
                        },
                      ]
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={sendMessageMutation.isPending}
                      onClick={() => void submitQuestion(preset.question, mode)}
                      className="group flex items-center justify-between gap-2.5 rounded-xl border border-border-subtle bg-surface p-3 transition-colors hover:border-electric active:bg-surface-subtle sm:flex-col sm:items-start sm:justify-start sm:p-3.5 cursor-pointer disabled:opacity-50"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-semibold uppercase text-electric-dark">
                          {preset.label}
                        </span>
                        <p className="mt-0.5 line-clamp-2 text-xs font-medium leading-snug text-navy sm:mt-1 sm:line-clamp-none">
                          “{preset.question}”
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 sm:hidden" />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => <StructuredMessageCard key={msg.id} message={msg} />)
            )}

            {sendMessageMutation.isPending && (
              <div className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-surface px-3.5 py-2.5 text-xs text-ink-secondary">
                <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-navy border-t-transparent" />
                <span>
                  {mode === 'demo'
                    ? 'Generando respuesta en Modo Demostración...'
                    : 'Consultando memoria empresarial y generando respuesta...'}
                </span>
              </div>
            )}
            <div ref={threadBottomRef} />
          </div>

          {/* Pinned Native-Style Composer */}
          <div className="shrink-0 border-t border-border-subtle bg-surface p-2.5 sm:p-3.5">
            {submitError && (
              <div className="mb-2.5">
                <Alert variant="danger">{submitError}</Alert>
              </div>
            )}
            {voice.voiceError && (
              <div className="mb-2.5">
                <Alert variant="warning">{voice.voiceError}</Alert>
              </div>
            )}
            {voice.isListening && (
              <div className="mb-2 rounded-xl border border-electric/30 bg-electric/5 px-3 py-1.5 text-xs text-navy">
                <span className="font-semibold text-electric-dark">Micrófono activo: </span>
                {voice.interimText || 'Habla para dictar tu consulta...'}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="flex items-end gap-2">
              {voice.isSupported && (
                <button
                  type="button"
                  onClick={voice.toggleListening}
                  disabled={sendMessageMutation.isPending}
                  aria-label={voice.isListening ? 'Detener dictado por voz' : 'Dictar consulta por voz'}
                  title={voice.isListening ? 'Detener micrófono' : 'Hablar con UBIKA'}
                  className={cn(
                    'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer sm:h-12 sm:w-12',
                    voice.isListening
                      ? 'border-danger bg-danger/10 text-danger animate-pulse'
                      : 'border-border-subtle bg-cloud text-ink-secondary hover:border-electric hover:text-navy',
                  )}
                >
                  {voice.isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
              )}
              <textarea
                rows={1}
                value={draftQuery}
                onChange={(e) => setDraftQuery(e.target.value)}
                onFocus={() => {
                  window.setTimeout(() => {
                    if (
                      threadBottomRef.current &&
                      typeof threadBottomRef.current.scrollIntoView === 'function'
                    ) {
                      threadBottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
                    }
                  }, 180);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    voice.stopListening();
                    void submitQuestion(draftQuery);
                  }
                }}
                placeholder={
                  mode === 'demo'
                    ? '[DEMO] Pregunta sobre procesos, acuerdos o proyectos...'
                    : 'Escribe o dicta con el micrófono tu consulta sobre la empresa...'
                }
                disabled={sendMessageMutation.isPending}
                aria-label="Escribir consulta para UBIKA Assistant"
                className="block max-h-28 min-h-[44px] flex-1 resize-none rounded-xl border border-border-subtle bg-cloud px-3.5 py-2.5 text-base leading-snug text-navy placeholder:text-neutral-gray focus:border-electric focus:bg-surface focus:outline-none focus:ring-2 focus:ring-electric/20 disabled:opacity-60 sm:min-h-[48px] sm:text-sm"
              />
              <Button
                type="submit"
                isLoading={sendMessageMutation.isPending}
                disabled={!draftQuery.trim()}
                aria-label="Enviar consulta"
                className="h-11 w-11 shrink-0 rounded-xl p-0 sm:h-12 sm:w-auto sm:px-4"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Consultar</span>
              </Button>
            </form>
          </div>
        </section>
      </div>

      {/* Mobile Conversation History Bottom Sheet */}
      {mobileHistoryOpen && (
        <div
          className="keyboard-safe-dialog fixed inset-0 z-50 flex items-end lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-navy/45 backdrop-blur-[2px]"
            onClick={() => setMobileHistoryOpen(false)}
          />
          <div className="keyboard-safe-sheet safe-pb relative flex max-h-[82dvh] w-full flex-col rounded-t-2xl bg-surface shadow-[var(--shadow-elevated)]">
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border-strong" />
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
              <span className="font-sans text-sm font-bold text-navy">
                Historial ({conversations.length})
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleStartNewConversation()}
                  isLoading={createConversationMutation.isPending}
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  Nueva
                </Button>
                <button
                  type="button"
                  onClick={() => setMobileHistoryOpen(false)}
                  aria-label="Cerrar historial"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-subtle"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 divide-y divide-border-subtle overflow-y-auto overscroll-contain">
              {renderConversationList(() => setMobileHistoryOpen(false))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
