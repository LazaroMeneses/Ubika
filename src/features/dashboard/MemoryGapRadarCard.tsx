import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Network,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useOrganizationDecisions } from '@/features/decisions/hooks';
import { useOrganizationDocuments } from '@/features/memory/hooks';
import { useOrganizationProcesses } from '@/features/processes/hooks';
import { useOrganizationProjects } from '@/features/projects/hooks';
import { evaluateMemoryHealth } from '@/services/memory-intelligence.service';
import { cn } from '@/utils/cn';

interface MemoryGapRadarCardProps {
  organizationId: string | undefined;
  canWrite: boolean;
  onSeedEnterpriseCase?: () => void;
  isSeeding?: boolean;
  seedStepLabel?: string | null;
  onOpenMeetingCapture?: () => void;
}

export function MemoryGapRadarCard({
  organizationId,
  canWrite,
  onSeedEnterpriseCase,
  isSeeding = false,
  seedStepLabel,
  onOpenMeetingCapture,
}: MemoryGapRadarCardProps) {
  const navigate = useNavigate();

  const docsQuery = useOrganizationDocuments(organizationId);
  const projectsQuery = useOrganizationProjects(organizationId);
  const decisionsQuery = useOrganizationDecisions(organizationId);
  const processesQuery = useOrganizationProcesses(organizationId);

  const isLoading =
    docsQuery.isLoading ||
    projectsQuery.isLoading ||
    decisionsQuery.isLoading ||
    processesQuery.isLoading;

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

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-6">
          <div className="h-24 animate-pulse rounded-xl bg-surface-subtle" />
        </CardContent>
      </Card>
    );
  }

  // Empty Workspace Accelerator (Zero Cold-Start Friction for Live Demos & Judges)
  if (health.totalEntities === 0) {
    return (
      <Card className="border-electric/30 bg-gradient-to-br from-surface via-surface to-electric/5">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="info">Inicio rápido inteligente</Badge>
              <Badge variant="neutral">0 registros actuales</Badge>
            </div>
            <h2 className="font-sans text-base font-bold text-navy sm:text-lg">
              Activa tu memoria empresarial en segundos
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-ink-secondary sm:text-sm">
              Puedes capturar tu primera reunión con voz/IA o poblar un caso corporativo realista
              completo (documentos indexados con vectores, proyectos, decisiones y procesos
              interconectados) en un solo clic.
            </p>
            {isSeeding && seedStepLabel && (
              <p className="font-mono text-xs font-medium text-electric-dark">{seedStepLabel}</p>
            )}
          </div>

          {canWrite && (
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
              {onOpenMeetingCapture && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isSeeding}
                  onClick={onOpenMeetingCapture}
                >
                  Capturar reunión / voz
                </Button>
              )}
              {onSeedEnterpriseCase && (
                <Button size="sm" onClick={onSeedEnterpriseCase} isLoading={isSeeding}>
                  <Sparkles className="h-4 w-4" />
                  Cargar caso empresarial (1 clic)
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  const scoreVariant =
    health.score >= 80 ? 'verified' : health.score >= 55 ? 'warning' : 'danger';

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-border-subtle bg-cloud/50 pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={scoreVariant}>
                Índice de trazabilidad: {health.score}/100
              </Badge>
              <Badge variant="neutral" className="font-mono">
                {health.connectedRatio}% nodos conectados
              </Badge>
            </div>
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-electric" />
              Radar Proactivo de Brechas y Riesgos de Memoria
            </CardTitle>
            <CardDescription>
              Auditoría automática en vivo sobre proyectos en riesgo, decisiones obsoletas y
              procesos sin respaldo documental.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/memory?tab=graph"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border-subtle bg-surface px-3 text-xs font-medium text-navy transition-colors hover:border-electric hover:bg-cloud"
            >
              <Network className="h-3.5 w-3.5 text-electric" />
              Ver Grafo vivo
            </Link>
            <Button
              size="sm"
              onClick={() => {
                const prompt =
                  'Realiza una auditoría ejecutiva de brechas de memoria, proyectos en riesgo y posibles contradicciones entre decisiones y procesos actuales, y propón acciones concretas.';
                navigate(`/assistant?prompt=${encodeURIComponent(prompt)}`);
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Auditar todo con IA
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5">
        {health.findings.length === 0 ? (
          <div className="flex items-center gap-3 rounded-xl border border-mint/30 bg-mint/5 p-3.5 text-xs text-navy">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-mint-dark" />
            <div>
              <p className="font-semibold">Trazabilidad operativa al día</p>
              <p className="text-ink-secondary">
                No se detectaron proyectos en riesgo sin evidencia ni decisiones obsoletas sobre
                iniciativas activas.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {health.findings.map((finding) => (
              <div
                key={finding.id}
                className={cn(
                  'flex flex-col justify-between gap-3 rounded-xl border p-3.5',
                  finding.severity === 'critical'
                    ? 'border-amber-500/40 bg-amber-500/[0.04]'
                    : 'border-border-subtle bg-cloud/60',
                )}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-navy">
                      <AlertTriangle
                        className={cn(
                          'h-3.5 w-3.5 shrink-0',
                          finding.severity === 'critical' ? 'text-amber-600' : 'text-electric',
                        )}
                      />
                      {finding.title}
                    </span>
                    <Badge variant={finding.severity === 'critical' ? 'warning' : 'info'}>
                      {finding.severity === 'critical' ? 'Prioridad alta' : 'Atención'}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-secondary">
                    {finding.description}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border-subtle/70 pt-2.5">
                  <Link
                    to={finding.modulePath}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary hover:text-navy"
                  >
                    Revisar registros
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/assistant?prompt=${encodeURIComponent(finding.copilotPrompt)}`)
                    }
                    className="inline-flex items-center gap-1 rounded-md bg-navy px-2.5 py-1 text-[11px] font-medium text-cloud transition-colors hover:bg-navy-soft cursor-pointer"
                  >
                    <Sparkles className="h-3 w-3" />
                    Resolver con Copiloto
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
