import { useState, type FormEvent } from 'react';
import { Database, Layers, Plus } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { SideDrawer } from '@/components/ui/SideDrawer';
import { useAuth } from '@/features/authentication/auth-context';
import { SOURCE_TYPE_LABELS, SOURCE_TYPE_OPTIONS } from '@/features/memory/constants';
import {
  useCreateConnectedSourceMutation,
  useMyceliumStatus,
} from '@/features/memory/hooks';
import { createConnectedSourceSchema } from '@/features/memory/schemas';
import type { ConnectedSourceItem } from '@/services/document.service';
import type { ConnectedSourceStatus, ConnectedSourceType } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import { canManageOrganization, formatRelativeTime, formatShortDate } from '@/utils/format';

const SOURCE_STATUS_META: Record<ConnectedSourceStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: 'Activa', variant: 'verified' },
  pending_setup: { label: 'Pendiente de conexión', variant: 'warning' },
  error: { label: 'Error', variant: 'danger' },
  disabled: { label: 'Desactivada', variant: 'neutral' },
};

interface ConnectedSourcesPanelProps {
  sources: ConnectedSourceItem[];
  isLoading: boolean;
}

export function ConnectedSourcesPanel({ sources, isLoading }: ConnectedSourcesPanelProps) {
  const { user, activeOrganization, activeRole } = useAuth();
  const canManage = canManageOrganization(activeRole);
  const myceliumQuery = useMyceliumStatus();
  const createSourceMutation = useCreateConnectedSourceMutation();

  const [isSourceDrawerOpen, setIsSourceDrawerOpen] = useState(false);
  const [name, setName] = useState('');
  const [sourceType, setSourceType] = useState<ConnectedSourceType>('google_drive');
  const [description, setDescription] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; message: string } | null>(
    null,
  );
  const [drawerError, setDrawerError] = useState<string | null>(null);

  async function handleCreateSource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !activeOrganization || !canManage) return;
    setDrawerError(null);
    setFeedback(null);

    const parsed = createConnectedSourceSchema.safeParse({ name, sourceType, description });
    if (!parsed.success) {
      setDrawerError(parsed.error.issues[0]?.message ?? 'Datos de fuente inválidos.');
      return;
    }

    try {
      const created = await createSourceMutation.mutateAsync({
        organizationId: activeOrganization.id,
        actorId: user.id,
        ...parsed.data,
      });
      setName('');
      setDescription('');
      setIsSourceDrawerOpen(false);
      setFeedback({
        type: 'success',
        message:
          created.status === 'active'
            ? `Fuente "${created.name}" registrada y activa.`
            : `Fuente "${created.name}" registrada en el catálogo con estado "Pendiente de conexión" hasta habilitar su conector.`,
      });
    } catch (err) {
      setDrawerError(toAppError(err).message);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && <Alert variant={feedback.type}>{feedback.message}</Alert>}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Registered Organization Sources */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-navy" />
                <CardTitle>Fuentes registradas en la organización</CardTitle>
              </div>
              {canManage && (
                <Button
                  size="sm"
                  className="h-9 sm:h-8"
                  onClick={() => {
                    setDrawerError(null);
                    setIsSourceDrawerOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nueva fuente
                </Button>
              )}
            </div>
            <CardDescription>
              Inventario real en <code>connected_sources</code> para clasificar el origen del
              conocimiento.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoading ? (
              <div className="space-y-2">
                <div className="h-14 animate-pulse rounded-lg bg-surface-subtle" />
                <div className="h-14 animate-pulse rounded-lg bg-surface-subtle" />
              </div>
            ) : sources.length === 0 ? (
              <p className="text-xs text-ink-secondary">
                No hay fuentes registradas en esta organización.
              </p>
            ) : (
              sources.map((src) => {
                const statusMeta = SOURCE_STATUS_META[src.status];
                const desc =
                  typeof src.configMetadata.description === 'string'
                    ? src.configMetadata.description
                    : null;
                return (
                  <div
                    key={src.id}
                    className="rounded-xl border border-border-subtle bg-cloud p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-navy">{src.name}</p>
                        <p className="mt-0.5 font-mono text-[10px] text-ink-muted">
                          {SOURCE_TYPE_LABELS[src.sourceType]} · Creada{' '}
                          {formatShortDate(src.createdAt)}
                          {src.lastSyncedAt
                            ? ` · Sync ${formatRelativeTime(src.lastSyncedAt)}`
                            : ''}
                        </p>
                      </div>
                      <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                    </div>
                    {desc && <p className="mt-2 text-xs text-ink-secondary">{desc}</p>}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Mycelium Graph Adapter Live Status */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-navy" />
              <CardTitle>Adaptador Mycelium Graph API</CardTitle>
            </div>
            <CardDescription>
              Estado verificado en vivo del adaptador de grafo (<code>services/memory-api</code>).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {myceliumQuery.isLoading ? (
              <div className="h-24 animate-pulse rounded-lg bg-surface-subtle" />
            ) : myceliumQuery.data ? (
              <div className="space-y-3 rounded-xl border border-border-subtle bg-cloud p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-navy">
                    {myceliumQuery.data.label}
                  </span>
                  <Badge
                    variant={
                      myceliumQuery.data.state === 'ready'
                        ? 'verified'
                        : myceliumQuery.data.state === 'pending_configuration'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {myceliumQuery.data.state === 'ready'
                      ? 'Conectado'
                      : myceliumQuery.data.state === 'pending_configuration'
                        ? 'Pendiente de proxy'
                        : 'No disponible'}
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  {myceliumQuery.data.summary}
                </p>
                <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                  <Badge variant="neutral">
                    Ingesta HTTP: {myceliumQuery.data.supportsIngestion ? 'Sí' : 'No (solo lectura)'}
                  </Badge>
                  <Badge variant="neutral">
                    Grafo: {myceliumQuery.data.supportsGraphTraversal ? 'Sí' : 'No'}
                  </Badge>
                </div>
              </div>
            ) : null}

            <Alert variant="info">
              La ingesta multi-tenant de documentos se ejecuta directamente en{' '}
              <strong>Supabase Storage + document_chunks</strong>. Mycelium se integra como
              enriquecedor de grafo de solo lectura mediante Edge Function proxy (Etapa 8).
            </Alert>
          </CardContent>
        </Card>
      </div>

      {/* Register New Source Drawer (Owner/Admin only) */}
      {canManage && (
        <SideDrawer
          open={isSourceDrawerOpen}
          onClose={() => setIsSourceDrawerOpen(false)}
          title="Registrar fuente en el catálogo"
          description="Documenta una fuente interna o externa para clasificar documentos. Las fuentes externas sin sincronización activa quedan marcadas como Pendiente de conexión."
          badge={<Badge variant="info">Catálogo de fuentes</Badge>}
          closeLabel="Cerrar panel de nueva fuente"
          footer={
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                variant="secondary"
                size="sm"
                className="h-10 w-full sm:h-9 sm:w-auto"
                onClick={() => setIsSourceDrawerOpen(false)}
                disabled={createSourceMutation.isPending}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                form="connected-source-drawer-form"
                size="sm"
                className="h-10 w-full sm:h-9 sm:w-auto"
                isLoading={createSourceMutation.isPending}
              >
                Guardar fuente
              </Button>
            </div>
          }
        >
          <form
            id="connected-source-drawer-form"
            onSubmit={handleCreateSource}
            className="space-y-4"
            noValidate
          >
            {drawerError && <Alert variant="danger">{drawerError}</Alert>}

            <Input
              label="Nombre de la fuente"
              name="sourceName"
              placeholder="Ej. Carpeta Manuales Operaciones"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={createSourceMutation.isPending}
            />
            <Select
              label="Tipo de fuente"
              name="sourceType"
              value={sourceType}
              onChange={(e) => setSourceType(e.target.value as ConnectedSourceType)}
              options={SOURCE_TYPE_OPTIONS}
              disabled={createSourceMutation.isPending}
            />
            <Input
              label="Descripción o alcance (opcional)"
              name="sourceDescription"
              placeholder="Ej. Documentación oficial de RRHH y procedimientos de incorporación."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={createSourceMutation.isPending}
            />
          </form>
        </SideDrawer>
      )}
    </div>
  );
}
