import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Info,
  Network,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useOrganizationDecisions } from '@/features/decisions/hooks';
import { useOrganizationDocuments } from '@/features/memory/hooks';
import { useOrganizationProcesses } from '@/features/processes/hooks';
import { useOrganizationProjects } from '@/features/projects/hooks';
import { evaluateMemoryHealth } from '@/services/memory-intelligence.service';
import { cn } from '@/utils/cn';

interface MemoryAlertsBellProps {
  organizationId: string | undefined;
}

type AlertFilter = 'all' | 'critical' | 'other';

export function MemoryAlertsBell({ organizationId }: MemoryAlertsBellProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<AlertFilter>('all');

  const docsQuery = useOrganizationDocuments(organizationId);
  const projectsQuery = useOrganizationProjects(organizationId);
  const decisionsQuery = useOrganizationDecisions(organizationId);
  const processesQuery = useOrganizationProcesses(organizationId);

  const isLoading =
    docsQuery.isLoading ||
    projectsQuery.isLoading ||
    decisionsQuery.isLoading ||
    processesQuery.isLoading;

  const docsCount = (docsQuery.data ?? []).length;
  const projectsCount = (projectsQuery.data ?? []).length;
  const decisionsCount = (decisionsQuery.data ?? []).length;
  const processesCount = (processesQuery.data ?? []).length;

  const health = useMemo(
    () =>
      evaluateMemoryHealth({
        documents: docsQuery.data ?? [],
        projects: projectsQuery.data ?? [],
        decisions: decisionsQuery.data ?? [],
        processes: processesQuery.data ?? [],
      }),
    [docsQuery.data, projectsQuery.data, decisionsQuery.data, processesQuery.data],
  );

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  const findingsCount = health.findings.length;
  const criticalCount = health.findings.filter((f) => f.severity === 'critical').length;
  const otherCount = findingsCount - criticalCount;
  const hasCritical = criticalCount > 0;

  const visibleFindings = useMemo(() => {
    if (filter === 'critical') return health.findings.filter((f) => f.severity === 'critical');
    if (filter === 'other') return health.findings.filter((f) => f.severity !== 'critical');
    return health.findings;
  }, [filter, health.findings]);

  // SVG Ring math (r = 22 -> circumference ≈ 138.23)
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const ringOffset = circumference - (Math.max(0, Math.min(100, health.score)) / 100) * circumference;
  const ringColor =
    health.score >= 80 ? '#10B981' : health.score >= 55 ? '#F59E0B' : '#EF4444';

  const popoverModal = open ? (
    <div
      className="fixed inset-0 z-50 flex items-start justify-end px-2.5 pt-16 sm:px-6 sm:pt-[4.25rem]"
      role="dialog"
      aria-modal="true"
      aria-label="Alertas y Salud de Memoria"
    >
      {/* Subtle click-away backdrop */}
      <div
        className="fixed inset-0 bg-navy/35 backdrop-blur-[1.5px] sm:bg-navy/20 sm:backdrop-blur-none"
        onClick={() => setOpen(false)}
        aria-hidden="true"
      />

      {/* Sleek Floating Notification Popover Card */}
      <section className="relative z-10 flex max-h-[calc(100dvh-5.25rem)] w-full flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-[0_24px_60px_-12px_rgba(16,24,39,0.28)] sm:max-w-[430px]">
        {/* Top Bar */}
        <header className="flex shrink-0 items-center justify-between border-b border-border-subtle bg-surface px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-electric/10 text-electric">
              <Bell className="h-3.5 w-3.5" />
            </span>
            <div>
              <h2 className="font-sans text-sm font-bold leading-tight text-navy">
                Alertas y Salud de Memoria
              </h2>
              <p className="text-[11px] text-ink-muted">
                Monitoreo proactivo de riesgos y trazabilidad
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Cerrar centro de alertas"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-subtle hover:text-navy cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-3.5 overflow-y-auto overscroll-contain p-3.5 sm:p-4">
          {isLoading ? (
            <div className="space-y-3">
              <div className="h-24 animate-pulse rounded-xl bg-surface-subtle" />
              <div className="h-20 animate-pulse rounded-xl bg-surface-subtle" />
            </div>
          ) : health.totalEntities === 0 ? (
            <div className="rounded-xl border border-dashed border-border-subtle bg-cloud/70 px-4 py-7 text-center">
              <div className="mx-auto mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-electric/10 text-electric">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <p className="font-sans text-sm font-semibold text-navy">
                Sin alertas pendientes
              </p>
              <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-ink-secondary">
                Cuando incorpores documentos, decisiones o proyectos, este radar vigilará brechas y
                contradicciones automáticamente.
              </p>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  navigate('/memory');
                }}
                className="mt-3.5 inline-flex h-8 items-center gap-1.5 rounded-lg bg-navy px-3.5 text-xs font-semibold text-cloud transition-colors hover:bg-navy-soft cursor-pointer"
              >
                Ir a Memory
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <>
              {/* Executive Dark Navy Telemetry Card */}
              <div className="flex items-center gap-3.5 rounded-xl bg-navy p-3.5 text-cloud shadow-sm">
                <div className="relative flex h-14 w-14 shrink-0 items-center justify-center">
                  <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56">
                    <circle
                      cx="28"
                      cy="28"
                      r={radius}
                      fill="none"
                      stroke="rgba(255,255,255,0.12)"
                      strokeWidth="4.5"
                    />
                    <circle
                      cx="28"
                      cy="28"
                      r={radius}
                      fill="none"
                      stroke={ringColor}
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={ringOffset}
                    />
                  </svg>
                  <span className="absolute font-mono text-xs font-bold text-white">
                    {health.score}%
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">
                      {health.score >= 80
                        ? 'Memoria bien conectada'
                        : health.score >= 55
                          ? 'Atención operativa sugerida'
                          : 'Brechas críticas detectadas'}
                    </span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-200">
                      {health.connectedRatio}% enlazado
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-slate-300">
                    {docsCount} docs · {projectsCount} proy · {decisionsCount} dec ·{' '}
                    {processesCount} proc
                  </p>
                </div>
              </div>

              {/* Filter Pills when findings exist */}
              {findingsCount > 0 && (
                <div className="flex items-center gap-1 rounded-xl border border-border-subtle bg-cloud p-1">
                  {(
                    [
                      { id: 'all', label: `Todas (${findingsCount})` },
                      { id: 'critical', label: `Alta prioridad (${criticalCount})` },
                      { id: 'other', label: `Avisos (${otherCount})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setFilter(tab.id)}
                      className={cn(
                        'flex-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer',
                        filter === tab.id
                          ? 'bg-surface text-navy shadow-xs'
                          : 'text-ink-muted hover:text-navy',
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}

              {/* Findings Feed */}
              {findingsCount === 0 ? (
                <div className="flex items-start gap-3 rounded-xl border border-mint/30 bg-mint/5 p-3.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mint-dark" />
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-navy">
                      Cero brechas críticas activas
                    </p>
                    <p className="text-[11px] leading-relaxed text-ink-secondary">
                      Tus proyectos activos y procesos clave mantienen trazabilidad documental al
                      día.
                    </p>
                  </div>
                </div>
              ) : visibleFindings.length === 0 ? (
                <p className="py-5 text-center text-xs text-ink-muted">
                  No hay alertas en esta categoría.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {visibleFindings.map((finding) => {
                    const isCrit = finding.severity === 'critical';
                    return (
                      <article
                        key={finding.id}
                        className={cn(
                          'rounded-xl border border-border-subtle bg-cloud/60 p-3 transition-colors hover:bg-cloud',
                          isCrit
                            ? 'border-l-4 border-l-amber-500'
                            : 'border-l-4 border-l-electric',
                        )}
                      >
                        <div className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg',
                              isCrit
                                ? 'bg-amber-500/15 text-amber-600'
                                : 'bg-electric/12 text-electric',
                            )}
                          >
                            {isCrit ? (
                              <AlertTriangle className="h-3.5 w-3.5" />
                            ) : (
                              <Info className="h-3.5 w-3.5" />
                            )}
                          </span>

                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="text-xs font-bold leading-snug text-navy">
                              {finding.title}
                            </p>
                            <p className="text-[11px] leading-relaxed text-ink-secondary">
                              {finding.description}
                            </p>

                            <div className="flex items-center justify-between gap-2 pt-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpen(false);
                                  navigate(finding.modulePath);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-secondary transition-colors hover:text-navy cursor-pointer"
                              >
                                Abrir módulo
                                <ArrowUpRight className="h-3 w-3" />
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setOpen(false);
                                  navigate(
                                    `/assistant?prompt=${encodeURIComponent(finding.copilotPrompt)}`,
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded-lg bg-navy px-2.5 py-1 text-[11px] font-semibold text-cloud transition-colors hover:bg-navy-soft cursor-pointer"
                              >
                                <Sparkles className="h-3 w-3 text-mint" />
                                Resolver con IA
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>

        {/* Clean Balanced Footer */}
        {health.totalEntities > 0 && (
          <footer className="grid shrink-0 grid-cols-2 gap-2 border-t border-border-subtle bg-cloud/90 px-3.5 py-2.5 sm:px-4">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate('/memory?tab=graph');
              }}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-border-subtle bg-surface px-3 text-xs font-semibold text-navy transition-colors hover:border-electric hover:bg-cloud cursor-pointer"
            >
              <Network className="h-3.5 w-3.5 text-electric" />
              Grafo vivo
            </button>

            <button
              type="button"
              onClick={() => {
                setOpen(false);
                const prompt =
                  'Realiza una auditoría ejecutiva de brechas de memoria, proyectos en riesgo y posibles contradicciones entre decisiones y procesos actuales, y propón acciones concretas.';
                navigate(`/assistant?prompt=${encodeURIComponent(prompt)}`);
              }}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-electric px-3 text-xs font-semibold text-white transition-colors hover:bg-electric-dark cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Auditar todo
            </button>
          </footer>
        )}
      </section>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          findingsCount > 0
            ? `Alertas de memoria empresarial (${findingsCount} pendientes)`
            : 'Salud y alertas de memoria empresarial'
        }
        title="Alertas proactivas y salud de memoria"
        className={cn(
          'relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors sm:rounded-lg cursor-pointer',
          open
            ? 'border-electric bg-electric/10 text-electric'
            : 'border-border-subtle bg-cloud text-ink-secondary hover:border-electric hover:text-navy',
        )}
      >
        <Bell className="h-4 w-4" />

        {!isLoading && findingsCount > 0 && (
          <span
            className={cn(
              'absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold text-white shadow-sm ring-2 ring-surface',
              hasCritical ? 'bg-amber-500' : 'bg-electric',
            )}
          >
            {findingsCount > 9 ? '9+' : findingsCount}
          </span>
        )}

        {!isLoading && findingsCount === 0 && health.totalEntities > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-mint ring-2 ring-surface"
          />
        )}
      </button>

      {popoverModal &&
        (typeof document !== 'undefined'
          ? createPortal(popoverModal, document.body)
          : popoverModal)}
    </>
  );
}
