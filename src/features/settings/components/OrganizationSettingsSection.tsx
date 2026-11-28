import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useAuth } from '@/features/authentication/auth-context';
import { COMPANY_SIZE_OPTIONS } from '@/features/onboarding/constants';
import { useUpdateOrganizationMutation } from '@/features/settings/hooks';
import { organizationSettingsSchema } from '@/features/settings/schemas';
import { toAppError } from '@/utils/errors';
import { ROLE_LABELS, canManageOrganization, formatShortDate } from '@/utils/format';

export function OrganizationSettingsSection() {
  const { user, activeOrganization, activeRole, refreshWorkspaceContext } = useAuth();
  const updateOrg = useUpdateOrganizationMutation();
  const canEdit = canManageOrganization(activeRole);

  const [name, setName] = useState(activeOrganization?.name ?? '');
  const [companySize, setCompanySize] = useState<string>(activeOrganization?.companySize ?? '11-50');
  const [industry, setIndustry] = useState(activeOrganization?.industry ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; message: string } | null>(
    null,
  );

  if (!activeOrganization) {
    return null;
  }

  const onboardingGoals = Array.isArray(activeOrganization.onboardingMetadata?.goals)
    ? (activeOrganization.onboardingMetadata.goals as string[])
    : [];
  const onboardingSources = Array.isArray(activeOrganization.onboardingMetadata?.knowledge_sources)
    ? (activeOrganization.onboardingMetadata.knowledge_sources as string[])
    : [];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !activeOrganization || !canEdit) return;

    setFeedback(null);
    setFieldErrors({});

    const parsed = organizationSettingsSchema.safeParse({
      name,
      companySize: companySize || null,
      industry,
    });

    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0])] = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    try {
      await updateOrg.mutateAsync({
        organizationId: activeOrganization.id,
        actorId: user.id,
        input: parsed.data,
      });
      await refreshWorkspaceContext();
      setFeedback({ type: 'success', message: 'Datos de la organización actualizados.' });
    } catch (error) {
      setFeedback({ type: 'danger', message: toAppError(error).message });
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Organización activa</CardTitle>
              <CardDescription>
                Espacio multi-tenant aislado mediante Row Level Security en PostgreSQL y Storage.
              </CardDescription>
            </div>
            <Badge variant="neutral" className="font-mono">
              {activeOrganization.slug}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="max-w-xl space-y-4" noValidate>
            {!canEdit && (
              <Alert variant="info">
                Tu rol actual es <strong>{activeRole ? ROLE_LABELS[activeRole] : 'Miembro'}</strong>
                . Solo usuarios con rol <strong>Owner</strong> o <strong>Admin</strong> pueden
                editar los datos de la organización.
              </Alert>
            )}

            {feedback && <Alert variant={feedback.type}>{feedback.message}</Alert>}

            <Input
              label="Nombre de la empresa"
              name="orgName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={fieldErrors.name}
              disabled={!canEdit || updateOrg.isPending}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Tamaño de la organización"
                name="companySize"
                value={companySize}
                onChange={(e) => setCompanySize(e.target.value)}
                options={COMPANY_SIZE_OPTIONS}
                error={fieldErrors.companySize}
                disabled={!canEdit || updateOrg.isPending}
              />

              <Input
                label="Industria / sector"
                name="industry"
                placeholder="Ej. Servicios B2B"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                error={fieldErrors.industry}
                disabled={!canEdit || updateOrg.isPending}
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
              <span>
                Identificador:{' '}
                <code className="font-mono text-navy">{activeOrganization.slug}</code>
              </span>
              <span>Creada: {formatShortDate(activeOrganization.createdAt)}</span>
            </div>

            {canEdit && (
              <div className="pt-2">
                <Button type="submit" isLoading={updateOrg.isPending}>
                  Guardar datos de organización
                </Button>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {(onboardingGoals.length > 0 || onboardingSources.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle>Contexto declarado en el onboarding</CardTitle>
            <CardDescription>
              Metadatos iniciales guardados en <code>organizations.onboarding_metadata</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Fuentes declaradas
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {onboardingSources.map((src) => (
                  <Badge key={src} variant="neutral">
                    {src}
                  </Badge>
                ))}
              </div>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Objetivos priorizados
              </h3>
              <ul className="mt-2.5 space-y-1.5 text-xs text-ink-secondary">
                {onboardingGoals.map((goal) => (
                  <li key={goal}>• {goal}</li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
