import { useState, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/features/authentication/auth-context';
import { changePasswordSchema } from '@/features/settings/schemas';
import { authService } from '@/services/auth.service';
import { toAppError } from '@/utils/errors';

export function AccountSecuritySection() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    password?: string;
    confirmPassword?: string;
  }>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; message: string } | null>(
    null,
  );
  const [isUpdating, setIsUpdating] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setFieldErrors({});

    const parsed = changePasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      const next: { password?: string; confirmPassword?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'password' || key === 'confirmPassword') {
          next[key] = issue.message;
        }
      }
      setFieldErrors(next);
      return;
    }

    setIsUpdating(true);
    try {
      await authService.updatePassword(parsed.data.password);
      setPassword('');
      setConfirmPassword('');
      setFeedback({ type: 'success', message: 'Tu contraseña se actualizó correctamente.' });
    } catch (error) {
      setFeedback({ type: 'danger', message: toAppError(error).message });
    } finally {
      setIsUpdating(false);
    }
  }

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await signOut();
      navigate('/auth/login', { replace: true });
    } finally {
      setIsSigningOut(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Actualizar contraseña</CardTitle>
          <CardDescription>
            Cambia la contraseña de acceso para{' '}
            <span className="font-mono text-navy">{user?.email}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePasswordSubmit} className="max-w-md space-y-4" noValidate>
            {feedback && <Alert variant={feedback.type}>{feedback.message}</Alert>}

            <Input
              label="Nueva contraseña"
              name="newPassword"
              type="password"
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres, letras y números"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              disabled={isUpdating}
            />

            <Input
              label="Confirmar nueva contraseña"
              name="confirmNewPassword"
              type="password"
              autoComplete="new-password"
              placeholder="Repite la nueva contraseña"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={fieldErrors.confirmPassword}
              disabled={isUpdating}
            />

            <Button type="submit" isLoading={isUpdating}>
              Guardar contraseña
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sesión activa</CardTitle>
          <CardDescription>
            Cierra tu sesión de forma segura y limpia los datos en caché local de este dispositivo.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="secondary" onClick={() => void handleSignOut()} isLoading={isSigningOut}>
            <LogOut className="h-4 w-4" />
            Cerrar sesión en este dispositivo
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
