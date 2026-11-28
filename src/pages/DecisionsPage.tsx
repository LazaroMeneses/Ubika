import { useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  FolderKanban,
  GitCommitHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { DocumentLinkPicker, LinkedDocumentsBadges } from '@/components/ui/DocumentLinkPicker';
import { Input } from '@/components/ui/Input';
import { Select, type SelectOption } from '@/components/ui/Select';
import { useAuth } from '@/features/authentication/auth-context';
import {
  decisionFormSchema,
  useCreateDecisionMutation,
  useDeleteDecisionMutation,
  useOrganizationDecisions,
  useUpdateDecisionMutation,
} from '@/features/decisions';
import { useOrganizationDocuments } from '@/features/memory/hooks';
import { useOrganizationProjects } from '@/features/projects/hooks';
import { useOrganizationMembers } from '@/features/settings/hooks';
import type { DecisionDetailItem } from '@/services/decision.service';
import type { DecisionStatus } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import {
  canManageOrganization,
  canWriteWorkspaceContent,
  formatShortDate,
} from '@/utils/format';

const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: 'approved', label: 'Aprobada' },
  { value: 'proposed', label: 'Propuesta' },
  { value: 'superseded', label: 'Reemplazada' },
  { value: 'reverted', label: 'Revertida' },
];

const STATUS_META: Record<DecisionStatus, { label: string; variant: BadgeVariant }> = {
  approved: { label: 'Aprobada', variant: 'verified' },
  proposed: { label: 'Propuesta', variant: 'neutral' },
  superseded: { label: 'Reemplazada', variant: 'warning' },
  reverted: { label: 'Revertida', variant: 'danger' },
};

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function DecisionsPage() {
  const { user, activeOrganization, activeRole } = useAuth();
  const canWrite = canWriteWorkspaceContent(activeRole);
  const canDelete = canManageOrganization(activeRole);

  const decisionsQuery = useOrganizationDecisions(activeOrganization?.id);
  const projectsQuery = useOrganizationProjects(activeOrganization?.id);
  const membersQuery = useOrganizationMembers(activeOrganization?.id);
  const documentsQuery = useOrganizationDocuments(activeOrganization?.id);

  const createMutation = useCreateDecisionMutation();
  const updateMutation = useUpdateDecisionMutation();
  const deleteMutation = useDeleteDecisionMutation();

  const [searchTerm, setSearchTerm] = useState('');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [decisionDate, setDecisionDate] = useState(todayIsoDate());
  const [rationale, setRationale] = useState('');
  const [expectedOutcome, setExpectedOutcome] = useState('');
  const [projectId, setProjectId] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [status, setStatus] = useState<DecisionStatus>('approved');
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; message: string } | null>(
    null,
  );

  const decisions = useMemo(() => decisionsQuery.data ?? [], [decisionsQuery.data]);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const documents = useMemo(() => documentsQuery.data ?? [], [documentsQuery.data]);

  const projectOptions: SelectOption[] = useMemo(
    () => [
      { value: '', label: 'Sin proyecto específico (decisión general)' },
      ...projects.map((p) => ({ value: p.id, label: p.code ? `[${p.code}] ${p.name}` : p.name })),
    ],
    [projects],
  );

  const ownerOptions: SelectOption[] = useMemo(
    () => [
      { value: '', label: 'Sin responsable asignado' },
      ...members.map((m) => ({ value: m.userId, label: `${m.fullName} (${m.email})` })),
    ],
    [members],
  );

  const filteredDecisions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return decisions.filter((d) => {
      if (projectFilter !== 'all' && (d.projectId ?? '') !== projectFilter) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.rationale.toLowerCase().includes(q) ||
        (d.projectName ?? '').toLowerCase().includes(q)
      );
    });
  }, [decisions, projectFilter, searchTerm]);

  function openCreateForm() {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setDecisionDate(todayIsoDate());
    setRationale('');
    setExpectedOutcome('');
    setProjectId('');
    setOwnerId(user?.id ?? '');
    setStatus('approved');
    setDocumentIds([]);
    setFormError(null);
    setIsFormOpen(true);
  }

  function openEditForm(decision: DecisionDetailItem) {
    setEditingId(decision.id);
    setTitle(decision.title);
    setDescription(decision.description);
    setDecisionDate(decision.decisionDate);
    setRationale(decision.rationale);
    setExpectedOutcome(decision.expectedOutcome ?? '');
    setProjectId(decision.projectId ?? '');
    setOwnerId(decision.ownerId ?? '');
    setStatus(decision.status);
    setDocumentIds(decision.linkedDocuments.map((d) => d.id));
    setFormError(null);
    setIsFormOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !activeOrganization || !canWrite) return;
    setFormError(null);
    setBanner(null);

    const parsed = decisionFormSchema.safeParse({
      title,
      description,
      decisionDate,
      rationale,
      expectedOutcome,
      projectId,
      ownerId,
      status,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Verifica los datos de la decisión.');
      return;
    }

    const payload = {
      organizationId: activeOrganization.id,
      actorId: user.id,
      projectId: parsed.data.projectId,
      title: parsed.data.title,
      description: parsed.data.description,
      decisionDate: parsed.data.decisionDate,
      ownerId: parsed.data.ownerId,
      rationale: parsed.data.rationale,
      expectedOutcome: parsed.data.expectedOutcome ?? null,
      status: parsed.data.status,
      documentIds,
    };

    try {
      if (editingId) {
        await updateMutation.mutateAsync({ decisionId: editingId, input: payload });
        setBanner({ type: 'success', message: `Decisión "${payload.title}" actualizada.` });
      } else {
        await createMutation.mutateAsync(payload);
        setBanner({ type: 'success', message: `Decisión "${payload.title}" registrada.` });
      }
      setIsFormOpen(false);
    } catch (err) {
      setFormError(toAppError(err).message);
    }
  }

  async function handleDelete(decision: DecisionDetailItem) {
    if (!user || !activeOrganization || !canDelete) return;
    const confirmed = window.confirm(`¿Confirmas eliminar la decisión "${decision.title}"?`);
    if (!confirmed) return;

    setBanner(null);
    try {
      await deleteMutation.mutateAsync({
        organizationId: activeOrganization.id,
        decisionId: decision.id,
        title: decision.title,
        actorId: user.id,
      });
      setBanner({ type: 'success', message: `Decisión "${decision.title}" eliminada.` });
    } catch (err) {
      setBanner({ type: 'danger', message: toAppError(err).message });
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-3 border-b border-border-subtle pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="verified">Decisions</Badge>
            <Badge variant="neutral" className="font-mono">
              {decisions.length} acuerdos documentados
            </Badge>
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">
            Memoria de decisiones
          </h1>
          <p className="max-w-2xl text-sm text-ink-secondary">
            Conserva acuerdos internos con fecha, motivo, resultado esperado, responsable, proyecto
            y documentación de respaldo para evitar que el contexto se pierda tras las reuniones.
          </p>
        </div>

        {canWrite && (
          <Button size="sm" className="h-10 w-full sm:h-8 sm:w-auto" onClick={openCreateForm}>
            <Plus className="h-4 w-4" />
            Registrar decisión
          </Button>
        )}
      </header>

      {banner && <Alert variant={banner.type}>{banner.message}</Alert>}

      {!canWrite && (
        <Alert variant="info">
          Tu rol actual es <strong>Lector</strong>. Puedes consultar el historial de decisiones y
          sus respaldos documentales en modo de solo lectura.
        </Alert>
      )}

      {/* Create / Edit Form */}
      {isFormOpen && canWrite && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{editingId ? 'Editar decisión' : 'Registrar nueva decisión'}</CardTitle>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              aria-label="Cerrar formulario de decisión"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-subtle cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {formError && <Alert variant="danger">{formError}</Alert>}

              <Input
                label="Título de la decisión"
                name="decisionTitle"
                placeholder="Ej. Priorizar Fase 1 de memoria documental y RBAC antes de integraciones"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isSaving}
              />

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Input
                  label="Fecha"
                  name="decisionDate"
                  type="date"
                  value={decisionDate}
                  onChange={(e) => setDecisionDate(e.target.value)}
                  disabled={isSaving}
                />
                <Select
                  label="Estado"
                  name="decisionStatus"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as DecisionStatus)}
                  options={STATUS_OPTIONS}
                  disabled={isSaving}
                />
                <Select
                  label="Proyecto relacionado"
                  name="decisionProject"
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  options={projectOptions}
                  disabled={isSaving}
                />
                <Select
                  label="Responsable"
                  name="decisionOwner"
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  options={ownerOptions}
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="decisionDescription" className="block text-xs font-semibold text-navy">
                  Descripción del acuerdo
                </label>
                <textarea
                  id="decisionDescription"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="¿Qué se acordó concretamente?"
                  disabled={isSaving}
                  className="block w-full rounded-lg border border-border-subtle bg-surface p-3 text-sm text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="decisionRationale" className="block text-xs font-semibold text-navy">
                    Motivo de la decisión
                  </label>
                  <textarea
                    id="decisionRationale"
                    rows={3}
                    value={rationale}
                    onChange={(e) => setRationale(e.target.value)}
                    placeholder="¿Por qué se tomó esta decisión y qué alternativas se evaluaron?"
                    disabled={isSaving}
                    className="block w-full rounded-lg border border-border-subtle bg-surface p-3 text-xs text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="decisionOutcome" className="block text-xs font-semibold text-navy">
                    Resultado esperado (opcional)
                  </label>
                  <textarea
                    id="decisionOutcome"
                    rows={3}
                    value={expectedOutcome}
                    onChange={(e) => setExpectedOutcome(e.target.value)}
                    placeholder="¿Qué impacto operativo o métrica esperamos verificar?"
                    disabled={isSaving}
                    className="block w-full rounded-lg border border-border-subtle bg-surface p-3 text-xs text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20"
                  />
                </div>
              </div>

              <DocumentLinkPicker
                documents={documents}
                selectedIds={documentIds}
                onChange={setDocumentIds}
                disabled={isSaving}
              />

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-10 w-full sm:h-8 sm:w-auto"
                  onClick={() => setIsFormOpen(false)}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="h-10 w-full sm:h-8 sm:w-auto"
                  isLoading={isSaving}
                >
                  {editingId ? 'Guardar cambios' : 'Registrar decisión'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Search & Project Filter */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar decisiones por título, motivo o proyecto..."
            aria-label="Buscar decisiones"
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface pl-9 pr-3 text-sm text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20 sm:h-9 sm:rounded-lg sm:text-xs"
          />
        </div>

        <select
          aria-label="Filtrar decisiones por proyecto"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-xs text-navy focus:border-electric focus:outline-none sm:h-9 sm:w-auto sm:rounded-lg sm:px-2.5"
        >
          <option value="all">Todos los proyectos</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {decisionsQuery.error && (
        <Alert variant="danger">{toAppError(decisionsQuery.error).message}</Alert>
      )}

      {/* Decisions Timeline List */}
      {decisionsQuery.isLoading ? (
        <div className="space-y-3">
          <div className="h-36 animate-pulse rounded-xl bg-surface" />
          <div className="h-36 animate-pulse rounded-xl bg-surface" />
        </div>
      ) : filteredDecisions.length === 0 ? (
        <EmptyState
          icon={<GitCommitHorizontal className="h-5 w-5" />}
          title={
            decisions.length === 0
              ? 'Aún no hay decisiones documentadas'
              : 'Ninguna decisión coincide con tu búsqueda'
          }
          description="Registra acuerdos de reuniones clave con su fecha, motivo y responsable para recuperarlos al instante desde UBIKA Assistant."
          action={
            canWrite && decisions.length === 0 ? (
              <Button size="sm" onClick={openCreateForm}>
                <Plus className="h-4 w-4" />
                Documentar primera decisión
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredDecisions.map((dec) => {
            const statusMeta = STATUS_META[dec.status];
            return (
              <Card key={dec.id}>
                <CardContent className="space-y-4 pt-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-muted">
                          <Calendar className="h-3 w-3" />
                          {formatShortDate(dec.decisionDate)}
                        </span>
                        {dec.projectName && (
                          <Badge variant="info">
                            <FolderKanban className="h-3 w-3" />
                            {dec.projectName}
                          </Badge>
                        )}
                      </div>
                      <h2 className="font-sans text-base font-bold text-navy">{dec.title}</h2>
                    </div>

                    {canWrite && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Editar decisión ${dec.title}`}
                          onClick={() => openEditForm(dec)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Eliminar decisión ${dec.title}`}
                            onClick={() => void handleDelete(dec)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-danger" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="text-xs leading-relaxed text-navy">{dec.description}</p>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-border-subtle bg-cloud p-3">
                      <p className="font-mono text-[10px] font-semibold uppercase text-ink-muted">
                        Motivo de la decisión
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                        {dec.rationale}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border-subtle bg-cloud p-3">
                      <p className="font-mono text-[10px] font-semibold uppercase text-ink-muted">
                        Resultado esperado
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                        {dec.expectedOutcome || 'No especificado.'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      <User className="h-3.5 w-3.5" />
                      Responsable: <strong className="text-navy">{dec.ownerName ?? 'Sin asignar'}</strong>
                    </span>
                    {dec.linkedDocuments.length > 0 && (
                      <LinkedDocumentsBadges documents={dec.linkedDocuments} />
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
