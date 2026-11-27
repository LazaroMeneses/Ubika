import { ArrowLeft, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { getModuleById, type WorkspaceModuleSpec } from '@/features/manifest';

interface WorkspaceModulePageProps {
  moduleId: WorkspaceModuleSpec['id'];
}

export function WorkspaceModulePage({ moduleId }: WorkspaceModulePageProps) {
  const spec = getModuleById(moduleId);
  const Icon = spec.icon;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-border-subtle pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Badge variant="neutral">Módulo {spec.label}</Badge>
            <Badge variant="info">Planificado · Etapa {spec.targetStage}</Badge>
          </div>
          <h1 className="font-sans text-2xl font-bold text-navy">{spec.label}</h1>
          <p className="max-w-2xl text-sm text-ink-secondary">{spec.summary}</p>
        </div>

        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary hover:text-navy"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver al resumen
        </Link>
      </div>

      <EmptyState
        icon={<Icon className="h-5 w-5" />}
        title={`${spec.label} pendiente de conexión de datos reales`}
        description={`Este módulo se implementará completamente en la Etapa ${spec.targetStage} sobre el modelo multi-tenant con RLS en Supabase. No se muestran botones ni cifras simuladas hasta que exista lógica real respaldada por el backend.`}
        meta={
          <span className="font-mono text-xs text-ink-muted">
            src/features/{spec.id}/ · Etapa objetivo: {spec.targetStage}
          </span>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Entregables verificables del módulo</CardTitle>
          <CardDescription>
            Criterios que deben quedar probados antes de marcar este módulo como completado.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {spec.deliverables.map((deliverable) => (
            <div key={deliverable} className="flex items-start gap-2.5 text-sm text-ink-secondary">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-mint-dark" />
              <span>{deliverable}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
