import { useMemo, useState, type FormEvent } from 'react';
import {
  BookOpenCheck,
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
import { DOCUMENT_CATEGORIES } from '@/features/memory/constants';
import { useOrganizationDocuments } from '@/features/memory/hooks';
import {
  processFormSchema,
  useCreateProcessMutation,
  useDeleteProcessMutation,
  useOrganizationProcesses,
  useUpdateProcessMutation,
} from '@/features/processes';
import { parseMultilineItems } from '@/features/projects/schemas';
import { useOrganizationMembers } from '@/features/settings/hooks';
import type { ProcessDetailItem } from '@/services/process.service';
import type { ProcessStatus } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import {
  canManageOrganization,
  canWriteWorkspaceContent,
  formatShortDate,
} from '@/utils/format';

const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: 'active', label: 'Vigente' },
  { value: 'draft', label: 'Borrador' },
  { value: 'deprecated', label: 'Obsoleto' },
];

const STATUS_META: Record<ProcessStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: 'Vigente', variant: 'verified' },
  draft: { label: 'Borrador', variant: 'warning' },
  deprecated: { label: 'Obsoleto', variant: 'neutral' },
};

export function ProcessesPage() {
  const { user, activeOrganization, activeRole } = useAuth();
  const canWrite = canWriteWorkspaceContent(activeRole);
  const canDelete = canManageOrganization(activeRole);

  const processesQuery = useOrganizationProcesses(activeOrganization?.id);
  const membersQuery = useOrganizationMembers(activeOrganization?.id);
  const documentsQuery = useOrganizationDocuments(activeOrganization?.id);

  const createMutation = useCreateProcessMutation();
  const updateMutation = useUpdateProcessMutation();
  const deleteMutation = useDeleteProcessMutation();

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Operaciones');
  const [summary, setSummary] = useState('');
  const [stepsText, setStepsText] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [status, setStatus] = useState<ProcessStatus>('active');
  const [version, setVersion] = useState('1');
  const [documentIds, setDocumentIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'danger'; message: string } | null>(
    null,
  );

  const processes = useMemo(() => processesQuery.data ?? [], [processesQuery.data]);
  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const documents = useMemo(() => documentsQuery.data ?? [], [documentsQuery.data]);

  const ownerOptions: SelectOption[] = useMemo(
    () => [
      { value: '', label: 'Sin responsable asignado' },
      ...members.map((m) => ({ value: m.userId, label: `${m.fullName} (${m.email})` })),
    ],
    [members],
  );

  const filteredProcesses = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return processes.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.steps.some((step) => step.toLowerCase().includes(q))
      );
    });
  }, [categoryFilter, processes, searchTerm]);

  function openCreateForm() {
    setEditingId(null);
    setTitle('');
    setCategory('Operaciones');
    setSummary('');
    setStepsText('');
    setOwnerId(user?.id ?? '');
    setStatus('active');
    setVersion('1');
    setDocumentIds([]);
    setFormError(null);
    setIsFormOpen(true);
  }

  function openEditForm(proc: ProcessDetailItem) {
    setEditingId(proc.id);
    setTitle(proc.title);
    setCategory(proc.category);
    setSummary(proc.summary);
    setStepsText(proc.steps.join('\n'));
    setOwnerId(proc.ownerId ?? '');
    setStatus(proc.status);
    setVersion(String(proc.version));
    setDocumentIds(proc.linkedDocuments.map((d) => d.id));
    setFormError(null);
    setIsFormOpen(true);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !activeOrganization || !canWrite) return;
    setFormError(null);
    setBanner(null);

    const parsed = processFormSchema.safeParse({
      title,
      category,
      summary,
      stepsText,
      ownerId,
      status,
      version,
    });

    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Verifica los datos del procedimiento.');
      return;
    }

    const steps = parseMultilineItems(parsed.data.stepsText);
    if (steps.length === 0) {
      setFormError('Agrega al menos un paso concreto para el procedimiento.');
      return;
    }

    const payload = {
      organizationId: activeOrganization.id,
      actorId: user.id,
      title: parsed.data.title,
      category: parsed.data.category,
      summary: parsed.data.summary,
      steps,
      ownerId: parsed.data.ownerId,
      status: parsed.data.status,
      version: parsed.data.version,
      documentIds,
    };

    try {
      if (editingId) {
        await updateMutation.mutateAsync({ processId: editingId, input: payload });
        setBanner({ type: 'success', message: `Proceso "${payload.title}" actualizado.` });
      } else {
        await createMutation.mutateAsync(payload);
        setBanner({ type: 'success', message: `Proceso "${payload.title}" registrado.` });
      }
      setIsFormOpen(false);
    } catch (err) {
      setFormError(toAppError(err).message);
    }
  }

  async function handleDelete(proc: ProcessDetailItem) {
    if (!user || !activeOrganization || !canDelete) return;
    const confirmed = window.confirm(`¿Confirmas eliminar el procedimiento "${proc.title}"?`);
    if (!confirmed) return;

    setBanner(null);
    try {
      await deleteMutation.mutateAsync({
        organizationId: activeOrganization.id,
        processId: proc.id,
        title: proc.title,
        actorId: user.id,
      });
      setBanner({ type: 'success', message: `Proceso "${proc.title}" eliminado.` });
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
            <Badge variant="info">Processes</Badge>
            <Badge variant="neutral" className="font-mono">
              {processes.length} procedimientos
            </Badge>
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">
            Procesos y procedimientos internos
          </h1>
          <p className="max-w-2xl text-sm text-ink-secondary">
            Documenta procedimientos paso a paso, responsables, versiones y documentos oficiales
            para que cualquier integrante pueda consultarlos al instante.
          </p>
        </div>

        {canWrite && (
          <Button size="sm" className="h-10 w-full sm:h-8 sm:w-auto" onClick={openCreateForm}>
            <Plus className="h-4 w-4" />
            Nuevo proceso
          </Button>
        )}
      </header>

      {banner && <Alert variant={banner.type}>{banner.message}</Alert>}

      {!canWrite && (
        <Alert variant="info">
          Tu rol actual es <strong>Lector</strong>. Puedes consultar todos los procedimientos
          vigentes y sus documentos vinculados.
        </Alert>
      )}

      {/* Create / Edit Form */}
      {isFormOpen && canWrite && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{editingId ? 'Editar procedimiento' : 'Documentar nuevo proceso'}</CardTitle>
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              aria-label="Cerrar formulario de proceso"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-subtle cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {formError && <Alert variant="danger">{formError}</Alert>}

              <Input
                label="Nombre del proceso"
                name="processTitle"
                placeholder="Ej. Incorporación de un nuevo empleado"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                disabled={isSaving}
              />

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Select
                  label="Categoría"
                  name="processCategory"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  options={DOCUMENT_CATEGORIES}
                  disabled={isSaving}
                />
                <Select
                  label="Responsable"
                  name="processOwner"
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  options={ownerOptions}
                  disabled={isSaving}
                />
                <Select
                  label="Estado"
                  name="processStatus"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProcessStatus)}
                  options={STATUS_OPTIONS}
                  disabled={isSaving}
                />
                <Input
                  label="Versión"
                  name="processVersion"
                  type="number"
                  min={1}
                  max={999}
                  value={version}
                  onChange={(e) => setVersion(e.target.value)}
                  disabled={isSaving}
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="processSummary" className="block text-xs font-semibold text-navy">
                  Resumen ejecutivo
                </label>
                <textarea
                  id="processSummary"
                  rows={2}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Objetivo, alcance y cuándo debe ejecutarse este procedimiento..."
                  disabled={isSaving}
                  className="block w-full rounded-lg border border-border-subtle bg-surface p-3 text-sm text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="processSteps" className="block text-xs font-semibold text-navy">
                  Pasos del procedimiento (uno por línea)
                </label>
                <textarea
                  id="processSteps"
                  rows={4}
                  value={stepsText}
                  onChange={(e) => setStepsText(e.target.value)}
                  placeholder={
                    'Solicitar correo y accesos a TI 48 horas antes del ingreso\nEntregar laptop y políticas firmadas en Día 1\nAsignar mentor y objetivos de 30 días en Semana 1'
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
                  {editingId ? 'Guardar cambios' : 'Publicar proceso'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Search & Category Filter */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar procesos por título, categoría o paso..."
            aria-label="Buscar procesos"
            className="h-10 w-full rounded-xl border border-border-subtle bg-surface pl-9 pr-3 text-sm text-navy placeholder:text-neutral-gray focus:border-electric focus:outline-none focus:ring-2 focus:ring-electric/20 sm:h-9 sm:rounded-lg sm:text-xs"
          />
        </div>

        <select
          aria-label="Filtrar procesos por categoría"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-10 w-full rounded-xl border border-border-subtle bg-surface px-3 text-xs text-navy focus:border-electric focus:outline-none sm:h-9 sm:w-auto sm:rounded-lg sm:px-2.5"
        >
          <option value="all">Todas las categorías</option>
          {DOCUMENT_CATEGORIES.map((cat) => (
            <option key={cat.value} value={cat.value}>
              {cat.value}
            </option>
          ))}
        </select>
      </div>

      {processesQuery.error && (
        <Alert variant="danger">{toAppError(processesQuery.error).message}</Alert>
      )}

      {/* Process Cards */}
      {processesQuery.isLoading ? (
        <div className="space-y-3">
          <div className="h-40 animate-pulse rounded-xl bg-surface" />
          <div className="h-40 animate-pulse rounded-xl bg-surface" />
        </div>
      ) : filteredProcesses.length === 0 ? (
        <EmptyState
          icon={<BookOpenCheck className="h-5 w-5" />}
          title={
            processes.length === 0
              ? 'Aún no hay procesos internos documentados'
              : 'Ningún proceso coincide con los filtros'
          }
          description="Documenta procedimientos operativos (como la incorporación de nuevos empleados) con pasos claros y anexos de Memory."
          action={
            canWrite && processes.length === 0 ? (
              <Button size="sm" onClick={openCreateForm}>
                <Plus className="h-4 w-4" />
                Documentar primer proceso
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {filteredProcesses.map((proc) => {
            const statusMeta = STATUS_META[proc.status];
            return (
              <Card key={proc.id}>
                <CardContent className="space-y-4 pt-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                        <Badge variant="neutral">{proc.category}</Badge>
                        <span className="font-mono text-[11px] text-ink-muted">
                          v{proc.version} · Actualizado {formatShortDate(proc.updatedAt)}
                        </span>
                      </div>
                      <h2 className="font-sans text-base font-bold text-navy">{proc.title}</h2>
                    </div>

                    {canWrite && (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Editar proceso ${proc.title}`}
                          onClick={() => openEditForm(proc)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        {canDelete && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Eliminar proceso ${proc.title}`}
                            onClick={() => void handleDelete(proc)}
                          >
                            <Trash2 className="h-3.5 w-3.5 text-danger" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  <p className="text-xs leading-relaxed text-ink-secondary">{proc.summary}</p>

                  {proc.steps.length > 0 && (
                    <div className="rounded-xl border border-border-subtle bg-cloud p-4">
                      <p className="mb-2.5 font-mono text-[10px] font-semibold uppercase tracking-wide text-ink-muted">
                        Procedimiento ({proc.steps.length} pasos)
                      </p>
                      <ol className="space-y-2">
                        {proc.steps.map((step, idx) => (
                          <li key={idx} className="flex items-start gap-2.5 text-xs text-navy">
                            <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-navy font-mono text-[10px] font-semibold text-cloud">
                              {idx + 1}
                            </span>
                            <span className="leading-relaxed">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                      <User className="h-3.5 w-3.5" />
                      Responsable: <strong className="text-navy">{proc.ownerName ?? 'Sin asignar'}</strong>
                    </span>
                    {proc.linkedDocuments.length > 0 && (
                      <LinkedDocumentsBadges documents={proc.linkedDocuments} />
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
