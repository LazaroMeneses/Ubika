import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Database,
  FlaskConical,
  History,
  Layers,
  MessageSquarePlus,
  MessageSquareText,
  Send,
  Trash2,
  X,
} from 'lucide-react';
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
import type { AssistantMode } from '@/services/assistant.service';
import { DEMO_PROMPT_PRESETS } from '@/services/demo-memory.service';
import { cn } from '@/utils/cn';
import { appEnv } from '@/utils/env';
import { toAppError } from '@/utils/errors';
import { formatRelativeTime } from '@/utils/format';

export function AssistantPage() {
  const { user, activeOrganization } = useAuth();
  const myceliumStatusQuery = useMyceliumStatus();
  const aiHealthQuery = useAIHealth();

  const conversationsQuery = useAssistantConversations(activeOrganization?.id);
  const createConversationMutation = useCreateConversationMutation();
  const deleteConversationMutation = useDeleteConversationMutation();
  const sendMessageMutation = useSendAssistantMessageMutation();

  const [mode, setMode] = useState<AssistantMode>('real');
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [draftQuery, setDraftQuery] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const threadBottomRef = useRef<HTMLDivElement | null>(null);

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
      threadBottomRef.current.scrollIntoView({ behavior: 'smooth' });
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
    void submitQuestion(draftQuery);
  }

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
                <span className="rounded bg-navy px-1 py-0.5 font-mono text-[9px] text-cloud">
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
    <div className="space-y-4 sm:space-y-5">
      {/* Header & Engine Mode Switcher */}
      <header className="flex flex-col gap-3 border-b border-border-subtle pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
            <Badge variant="info" className="shrink-0">
              UBIKA Assistant
            </Badge>
            <Badge
              variant={aiConfigured ? 'verified' : 'warning'}
              className="shrink-0 font-mono text-[11px]"
            >
              IA: {aiConfigured ? `Gemini (${aiModelLabel})` : 'Pendiente GEMINI_API_KEY'}
            </Badge>
            <Badge
              variant={myceliumReady ? 'verified' : 'neutral'}
              className="shrink-0 font-mono text-[11px]"
            >
              Mycelium: {myceliumReady ? 'Proxy activo' : 'Integración pendiente'}
            </Badge>
          </div>
          <h1 className="font-sans text-xl font-bold tracking-tight text-navy sm:text-2xl">
            Consulta la memoria empresarial
          </h1>
          <p className="hidden max-w-2xl text-xs leading-relaxed text-ink-secondary sm:block sm:text-sm">
            Respuestas estrictamente basadas en evidencia real de{' '}
            <strong className="font-semibold text-navy">{activeOrganization?.name}</strong>,
            distinguiendo hechos citados, inferencias e información faltante.
          </p>
        </div>

        {/* Strict Real vs Demo Mode Toggle (Full-width segmented control on mobile) */}
        <div className="grid grid-cols-2 rounded-xl border border-border-subtle bg-surface p-1 sm:inline-flex sm:self-start lg:self-auto">
          <button
            type="button"
            onClick={() => handleSelectMode('real')}
            className={cn(
              'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer sm:h-8',
              mode === 'real' ? 'bg-navy text-cloud' : 'text-ink-secondary hover:text-navy',
            )}
          >
            <Database className="h-3.5 w-3.5" />
            Memoria real
          </button>
          {appEnv.isDemoModeEnabled && (
            <button
              type="button"
              onClick={() => handleSelectMode('demo')}
              className={cn(
                'inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer sm:h-8',
                mode === 'demo' ? 'bg-navy text-cloud' : 'text-ink-secondary hover:text-navy',
              )}
            >
              <FlaskConical className="h-3.5 w-3.5" />
              Modo Demo
            </button>
          )}
        </div>
      </header>

      {/* Honest Mode Banner */}
      {mode === 'demo' ? (
        <Alert variant="warning" title="Modo Demostración separado activo">
          Las respuestas en este modo utilizan un <strong>conjunto de datos ficticio</strong> para
          demostrar los 3 casos de uso clave de UBIKA sin mezclar ni simular consultas reales al
          motor de tu organización.
        </Alert>
      ) : (
        !myceliumReady && (
          <div className="hidden items-center gap-2 rounded-lg border border-border-subtle bg-surface px-4 py-2.5 text-xs text-ink-secondary sm:flex">
            <Layers className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
            <span>
              Consultando memoria real en{' '}
              <strong>Supabase (document_chunks + procesos + decisiones + proyectos)</strong>.
              Integración de grafo <strong>Mycelium</strong> pendiente de proxy (
              <code>VITE_MYCELIUM_PROXY_URL</code>).
            </span>
          </div>
        )
      )}

      {/* Dual-Pane Workspace (Chat-first on mobile, Dual-pane on desktop) */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Desktop Conversation History Sidebar */}
        <aside className="hidden flex-col rounded-xl border border-border-subtle bg-surface shadow-[var(--shadow-card)] lg:col-span-4 lg:flex xl:col-span-3">
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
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

          <div className="max-h-[560px] divide-y divide-border-subtle overflow-y-auto">
            {renderConversationList()}
          </div>
        </aside>

        {/* Active Chat Thread */}
        <section className="flex min-h-[60dvh] flex-col overflow-hidden rounded-2xl border border-border-subtle bg-cloud shadow-[var(--shadow-card)] lg:col-span-8 lg:min-h-[580px] lg:rounded-xl xl:col-span-9">
          {/* Mobile Chat Toolbar (History Sheet Trigger + New Thread) */}
          <div className="flex items-center justify-between gap-2 border-b border-border-subtle bg-surface px-3.5 py-2.5 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-border-subtle bg-cloud px-3 text-xs font-medium text-navy active:bg-surface-subtle cursor-pointer"
            >
              <History className="h-3.5 w-3.5 text-ink-secondary" />
              <span>Historial ({conversations.length})</span>
            </button>

            <span className="min-w-0 flex-1 truncate text-center text-[11px] font-medium text-ink-muted">
              {activeConversation?.title ?? 'Nueva conversación'}
            </span>

            <Button
              variant="secondary"
              size="sm"
              className="h-9 px-2.5"
              onClick={() => void handleStartNewConversation()}
              isLoading={createConversationMutation.isPending}
              aria-label="Iniciar nueva conversación"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-3.5 sm:p-6">
            {messagesQuery.isLoading && activeConversation ? (
              <div className="space-y-3">
                <div className="h-16 animate-pulse rounded-xl bg-surface" />
                <div className="h-32 animate-pulse rounded-xl bg-surface" />
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto max-w-2xl py-3 text-center sm:py-6">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-border-subtle bg-surface text-navy">
                  <MessageSquareText className="h-5 w-5" />
                </div>
                <h2 className="font-sans text-base font-semibold text-navy">
                  {mode === 'demo'
                    ? 'Prueba los 3 escenarios principales en Modo Demostración'
                    : 'Consulta la memoria real de tu organización'}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  {mode === 'demo'
                    ? 'Selecciona cualquiera de los 3 casos de uso operativos para ver cómo UBIKA cita fuentes, declara inferencias y señala datos faltantes.'
                    : 'UBIKA buscará en tus documentos indexados, procesos, decisiones y proyectos. Si no hay evidencia suficiente, te dirá qué falta.'}
                </p>

                <div className="mt-4 grid gap-2.5 text-left sm:mt-5 sm:grid-cols-3">
                  {DEMO_PROMPT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={sendMessageMutation.isPending}
                      onClick={() => void submitQuestion(preset.question, mode)}
                      className="rounded-xl border border-border-subtle bg-surface p-3.5 transition-colors hover:border-electric active:bg-surface-subtle cursor-pointer disabled:opacity-50"
                    >
                      <span className="font-mono text-[10px] font-semibold uppercase text-electric-dark">
                        {preset.label}
                      </span>
                      <p className="mt-1 text-xs font-medium leading-snug text-navy">
                        “{preset.question}”
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => <StructuredMessageCard key={msg.id} message={msg} />)
            )}

            {sendMessageMutation.isPending && (
              <div className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-surface px-4 py-3 text-xs text-ink-secondary">
                <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-navy border-t-transparent" />
                <span>
                  {mode === 'demo'
                    ? 'Generando respuesta en Modo Demostración...'
                    : 'Consultando fragmentos indexados y registros multi-tenant en Supabase...'}
                </span>
              </div>
            )}
            <div ref={threadBottomRef} />
          </div>

          {/* Error + Sticky Mobile-Friendly Composer */}
          <div className="border-t border-border-subtle bg-surface p-3 sm:p-4">
            {submitError && (
              <div className="mb-3">
                <Alert variant="danger">{submitError}</Alert>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="flex items-end gap-2">
              <textarea
                rows={2}
                value={draftQuery}
                onChange={(e) => setDraftQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void submitQuestion(draftQuery);
                  }
                }}
                placeholder={
                  mode === 'demo'
                    ? '[MODO DEMO] Pregunta sobre onboarding, decisiones o proyectos...'
                    : 'Pregunta sobre un proceso, decisión, documento o proyecto...'
                }
                disabled={sendMessageMutation.isPending}
                aria-label="Escribir consulta para UBIKA Assistant"
                className="block min-h-[44px] flex-1 resize-none rounded-xl border border-border-subtle bg-cloud px-3.5 py-2.5 text-base text-navy placeholder:text-neutral-gray focus:border-electric focus:bg-surface focus:outline-none focus:ring-2 focus:ring-electric/20 disabled:opacity-60 sm:text-sm"
              />
              <Button
                type="submit"
                isLoading={sendMessageMutation.isPending}
                disabled={!draftQuery.trim()}
                aria-label="Enviar consulta"
                className="h-11 shrink-0 rounded-xl px-3.5 sm:px-4"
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
        <div className="fixed inset-0 z-50 flex items-end lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-navy/45 backdrop-blur-[2px]"
            onClick={() => setMobileHistoryOpen(false)}
          />
          <div className="safe-pb relative flex max-h-[80dvh] w-full flex-col rounded-t-2xl bg-surface shadow-[var(--shadow-elevated)]">
            <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-border-strong" />
            <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
              <span className="font-sans text-sm font-bold text-navy">
                Historial de conversaciones ({conversations.length})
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
            <div className="flex-1 divide-y divide-border-subtle overflow-y-auto">
              {renderConversationList(() => setMobileHistoryOpen(false))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
