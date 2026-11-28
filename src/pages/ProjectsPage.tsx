import { useMemo, useState, type FormEvent } from 'react';
import {
  Calendar,
  FolderKanban,
  GitCommitHorizontal,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/feedback/EmptyState';
import { Alert } from '@/components/ui/Alert';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { DocumentLinkPicker, LinkedDocumentsBadges } from '@/components/ui/DocumentLinkPicker';
import { Input } from '@/components/ui/Input';
import { Select, type SelectOption } from '@/components/ui/Select';
import { useAuth } from '@/features/authentication/auth-context';
import { useOrganizationDocuments } from '@/features/memory/hooks';
import {
  parseMultilineItems,
  projectFormSchema,
  useCreateProjectMutation,
  useDeleteProjectMutation,
  useOrganizationProjects,
  useUpdateProjectMutation,
} from '@/features/projects';
import { useOrganizationMembers } from '@/features/settings/hooks';
import type { ProjectDetailItem, ProjectPriority } from '@/services/project.service';
import type { ProjectStatus } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import {
  canManageOrganization,
  canWriteWorkspaceContent,
  formatShortDate,
} from '@/utils/format';

const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: 'planning', label: 'Planificación' },
  { value: 'active', label: 'Activo' },
  { value: 'at_risk', label: 'En riesgo' },
  { value: 'on_hold', label: 'En pausa' },
  { value: 'completed', label: 'Completado' },
  { value: 'archived', label: 'Archivado' },
];

const PRIORITY_OPTIONS: readonly SelectOption[] = [
  { value: 'low', label: 'Baja' },
  { value: 'medium', label: 'Media' },
  { value: 'high', label: 'Alta' },
  { value: 'critical', label: 'Crítica' },
];

const STATUS_META: Record<ProjectStatus, { label: string; variant: BadgeVariant }> = {
  planning: { label: 'Planificación', variant: 'neutral' },
  active: { label: 'Activo', variant: 'verified' },
  at_risk: { label: 'En riesgo', variant: 'warning' },
  on_hold: { label: 'En pausa', variant: 'neutral' },
  completed: { label: 'Completado', variant: 'info' },
  archived: { label: 'Archivado', variant: 'neutral' },
};

const PRIORITY_LABELS: Record<ProjectPriority, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
  critical: 'Crítica',
};

export function ProjectsPage() {
  const { user, activeOrganization, activeRole } = useAuth();
  const canWrite = canWriteWorkspaceContent(activeRole);
  const canDelete = canManageOrganization(activeRole);

  const projectsQuery = useOrganizationProjects(activeOrganization?.id);
  const membersQuery = useOrganizationMembers(activeOrganization?.id);
  const documentsQuery = useOrganizationDocuments(activeOrganization?.id);

  const createMutation = useCreateProjectMutation();
  const updateMutation = useUpdateProjectMutation();
  const deleteMutation = useDeleteProjectMutation();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [priority, setPriority] = useState<ProjectPriority>('medium');
  const [ownerId, setOwnerId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [pendingItemsText, setPendingItemsText] = useState('');
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; message: string } | null>(
    null,
  );

  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const documents = useMemo(() => documentsQuery.data ?? [], [documentsQuery.data]);

  const ownerOptions: SelectOption[] = useMemo(
    () => [
      { value: '', label: 'Sin responsable asignado' },
      ...members.map((m) => ({ value: m.userId, label: `${m.fullName} (${m.email})` })),
    ],
    [members],
  );

  const filteredProjects = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.code ?? '').toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        (p.ownerName ?? '').toLowerCase().includes(q)
      );
    });
  }, [projects, searchTerm, statusFilter]);

  function openCreateForm() {
    setEditingId(null);
    setName('');
    setCode('');
    setDescription('');
    setStatus('active');
    setPriority('medium');
    setOwnerId(user?.id ?? '');
    setStartDate('');
    setTargetDate('');
    setPendingItemsText('');
    setDocumentIds([]);
    setFormError(null);
    setIsFormOpen(true);
  }

  function openEditForm(project: ProjectDetailItem) {
    setEditingId(project.id);
    setName(project.name);
    setCode(project.code ?? '');
    setDescription(project.description ?? '');
    setStatus(project.status);
    setPriority(project.priority);
    setOwnerId(project.ownerId ?? '');
    setStartDate(project.startDate ?? '');
    setTargetDate(project.targetDate ?? '');
    setPendingItemsText(project.pendingItems.join('\n'));
    setDocumentIds(project.linkedDocuments.map((d) => d.id));
    setFormError(null);
    setIsFormOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !activeOrganization || !canWrite) return;
    setFormError(null);
    setBanner(null);

    const parsed = projectFormSchema.safeParse({
      name,
      code,
      description,
      status,
      priority,
      ownerId,
      startDate,
      targetDate,
      pendingItemsText,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Verifica los datos del proyecto.');
      return;
    }

    const payload = {
      organizationId: activeOrganization.id,
      actorId: user.id,
      name: parsed.data.name,
      code: parsed.data.code,
      description: parsed.data.description ?? null,
      status: parsed.data.status,
      priority: parsed.data.priority,
      ownerId: parsed.data.ownerId,
      startDate: parsed.data.startDate,
      targetDate: parsed.data.targetDate,
      pendingItems: parseMultilineItems(parsed.data.pendingItemsText),
      documentIds,
    };

    try {
      if (editingId) {
        await updateMutation.mutateAsync({ projectId: editingId, input: payload });
        setBanner({ type: 'success', message: `Proyecto "${payload.name}" actualizado.` });
      } else {
        await createMutation.mutateAsync(payload);
        setBanner({ type: 'success', message: `Proyecto "${payload.name}" creado.` });
      }
      setIsFormOpen(false);
    } catch (err) {
      setFormError(toAppError(err).message);
    }
  }

  async function handleDelete(project: ProjectDetailItem) {
    if (!user || !activeOrganization || !canDelete) return;
    const confirmed = window.confirm(
      `¿Eliminar el proyecto "${project.name}"? Las decisiones vinculadas conservarán su registro pero quedarán sin proyecto asignado.`,
    );
    if (!confirmed) return;

    setBanner(null);
    try {
      await deleteMutation.mutateAsync({
        organizationId: activeOrganization.id,
        projectId: project.id,
        projectName: project.name,
        actorId: user.id,
      });
      setBanner({ type: 'success', message: `Proyecto "${project.name}" eliminado.` });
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
            <Badge variant="info">Projects</Badge>
            <Badge variant="neutral" className="font-mono">
              {projects.length} registrados
            </Badge>
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">
            Proyectos operativos
          </h1>
          <p className="max-w-2xl text-sm text-ink-secondary">
            Administra proyectos, responsables, pendientes y su respaldo en documentos y decisiones
            para alimentar los resúmenes operativos de UBIKA Assistant.
          </p>
        </div>

        {canWrite && (
          <Button size="sm" className="h-10 w-full sm:h-8 sm:w-auto" onClick={openCreateForm}>
            <Plus className="h-4 w-4" />
            Nuevo proyecto
          </Button>
        )}
      </header>

      {banner && <Alert variant={banner.type}>{banner.message}</Alert>}

      {!canWrite && (
        <Alert variant="info">
          Tu rol actual es <strong>Lector</strong>. Puedes consultar proyectos, pendientes y
          documentos asociados en modo de solo lectura.
        </Alert>
      )}

      {/* Create / Edit Form */}
      {isFormOpen && canWrite && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{editingId ? 'Editar proyecto' : 'Registrar nuevo proyecto'}</CardTitle>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              aria-label="Cerrar formulario de proyecto"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-subtle cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {formError && <Alert variant="danger">{formError}</Alert>}

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Input
                    label="Nombre del proyecto"
                    name="projectName"
                    placeholder="Ej. Estandarización de Compras Q4"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    disabled={isSaving}
                  />
                </div>
                <Input
                  label="Código (opcional)"
                  name="projectCode"
                  placeholder="PRJ-001"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  disabled={isSaving}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <Select
                  label="Estado"
                  name="projectStatus"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  options={STATUS_OPTIONS}
                  disabled={isSaving}
                />
                <Select
                  label="Prioridad"
                  name="projectPriority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as ProjectPriority)}
                  options={PRIORITY_OPTIONS}
                  disabled={isSaving}
                />
                <Select
                  label="Responsable"
                  name="projectOwner"
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  options={ownerOptions}
                  disabled={isSaving}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Fecha de inicio (opcional)"
                  name="projectStartDate"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  disabled={isSaving}
                />
                <Input
                  label="Fecha objetivo (opcional)"
                  name="projectTargetDate"
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="projectDescription" className="block text-xs font-semibold text-navy">
                  Descripción y alcance
                </label>
                <textarea
                  id="projectDescription"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Objetivo principal, áreas involucradas y entregables clave..."
                  disabled={isSaving}
                  className="block w-full rounded-lg border border-border-subtle bg-surface p-3 text-sm text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="projectPendingItems" className="block text-xs font-semibold text-navy">
                  Pendientes operativos (uno por línea)
                </label>
                <textarea
                  id="projectPendingItems"
                  rows={3}
                  value={pendingItemsText}
                  onChange={(e) => setPendingItemsText(e.target.value)}
                  placeholder={
                    'Validar manual operativo con RRHH\nAprobar matriz de montos límite con Finanzas'
                  }
                  disabled={isSaving}
                  className="block w-full rounded-lg border border-border-subtle bg-surface p-3 text-xs text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20"
                />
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
                  {editingId ? 'Guardar cambios' : 'Crear proyecto'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Search & Status Filter */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nombre, código o responsable..."
            aria-label="Buscar proyectos"
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface pl-9 pr-3 text-sm text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20 sm:h-9 sm:rounded-lg sm:text-xs"
          />
        </div>
        <select
          aria-label="Filtrar proyectos por estado"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectStatus)}
          className="h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-xs text-navy focus:border-electric focus:outline-none sm:h-9 sm:w-auto sm:rounded-lg sm:px-2.5"
        >
          <option value="all">Todos los estados ({projects.length})</option>
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {projectsQuery.error && (
        <Alert variant="danger">{toAppError(projectsQuery.error).message}</Alert>
      )}

      {/* Projects List */}
      {projectsQuery.isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-44 animate-pulse rounded-xl bg-surface" />
          <div className="h-44 animate-pulse rounded-xl bg-surface" />
        </div>
      ) : filteredProjects.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-5 w-5" />}
          title={
            projects.length === 0
              ? 'Todavía no hay proyectos registrados'
              : 'Ningún proyecto coincide con los filtros'
          }
          description="Registra tus proyectos internos, sus responsables, pendientes y documentos asociados para dar visibilidad ejecutiva desde el Dashboard y UBIKA Assistant."
          action={
            canWrite && projects.length === 0 ? (
              <Button size="sm" onClick={openCreateForm}>
                <Plus className="h-4 w-4" />
                Crear primer proyecto
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filteredProjects.map((project) => {
            const statusMeta = STATUS_META[project.status];
            return (
              <Card key={project.id} className="flex flex-col justify-between">
                <CardContent className="space-y-4 pt-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {project.code && (
                          <span className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] font-semibold text-navy">
                            {project.code}
                          </span>
                        )}
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        <Badge variant="neutral">Prioridad: {PRIORITY_LABELS[project.priority]}</Badge>
                      </div>
                      <h2 className="font-sans text-base font-bold text-navy">{project.name}</h2>
                    </div>

                    {canWrite && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Editar proyecto ${project.name}`}
                          onClick={() => openEditForm(project)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Eliminar proyecto ${project.name}`}
                            onClick={() => void handleDelete(project)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-danger" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {project.description && (
                    <p className="text-xs leading-relaxed text-ink-secondary">
                      {project.description}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-4 text-[11px] text-ink-muted">
                    <span className="inline-flex items-center gap-1">
                      <User className="h-3.5 w-3.5" />
                      {project.ownerName ?? 'Sin responsable'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Calendar className="h-3.5 w-3.5" />
                      Meta: {formatShortDate(project.targetDate)}
                    </span>
                  </div>

                  {/* Pending items */}
                  {project.pendingItems.length > 0 && (
                    <div className="rounded-lg border border-border-subtle bg-cloud p-3">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-navy">
                        <ListChecks className="h-3.5 w-3.5 text-electric-dark" />
                        Pendientes ({project.pendingItems.length})
                      </p>
                      <ul className="mt-1.5 space-y-1 text-xs text-ink-secondary">
                        {project.pendingItems.map((item, idx) => (
                          <li key={idx}>• {item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Linked Decisions */}
                  {project.linkedDecisions.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-navy">
                        <GitCommitHorizontal className="h-3.5 w-3.5 text-mint-dark" />
                        Decisiones asociadas ({project.linkedDecisions.length})
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {project.linkedDecisions.map((dec) => (
                          <Link
                            key={dec.id}
                            to="/decisions"
                            className="inline-flex items-center gap-1 rounded-md border border-mint/25 bg-mint/5 px-2 py-0.5 text-[11px] font-medium text-navy hover:border-mint"
                          >
                            <span className="max-w-[200px] truncate">{dec.title}</span>
                            <span className="font-mono text-[10px] text-ink-muted">
                              {dec.decisionDate}
                            </span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Linked Documents */}
                  {project.linkedDocuments.length > 0 && (
                    <div className="space-y-1.5 border-t border-border-subtle pt-3">
                      <p className="text-[11px] font-semibold text-ink-muted">
                        Documentos vinculados
                      </p>
                      <LinkedDocumentsBadges documents={project.linkedDocuments} />
                    </div>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
