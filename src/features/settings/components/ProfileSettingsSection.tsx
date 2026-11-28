import { useState, type FormEvent } from 'react';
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
  const { user, profile, activeOrganization, refreshWorkspaceContext } = useAuth();
  const updateProfile = useUpdateProfileMutation();

  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [jobTitle, setJobTitle] = useState(profile?.jobTitle ?? '');
  const [department, setDepartment] = useState(profile?.department ?? 'Operaciones');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; message: string } | null>(
    null,
  );

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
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
      });
      await refreshWorkspaceContext();
      setFeedback({ type: 'success', message: 'Tu perfil personal fue actualizado.' });
    } catch (error) {
      setFeedback({ type: 'danger', message: toAppError(error).message });
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Perfil personal</CardTitle>
        <CardDescription>
          Información visible para los integrantes de tu organización en proyectos, decisiones y
          bitácora de actividad.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="max-w-xl space-y-4" noValidate>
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
            disabled={updateProfile.isPending}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Cargo / rol"
              name="jobTitle"
              placeholder="Ej. Head of Operations"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              error={fieldErrors.jobTitle}
              disabled={updateProfile.isPending}
            />

            <Select
              label="Departamento"
              name="department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              options={DEPARTMENT_OPTIONS}
              error={fieldErrors.department}
              disabled={updateProfile.isPending}
            />
          </div>

          <div className="pt-2">
            <Button type="submit" isLoading={updateProfile.isPending}>
              Guardar cambios de perfil
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
