import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  BookOpenCheck,
  Database,
  FileText,
  FolderKanban,
  GitCommitHorizontal,
  Layers,
  MessageSquareText,
  Mic,
  RefreshCw,
  Sparkles,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useAuth } from '@/features/authentication/auth-context';
import { describeActivityAction, useDashboardSnapshot } from '@/features/dashboard';
import { MeetingCaptureDrawer } from '@/features/memory';
import { useEnvironmentStatus } from '@/hooks/useEnvironmentStatus';
import { enterpriseSeedService } from '@/services/enterprise-seed.service';
import type { ConnectedSourceStatus, DecisionStatus, ProjectStatus } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import {
  canWriteWorkspaceContent,
  ROLE_LABELS,
  formatRelativeTime,
  formatShortDate,
} from '@/utils/format';

const SOURCE_STATUS_META: Record<ConnectedSourceStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: 'Activa', variant: 'verified' },
  pending_setup: { label: 'Pendiente', variant: 'warning' },
  error: { label: 'Error', variant: 'danger' },
  disabled: { label: 'Desactivada', variant: 'neutral' },
};

const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; variant: BadgeVariant }> = {
  planning: { label: 'Planificación', variant: 'neutral' },
  active: { label: 'Activo', variant: 'verified' },
  at_risk: { label: 'En riesgo', variant: 'warning' },
  on_hold: { label: 'En pausa', variant: 'neutral' },
  completed: { label: 'Completado', variant: 'info' },
  archived: { label: 'Archivado', variant: 'neutral' },
};

const DECISION_STATUS_META: Record<DecisionStatus, { label: string; variant: BadgeVariant }> = {
  proposed: { label: 'Propuesta', variant: 'neutral' },
  approved: { label: 'Aprobada', variant: 'verified' },
  superseded: { label: 'Reemplazada', variant: 'warning' },
  reverted: { label: 'Revertida', variant: 'danger' },
};

export function DashboardPage() {
  const { user, profile, activeOrganization, activeRole } = useAuth();
  const queryClient = useQueryClient();
  const env = useEnvironmentStatus();
  const canWrite = canWriteWorkspaceContent(activeRole);
  const { data: snapshot, isLoading, isFetching, error, refetch } = useDashboardSnapshot(
    activeOrganization?.id,
  );

  const [isMeetingOpen, setIsMeetingOpen] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [seedStepLabel, setSeedStepLabel] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const firstName = profile?.fullName?.trim().split(/\s+/)[0] || 'equipo';

  async function handleSeedEnterpriseCase() {
    if (!activeOrganization || !user) return;
    setActionError(null);
    setActionSuccess(null);
    setIsSeeding(true);
    setSeedStepLabel('Iniciando semilla empresarial...');
    try {
      const res = await enterpriseSeedService.seedRealisticEnterpriseCase({
        organizationId: activeOrganization.id,
        userId: user.id,
        onStep: (label) => setSeedStepLabel(label),
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['memory', 'documents'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'projects'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'decisions'] }),
        queryClient.invalidateQueries({ queryKey: ['operations', 'processes'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setActionSuccess(
        `Caso empresarial listo: ${res.documentsCreated} documentos indexados, ${res.projectsCreated} proyectos, ${res.decisionsCreated} decisiones y ${res.processesCreated} procesos vinculados.`,
      );
    } catch (err) {
      setActionError(toAppError(err).message);
    } finally {
      setIsSeeding(false);
      setSeedStepLabel(null);
    }
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Header & Welcome */}
      <section className="flex flex-col gap-4 border-b border-border-subtle pb-5 sm:flex-row sm:items-end sm:justify-between sm:pb-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <Badge variant="verified">{activeOrganization?.name ?? 'Organización'}</Badge>
            {activeRole && (
              <Badge variant="neutral" className="font-mono">
                {ROLE_LABELS[activeRole]}
              </Badge>
            )}
            <Badge variant="info">Datos reales en vivo</Badge>
          </div>
          <h1 className="font-sans text-xl font-bold tracking-tight text-navy sm:text-3xl">
            Hola, {firstName}. Tu empresa tiene memoria.
          </h1>
          <p className="max-w-2xl text-xs leading-relaxed text-ink-secondary sm:text-sm">
            Estado operativo en tiempo real de{' '}
            <strong className="font-semibold text-navy">
              {activeOrganization?.name ?? 'tu organización'}
            </strong>
            . Todos los indicadores provienen directamente de las tablas multi-tenant con RLS en
            Supabase.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Button
            variant="secondary"
            size="sm"
            className="h-10 sm:h-8"
            onClick={() => void refetch()}
            isLoading={isFetching && !isLoading}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Actualizar
          </Button>
          {canWrite && (
            <Button
              variant="secondary"
              size="sm"
              className="h-10 sm:h-8"
              onClick={() => setIsMeetingOpen(true)}
            >
              <Mic className="h-3.5 w-3.5 text-electric" />
              Capturar reunión
            </Button>
          )}
          <Link
            to="/settings"
            className="col-span-2 inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-navy px-3 text-xs font-medium text-cloud transition-colors hover:bg-navy-soft sm:col-span-1 sm:h-8"
          >
            Configurar equipo
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {actionSuccess && <Alert variant="success">{actionSuccess}</Alert>}
      {actionError && <Alert variant="danger">{actionError}</Alert>}

      {error && (
        <Alert variant="danger" title="No fue posible cargar el resumen operativo">
          {error instanceof Error ? error.message : 'Error consultando indicadores en Supabase.'}
        </Alert>
      )}

      {/* Slim 1-line accelerator shown ONLY when workspace is 100% empty */}
      {!isLoading &&
        canWrite &&
        snapshot &&
        snapshot.documents.total === 0 &&
        snapshot.totalProjects === 0 &&
        snapshot.totalDecisions === 0 &&
        snapshot.totalProcesses === 0 && (
          <div className="flex flex-col gap-2.5 rounded-xl border border-electric/25 bg-surface px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-ink-secondary">
              <strong className="font-semibold text-navy">Workspace nuevo:</strong>{' '}
              {isSeeding && seedStepLabel
                ? seedStepLabel
                : '¿Quieres poblar un caso corporativo realista completo con vectores en 1 clic?'}
            </p>
            <Button
              size="sm"
              className="shrink-0"
              onClick={() => void handleSeedEnterpriseCase()}
              isLoading={isSeeding}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Cargar caso empresarial
            </Button>
          </div>
        )}

      {/* Real KPI Summary Strip (2-col Bento Grid on Mobile, 5-col on Desktop) */}
      <section aria-label="Resumen de memoria empresarial" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <MetricCard
          icon={<FileText className="h-4 w-4" />}
          label="Documentos"
          value={snapshot?.documents.total}
          sublabel={
            snapshot ? `${snapshot.documents.indexed} indexados` : 'Consultando memoria...'
          }
          isLoading={isLoading}
          to="/memory"
        />
        <MetricCard
          icon={<Database className="h-4 w-4" />}
          label="Fuentes conectadas"
          value={snapshot?.sources.length}
          sublabel={
            snapshot
              ? `${snapshot.sources.filter((s) => s.status === 'active').length} activas`
              : 'Consultando fuentes...'
          }
          isLoading={isLoading}
          to="/memory"
        />
        <MetricCard
          icon={<FolderKanban className="h-4 w-4" />}
          label="Proyectos activos"
          value={snapshot?.totalActiveProjects}
          sublabel={
            snapshot ? `${snapshot.totalProjects} totales registrados` : 'Consultando proyectos...'
          }
          isLoading={isLoading}
          to="/projects"
        />
        <MetricCard
          icon={<GitCommitHorizontal className="h-4 w-4" />}
          label="Decisiones"
          value={snapshot?.totalDecisions}
          sublabel={
            snapshot ? `${snapshot.totalProcesses} procesos internos` : 'Consultando decisiones...'
          }
          isLoading={isLoading}
          to="/decisions"
        />
        <MetricCard
          icon={<Users className="h-4 w-4" />}
          label="Miembros"
          value={snapshot?.totalMembers}
          sublabel={
            snapshot ? `${snapshot.totalConversations} consultas al asistente` : 'Consultando...'
          }
          isLoading={isLoading}
          to="/settings"
          className="col-span-2 lg:col-span-1"
        />
      </section>

      {/* Memory Health & Connected Sources */}
      <section className="grid gap-5 lg:grid-cols-5 lg:gap-6">
        <Card className="overflow-hidden lg:col-span-3">
          <CardHeader className="gap-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <CardTitle className="leading-snug">Estado de la Memoria Documental</CardTitle>
                <CardDescription className="leading-relaxed">
                  Distribución real de procesamiento e indexación en tu organización.
                </CardDescription>
              </div>
              <Link
                to="/memory"
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-cloud px-2.5 text-xs font-medium text-electric-dark transition-colors hover:border-electric hover:bg-surface"
              >
                <span className="hidden sm:inline">Ir a Memory</span>
                <span className="sm:hidden">Memory</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Real Coverage Progress Strip */}
            {(() => {
              const total = snapshot?.documents.total ?? 0;
              const indexed = snapshot?.documents.indexed ?? 0;
              const processing = snapshot?.documents.processing ?? 0;
              const uploaded = snapshot?.documents.uploaded ?? 0;
              const failed = snapshot?.documents.failed ?? 0;
              const indexedPct = total > 0 ? Math.round((indexed / total) * 100) : 0;

              return (
                <>
                  <div className="space-y-2 rounded-xl border border-border-subtle bg-cloud/70 p-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-ink-secondary">
                        Cobertura indexada en memoria
                      </span>
                      {isLoading ? (
                        <span className="h-4 w-16 animate-pulse rounded bg-surface-subtle" />
                      ) : (
                        <span className="font-mono text-xs font-semibold text-navy">
                          {indexed}/{total}{' '}
                          <span className="text-ink-muted">({indexedPct}%)</span>
                        </span>
                      )}
                    </div>
                    <div
                      className="flex h-2 w-full overflow-hidden rounded-full bg-surface-subtle"
                      role="progressbar"
                      aria-label="Porcentaje de documentos indexados"
                      aria-valuenow={indexedPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      {total > 0 && (
                        <>
                          {indexed > 0 && (
                            <div
                              className="h-full bg-mint transition-all"
                              style={{ width: `${(indexed / total) * 100}%` }}
                            />
                          )}
                          {processing > 0 && (
                            <div
                              className="h-full bg-electric transition-all"
                              style={{ width: `${(processing / total) * 100}%` }}
                            />
                          )}
                          {uploaded > 0 && (
                            <div
                              className="h-full bg-navy/50 transition-all"
                              style={{ width: `${(uploaded / total) * 100}%` }}
                            />
                          )}
                          {failed > 0 && (
                            <div
                              className="h-full bg-danger transition-all"
                              style={{ width: `${(failed / total) * 100}%` }}
                            />
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
                    <StatusCounter
                      label="Indexados"
                      code="Indexed"
                      value={indexed}
                      accent="text-mint-dark"
                      dotClassName="bg-mint"
                      isLoading={isLoading}
                    />
                    <StatusCounter
                      label="En proceso"
                      code="Processing"
                      value={processing}
                      accent="text-electric-dark"
                      dotClassName="bg-electric"
                      isLoading={isLoading}
                    />
                    <StatusCounter
                      label="Subidos"
                      code="Uploaded"
                      value={uploaded}
                      accent="text-navy"
                      dotClassName="bg-navy/60"
                      isLoading={isLoading}
                    />
                    <StatusCounter
                      label="Con error"
                      code="Failed"
                      value={failed}
                      accent="text-danger"
                      dotClassName="bg-danger"
                      isLoading={isLoading}
                    />
                  </div>
                </>
              );
            })()}

            {!isLoading && snapshot && snapshot.documents.total === 0 && (
              <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border-strong bg-cloud p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                <div className="flex items-start gap-2.5 text-xs text-ink-secondary">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-navy">
                    <FileText className="h-4 w-4" />
                  </div>
                  <p className="leading-relaxed">
                    Todavía no hay documentos incorporados en{' '}
                    <strong className="font-semibold text-navy">{activeOrganization?.name}</strong>.
                    Sube PDF, DOCX, TXT o MD para activar el buscador y UBIKA Assistant.
                  </p>
                </div>
                <Link
                  to="/memory"
                  className="inline-flex h-10 w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-navy px-3.5 text-xs font-medium text-cloud transition-colors hover:bg-navy-soft sm:h-8 sm:w-auto sm:rounded-lg"
                >
                  Incorporar documento
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Fuentes de Conocimiento</CardTitle>
            <CardDescription>Fuentes activas y catálogo registrado de tu organización.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoading ? (
              <div className="space-y-2">
                <div className="h-10 animate-pulse rounded-lg bg-surface-subtle" />
                <div className="h-10 animate-pulse rounded-lg bg-surface-subtle" />
              </div>
            ) : (
              <>
                {snapshot?.sources.map((source) => {
                  const meta = SOURCE_STATUS_META[source.status];
                  return (
                    <div
                      key={source.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-cloud px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-navy">{source.name}</p>
                        <p className="font-mono text-[10px] text-ink-muted">
                          {source.sourceType}
                          {source.lastSyncedAt
                            ? ` · sync ${formatRelativeTime(source.lastSyncedAt)}`
                            : ''}
                        </p>
                      </div>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </div>
                  );
                })}

                {env.myceliumProxyConfigured && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface px-3 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <Layers className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-navy">
                          Grafo de conocimiento conectado
                        </p>
                      </div>
                    </div>
                    <Badge variant="verified">Activo</Badge>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Operational Lists: Recent Queries, Active Projects, Recent Decisions */}
      <section className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-navy" />
              <CardTitle>Consultas recientes</CardTitle>
            </div>
            <Link to="/assistant" className="text-xs font-medium text-electric-dark hover:underline">
              Abrir
            </Link>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <ListSkeleton />
            ) : snapshot && snapshot.recentConversations.length > 0 ? (
              <ul className="divide-y divide-border-subtle">
                {snapshot.recentConversations.map((conv) => (
                  <li key={conv.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-navy">{conv.title}</p>
                      <p className="text-[11px] text-ink-muted">
                        {formatRelativeTime(conv.updatedAt)}
                      </p>
                    </div>
                    {conv.isDemo && <Badge variant="demo">Demo</Badge>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-4 text-xs leading-relaxed text-ink-secondary">
                Aún no se han registrado conversaciones en UBIKA Assistant para esta organización.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-navy" />
              <CardTitle>Proyectos activos</CardTitle>
            </div>
            <Link to="/projects" className="text-xs font-medium text-electric-dark hover:underline">
              Ver todos
            </Link>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <ListSkeleton />
            ) : snapshot && snapshot.activeProjects.length > 0 ? (
              <ul className="divide-y divide-border-subtle">
                {snapshot.activeProjects.map((project) => {
                  const meta = PROJECT_STATUS_META[project.status];
                  return (
                    <li key={project.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-navy">
                          {project.code ? `[${project.code}] ` : ''}
                          {project.name}
                        </p>
                        <p className="text-[11px] text-ink-muted">
                          Meta: {formatShortDate(project.targetDate)}
                        </p>
                      </div>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="py-4 text-xs leading-relaxed text-ink-secondary">
                No hay proyectos activos registrados todavía.{' '}
                <Link to="/projects" className="font-semibold text-electric-dark hover:underline">
                  Crear primer proyecto →
                </Link>
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpenCheck className="h-4 w-4 text-navy" />
              <CardTitle>Decisiones registradas</CardTitle>
            </div>
            <Link to="/decisions" className="text-xs font-medium text-electric-dark hover:underline">
              Ver todas
            </Link>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <ListSkeleton />
            ) : snapshot && snapshot.recentDecisions.length > 0 ? (
              <ul className="divide-y divide-border-subtle">
                {snapshot.recentDecisions.map((decision) => {
                  const meta = DECISION_STATUS_META[decision.status];
                  return (
                    <li key={decision.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-navy">{decision.title}</p>
                        <p className="text-[11px] text-ink-muted">
                          {formatShortDate(decision.decisionDate)}
                        </p>
                      </div>
                      <Badge variant={meta.variant}>{meta.label}</Badge>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="py-4 text-xs leading-relaxed text-ink-secondary">
                Sin decisiones documentadas aún. Cada acuerdo registrado quedará trazado con fecha,
                responsable y respaldo documental.
              </p>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Real Activity Feed */}
      <Card>
        <CardHeader className="flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 shrink-0 text-navy" />
            <div>
              <CardTitle>Actividad reciente</CardTitle>
              <CardDescription>
                Bitácora real de eventos registrados en <code>activity_logs</code>.
              </CardDescription>
            </div>
          </div>
          {snapshot && (
            <span className="shrink-0 font-mono text-[11px] text-ink-muted">
              Actualizado {formatRelativeTime(snapshot.fetchedAt)}
            </span>
          )}
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <ListSkeleton />
          ) : snapshot && snapshot.recentActivity.length > 0 ? (
            <ul className="divide-y divide-border-subtle">
              {snapshot.recentActivity.map((event) => (
                <li
                  key={event.id}
                  className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <p className="text-xs text-ink-secondary">
                    <span className="font-semibold text-navy">{event.actorName}</span>{' '}
                    {describeActivityAction(event.action, event.metadata)}
                  </p>
                  <span className="shrink-0 font-mono text-[11px] text-ink-muted">
                    {formatRelativeTime(event.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-xs text-ink-secondary">
              Todavía no existen eventos registrados para esta organización.
            </p>
          )}
        </CardContent>
      </Card>

      {canWrite && activeOrganization && user && (
        <MeetingCaptureDrawer
          open={isMeetingOpen}
          onClose={() => setIsMeetingOpen(false)}
          organizationId={activeOrganization.id}
          organizationName={activeOrganization.name}
          userId={user.id}
          onCompleted={(msg) => setActionSuccess(msg)}
        />
      )}
    </div>
  );
}

function MetricCard({
  icon,
  label,
  value,
  sublabel,
  isLoading,
  to,
  className = '',
}: {
  icon: React.ReactNode;
  label: string;
  value?: number;
  sublabel: string;
  isLoading: boolean;
  to: string;
  className?: string;
}) {
  return (
    <Link
      to={to}
      className={`group rounded-xl border border-border-subtle bg-surface p-3.5 shadow-[var(--shadow-card)] transition-colors hover:border-border-strong sm:p-4 ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-ink-secondary">{label}</span>
        <span className="shrink-0 text-ink-muted transition-colors group-hover:text-navy">
          {icon}
        </span>
      </div>
      <div className="mt-2.5 sm:mt-3">
        {isLoading ? (
          <div className="h-7 w-12 animate-pulse rounded bg-surface-subtle" />
        ) : (
          <p className="font-mono text-2xl font-semibold tracking-tight text-navy">
            {value ?? 0}
          </p>
        )}
        <p className="mt-1 truncate text-[11px] text-ink-muted">{sublabel}</p>
      </div>
    </Link>
  );
}

function StatusCounter({
  label,
  code,
  value,
  accent,
  dotClassName,
  isLoading,
}: {
  label: string;
  code: string;
  value: number;
  accent: string;
  dotClassName: string;
  isLoading: boolean;
}) {
  return (
    <div className="flex flex-col justify-between rounded-xl border border-border-subtle bg-cloud p-3 transition-colors hover:border-border-strong">
      <div className="flex items-center justify-between gap-1.5">
        <span className="truncate text-xs font-medium text-ink-secondary">{label}</span>
        <span className={`h-2 w-2 shrink-0 rounded-full ${dotClassName}`} aria-hidden="true" />
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        {isLoading ? (
          <div className="h-7 w-9 animate-pulse rounded bg-surface-subtle" />
        ) : (
          <p className={`font-mono text-2xl font-semibold leading-none ${accent}`}>{value}</p>
        )}
        <span className="font-mono text-[10px] uppercase text-ink-muted">{code}</span>
      </div>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-2.5 py-2">
      <div className="h-8 animate-pulse rounded bg-surface-subtle" />
      <div className="h-8 animate-pulse rounded bg-surface-subtle" />
      <div className="h-8 animate-pulse rounded bg-surface-subtle" />
    </div>
  );
}
