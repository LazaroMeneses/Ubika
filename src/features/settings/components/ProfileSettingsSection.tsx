import { useState, type FormEvent } from 'react';
import { Lock } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useAuth } from '@/features/authentication/auth-context';
import { DEPARTMENT_OPTIONS } from '@/features/onboarding/constants';
import { useUpdateProfileMutation } from '@/features/settings/hooks';
import { profileSettingsSchema } from '@/features/settings/schemas';
import { toAppError } from '@/utils/errors';

export function ProfileSettingsSection() {
  const {
    user,
    profile,
    activeOrganization,
    activeMembership,
    activeRole,
    refreshWorkspaceContext,
  } = useAuth();
  const updateProfile = useUpdateProfileMutation();

  // Only the Organization Owner can edit profile / job title / department
  const canEditOwnProfile = !activeOrganization || activeRole === 'owner';

  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [jobTitle, setJobTitle] = useState(profile?.jobTitle ?? '');
  const [department, setDepartment] = useState(
    activeMembership?.department ?? profile?.department ?? 'Operaciones',
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; message: string } | null>(
    null,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !canEditOwnProfile) return;
    setFeedback(null);
    setFieldErrors({});

    const parsed = profileSettingsSchema.safeParse({ fullName, jobTitle, department });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0])] = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    try {
      await updateProfile.mutateAsync({
        userId: user.id,
        input: parsed.data,
        activeOrganizationId: activeOrganization?.id,
        callerRole: activeRole,
        activeMembershipId: activeMembership?.membershipId,
      });
      await refreshWorkspaceContext();
      setFeedback({ type: 'success', message: 'Tu perfil fue actualizado correctamente.' });
    } catch (error) {
      setFeedback({ type: 'danger', message: toAppError(error).message });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Perfil laboral</CardTitle>
        <CardDescription>
          Información oficial visible para los integrantes de{' '}
          <strong>{activeOrganization?.name ?? 'tu organización'}</strong> en proyectos, decisiones,
          procesos y bitácora de actividad.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="max-w-xl space-y-4" noValidate>
          {!canEditOwnProfile && (
            <Alert variant="info">
              <span className="inline-flex items-center gap-1.5 font-semibold text-navy">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                Perfil administrado por la empresa:
              </span>{' '}
              solo el <strong>Owner</strong> de la organización puede modificar el nombre, cargo o
              departamento de los empleados desde <em>Usuarios y roles</em>.
            </Alert>
          )}

          {feedback && <Alert variant={feedback.type}>{feedback.message}</Alert>}

          <Input
            label="Correo electrónico"
            name="email"
            value={user?.email ?? ''}
            disabled
            helperText="Gestionado mediante Supabase Auth."
          />

          <Input
            label="Nombre completo"
            name="fullName"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            error={fieldErrors.fullName}
            disabled={!canEditOwnProfile || updateProfile.isPending}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Cargo / puesto"
              name="jobTitle"
              placeholder="Ej. Head of Operations"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              error={fieldErrors.jobTitle}
              disabled={!canEditOwnProfile || updateProfile.isPending}
            />

            <Select
              label="Departamento"
              name="department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              options={DEPARTMENT_OPTIONS}
              error={fieldErrors.department}
              disabled={!canEditOwnProfile || updateProfile.isPending}
            />
          </div>

          {canEditOwnProfile && (
            <div className="pt-2">
              <Button type="submit" isLoading={updateProfile.isPending}>
                Guardar cambios de perfil
              </Button>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
