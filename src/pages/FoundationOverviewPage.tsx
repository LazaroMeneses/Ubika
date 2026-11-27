import { ArrowRight, CheckCircle2, Clock3, Database, Layers, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { WORKSPACE_MODULES } from '@/features/manifest';
import { useEnvironmentStatus } from '@/hooks/useEnvironmentStatus';
import { SERVICE_REGISTRY } from '@/services/registry';

interface StageItem {
  stage: number;
  title: string;
  status: 'done' | 'current' | 'pending';
}

const MVP_STAGES: readonly StageItem[] = [
  { stage: 1, title: 'Inspección del entorno y auditoría de Mycelium', status: 'done' },
  { stage: 2, title: 'Arquitectura, modelo de datos y plan técnico', status: 'done' },
  { stage: 3, title: 'Base React + TypeScript + Vite + Tailwind + sistema visual', status: 'done' },
  { stage: 4, title: 'Supabase: migraciones SQL, pgvector, RLS y Storage', status: 'done' },
  { stage: 5, title: 'Autenticación, onboarding y organizaciones', status: 'pending' },
  { stage: 6, title: 'Dashboard con métricas reales y Settings RBAC', status: 'pending' },
  { stage: 7, title: 'Memory & Documents: carga, procesamiento y trazabilidad', status: 'pending' },
  { stage: 8, title: 'UBIKA Assistant + adaptador Mycelium + Modo Demo', status: 'pending' },
  { stage: 9, title: 'Projects, Decisions y Processes', status: 'pending' },
  { stage: 10, title: 'Capacitor Android y APK de prueba', status: 'pending' },
];

export function FoundationOverviewPage() {
  const env = useEnvironmentStatus();

  return (
    <div className="space-y-8">
      {/* Editorial Header */}
      <section className="flex flex-col gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="verified">Base MVP 0.1 operativa</Badge>
            <Badge variant="neutral">Sin datos simulados ocultos</Badge>
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-navy sm:text-3xl">
            Tu empresa tiene memoria.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
            Base arquitectónica y esquema Supabase de <strong className="font-semibold text-navy">UBIKA</strong>{' '}
            listos en Etapa 4. Los indicadores del Dashboard empresarial se conectarán a datos
            reales a partir de las Etapas 5–6; mientras tanto, esta vista expone el estado
            verificable del entorno y los contratos de módulos.
          </p>
        </div>
      </section>

      {/* Honest Environment Readiness Cards */}
      <section aria-label="Estado real de integraciones" className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="space-y-3 pt-5">
            <div className="flex items-center justify-between">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-subtle text-navy">
                <Database className="h-4 w-4" />
              </div>
              <Badge variant={env.supabaseConfigured ? 'verified' : 'warning'}>
                {env.supabaseConfigured ? 'Configurado' : 'Pendiente (Etapa 4)'}
              </Badge>
            </div>
            <div>
              <h2 className="font-sans text-sm font-semibold text-navy">Supabase Platform</h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                {env.supabaseConfigured
                  ? 'Credenciales públicas detectadas en entorno. Listo para aplicar migraciones SQL y políticas RLS.'
                  : 'Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local para habilitar Auth, PostgreSQL y Storage.'}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3 pt-5">
            <div className="flex items-center justify-between">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-subtle text-navy">
                <Layers className="h-4 w-4" />
              </div>
              <Badge variant={env.myceliumProxyConfigured ? 'verified' : 'neutral'}>
                {env.myceliumProxyConfigured ? 'Proxy configurado' : 'Integración pendiente'}
              </Badge>
            </div>
            <div>
              <h2 className="font-sans text-sm font-semibold text-navy">
                Mycelium Graph API (solo lectura)
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Contrato verificado sobre <code className="text-[11px]">services/memory-api</code>.
                Sin endpoints inventados; requiere proxy servidor (Edge Function) para proteger{' '}
                <code className="text-[11px]">MEMORY_API_TOKEN</code>.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-3 pt-5">
            <div className="flex items-center justify-between">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-surface-subtle text-navy">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <Badge variant="verified">Arquitectura lista</Badge>
            </div>
            <div>
              <h2 className="font-sans text-sm font-semibold text-navy">
                Aislamiento Multi-Tenant y Capacitor
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Estructura modular por dominio, áreas seguras móviles activas y capa de servicios
                desacoplada lista para RLS y Android en base única.
              </p>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Modules & Roadmap Grid */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Módulos del Workspace</CardTitle>
            <CardDescription>
              Cada ruta cuenta con su frontera de módulo definida y planificada por etapa.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y divide-border-subtle p-0">
            {WORKSPACE_MODULES.filter((m) => m.id !== 'dashboard').map((moduleItem) => {
              const Icon = moduleItem.icon;
              return (
                <Link
                  key={moduleItem.id}
                  to={moduleItem.path}
                  className="group flex items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-cloud"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface text-navy">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-navy">{moduleItem.label}</span>
                        <span className="font-mono text-[11px] text-ink-muted">
                          Etapa {moduleItem.targetStage}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-1 text-xs text-ink-secondary">
                        {moduleItem.summary}
                      </p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-neutral-gray transition-transform group-hover:translate-x-0.5 group-hover:text-navy" />
                </Link>
              );
            })}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Progreso por Etapas</CardTitle>
            <CardDescription>
              Servicios de dominio registrados: {SERVICE_REGISTRY.length} (desacoplados de UI).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {MVP_STAGES.map((item) => (
              <div key={item.stage} className="flex items-start gap-2.5 text-xs">
                {item.status === 'done' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-mint-dark" />
                ) : (
                  <Clock3 className="mt-0.5 h-4 w-4 shrink-0 text-neutral-gray" />
                )}
                <div className="min-w-0 flex-1">
                  <span className="font-mono text-[11px] text-ink-muted">E{item.stage}</span>{' '}
                  <span
                    className={
                      item.status === 'done' ? 'font-medium text-navy' : 'text-ink-secondary'
                    }
                  >
                    {item.title}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
