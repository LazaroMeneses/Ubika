import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Database,
  FlaskConical,
  Layers,
  MessageSquarePlus,
  MessageSquareText,
  Send,
  Trash2,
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
  const aiModelLabel = aiHealthQuery.data?.chatModel ?? 'gemini-2.5-flash';

  return (
    <div className="space-y-5">
      {/* Header & Engine Mode Switcher */}
      <header className="flex flex-col gap-3 border-b border-border-subtle pb-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="info">UBIKA Assistant</Badge>
            <Badge
              variant={aiConfigured ? 'verified' : 'warning'}
              className="font-mono text-[11px]"
            >
              IA: {aiConfigured ? `Gemini (${aiModelLabel})` : 'Pendiente GEMINI_API_KEY'}
            </Badge>
            <Badge variant={myceliumReady ? 'verified' : 'neutral'} className="font-mono text-[11px]">
              Mycelium: {myceliumReady ? 'Proxy activo' : 'Integración pendiente'}
            </Badge>
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">
            Consulta la memoria empresarial
          </h1>
          <p className="max-w-2xl text-xs leading-relaxed text-ink-secondary sm:text-sm">
            Respuestas estrictamente basadas en evidencia real de{' '}
            <strong className="font-semibold text-navy">{activeOrganization?.name}</strong>,
            distinguiendo hechos citados, inferencias e información faltante.
          </p>
        </div>

        {/* Strict Real vs Demo Mode Toggle */}
        <div className="inline-flex self-start rounded-xl border border-border-subtle bg-surface p-1 lg:self-auto">
          <button
            type="button"
            onClick={() => handleSelectMode('real')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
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
                'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface px-4 py-2.5 text-xs text-ink-secondary">
            <div className="flex items-center gap-2">
              <Layers className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              <span>
                Consultando memoria real en <strong>Supabase (document_chunks + procesos + decisiones + proyectos)</strong>.
                Integración de grafo <strong>Mycelium</strong> pendiente de proxy (<code>VITE_MYCELIUM_PROXY_URL</code>).
              </span>
            </div>
          </div>
        )
      )}

      {/* Dual-Pane Workspace */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Conversation History Sidebar */}
        <aside className="flex flex-col rounded-xl border border-border-subtle bg-surface shadow-[var(--shadow-card)] lg:col-span-4 xl:col-span-3">
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
            <span className="text-xs font-semibold text-navy">Historial ({conversations.length})</span>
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

          <div className="max-h-60 divide-y divide-border-subtle overflow-y-auto lg:max-h-[540px]">
            {conversationsQuery.isLoading ? (
              <div className="space-y-2 p-3">
                <div className="h-10 animate-pulse rounded bg-surface-subtle" />
                <div className="h-10 animate-pulse rounded bg-surface-subtle" />
              </div>
            ) : conversations.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-ink-muted">
                Sin conversaciones todavía. Escribe tu primera consulta para iniciar un hilo.
              </p>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === activeConversation?.id;
                return (
                  <div
                    key={conv.id}
                    className={cn(
                      'group flex items-center justify-between gap-2 px-3.5 py-2.5 transition-colors',
                      isSelected ? 'bg-cloud' : 'hover:bg-cloud/60',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedConversationId(conv.id)}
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
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded text-ink-muted opacity-60 hover:bg-surface-subtle hover:text-danger hover:opacity-100 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Active Chat Thread */}
        <section className="flex min-h-[540px] flex-col rounded-xl border border-border-subtle bg-cloud shadow-[var(--shadow-card)] lg:col-span-8 xl:col-span-9">
          <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
            {messagesQuery.isLoading && activeConversation ? (
              <div className="space-y-3">
                <div className="h-16 animate-pulse rounded-xl bg-surface" />
                <div className="h-32 animate-pulse rounded-xl bg-surface" />
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto max-w-2xl py-6 text-center">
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
                    : 'UBIKA buscará en los documentos indexados en Memory y en tus registros de Procesos, Decisiones y Proyectos. Si no hay evidencia suficiente, te indicará exactamente qué falta.'}
                </p>

                <div className="mt-5 grid gap-2.5 text-left sm:grid-cols-3">
                  {DEMO_PROMPT_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={sendMessageMutation.isPending}
                      onClick={() => void submitQuestion(preset.question, mode)}
                      className="rounded-xl border border-border-subtle bg-surface p-3.5 transition-colors hover:border-electric hover:bg-surface cursor-pointer disabled:opacity-50"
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
                <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-navy border-t-transparent" />
                <span>
                  {mode === 'demo'
                    ? 'Generando respuesta en Modo Demostración...'
                    : 'Consultando fragmentos indexados y registros multi-tenant en Supabase...'}
                </span>
              </div>
            )}
            <div ref={threadBottomRef} />
          </div>

          {/* Error + Composer */}
          <div className="border-t border-border-subtle bg-surface p-3.5 sm:p-4">
            {submitError && (
              <div className="mb-3">
                <Alert variant="danger">{submitError}</Alert>
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="flex items-end gap-2.5">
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
                    ? '[MODO DEMO] Pregunta sobre onboarding, decisiones de reunión o estado de proyectos...'
                    : 'Pregunta sobre un procedimiento, decisión, documento o proyecto de tu empresa...'
                }
                disabled={sendMessageMutation.isPending}
                aria-label="Escribir consulta para UBIKA Assistant"
                className="block min-h-[44px] flex-1 resize-none rounded-xl border border-border-subtle bg-cloud px-3.5 py-2.5 text-sm text-navy placeholder:text-neutral-gray focus:border-electric focus:bg-surface focus:outline-none focus:ring-2 focus:ring-electric/20 disabled:opacity-60"
              />
              <Button
                type="submit"
                isLoading={sendMessageMutation.isPending}
                disabled={!draftQuery.trim()}
                className="h-11 px-4"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Consultar</span>
              </Button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
