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
  RefreshCw,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useAuth } from '@/features/authentication/auth-context';
import { describeActivityAction, useDashboardSnapshot } from '@/features/dashboard';
import { useEnvironmentStatus } from '@/hooks/useEnvironmentStatus';
import type { ConnectedSourceStatus, DecisionStatus, ProjectStatus } from '@/types/domain';
import { ROLE_LABELS, formatRelativeTime, formatShortDate } from '@/utils/format';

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
  const { profile, activeOrganization, activeRole } = useAuth();
  const env = useEnvironmentStatus();
  const { data: snapshot, isLoading, isFetching, error, refetch } = useDashboardSnapshot(
    activeOrganization?.id,
  );

  const firstName = profile?.fullName?.trim().split(/\s+/)[0] || 'equipo';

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
          <Link
            to="/settings"
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-navy px-3 text-xs font-medium text-cloud transition-colors hover:bg-navy-soft sm:h-8"
          >
            Configurar equipo
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {error && (
        <Alert variant="danger" title="No fue posible cargar el resumen operativo">
          {error instanceof Error ? error.message : 'Error consultando indicadores en Supabase.'}
        </Alert>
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
        <Card className="lg:col-span-3">
          <CardHeader className="flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Estado de la Memoria Documental</CardTitle>
              <CardDescription>
                Distribución real de procesamiento e indexación en tu organización.
              </CardDescription>
            </div>
            <Link
              to="/memory"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-electric-dark hover:underline"
            >
              Ir a Memory
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatusCounter
                label="Indexed"
                value={snapshot?.documents.indexed ?? 0}
                accent="text-mint-dark"
                isLoading={isLoading}
              />
              <StatusCounter
                label="Processing"
                value={snapshot?.documents.processing ?? 0}
                accent="text-electric-dark"
                isLoading={isLoading}
              />
              <StatusCounter
                label="Uploaded"
                value={snapshot?.documents.uploaded ?? 0}
                accent="text-navy"
                isLoading={isLoading}
              />
              <StatusCounter
                label="Failed"
                value={snapshot?.documents.failed ?? 0}
                accent="text-danger"
                isLoading={isLoading}
              />
            </div>

            {!isLoading && snapshot && snapshot.documents.total === 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border-strong bg-cloud px-4 py-3 text-xs text-ink-secondary">
                <span>
                  Todavía no hay documentos incorporados en{' '}
                  <strong className="font-semibold text-navy">{activeOrganization?.name}</strong>.
                </span>
                <Link to="/memory" className="font-semibold text-electric-dark hover:underline">
                  Incorporar primer documento →
                </Link>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Fuentes de Conocimiento</CardTitle>
            <CardDescription>Fuentes registradas en Supabase + adaptador de grafo.</CardDescription>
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

                <div className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-surface px-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2">
                    <Layers className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-navy">
                        Mycelium Graph API (solo lectura)
                      </p>
                      <p className="font-mono text-[10px] text-ink-muted">
                        services/memory-api proxy
                      </p>
                    </div>
                  </div>
                  <Badge variant={env.myceliumProxyConfigured ? 'verified' : 'neutral'}>
                    {env.myceliumProxyConfigured ? 'Configurado' : 'Pendiente'}
                  </Badge>
                </div>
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
  value,
  accent,
  isLoading,
}: {
  label: string;
  value: number;
  accent: string;
  isLoading: boolean;
}) {
  return (
    <div className="rounded-lg border border-border-subtle bg-cloud p-3">
      <p className="font-mono text-[11px] uppercase text-ink-muted">{label}</p>
      {isLoading ? (
        <div className="mt-1.5 h-6 w-8 animate-pulse rounded bg-surface-subtle" />
      ) : (
        <p className={`mt-1 font-mono text-xl font-semibold ${accent}`}>{value}</p>
      )}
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
