import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/features/authentication/auth-context';
import { resetPasswordSchema } from '@/features/authentication/schemas';
import { AuthLayout } from '@/layouts/AuthLayout';
import { authService } from '@/services/auth.service';
import { toAppError } from '@/utils/errors';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const { session, clearPasswordRecovery } = useAuth();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    password?: string;
    confirmPassword?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setFieldErrors({});

    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      const nextErrors: { password?: string; confirmPassword?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'password' || key === 'confirmPassword') {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.updatePassword(parsed.data.password);
      clearPasswordRecovery();
      setCompleted(true);
    } catch (error) {
      setSubmitError(toAppError(error).message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Establecer nueva contraseña"
      subtitle="Define una nueva contraseña segura para tu cuenta de UBIKA."
      footer={
        <Link to="/auth/login" className="font-semibold text-electric-dark hover:underline">
          Volver a iniciar sesión
        </Link>
      }
    >
      {completed ? (
        <div className="space-y-4">
          <Alert variant="success" title="Contraseña actualizada">
            Tu contraseña se cambió correctamente. Ya puedes continuar en tu espacio de trabajo.
          </Alert>
          <Button className="w-full" onClick={() => navigate('/', { replace: true })}>
            Ir al espacio de trabajo
          </Button>
        </div>
      ) : !session ? (
        <Alert variant="warning" title="Enlace no verificado o expirado">
          Abre esta página desde el enlace de recuperación enviado a tu correo o solicita uno nuevo.
        </Alert>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {submitError && <Alert variant="danger">{submitError}</Alert>}

          <Input
            label="Nueva contraseña"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="Mínimo 8 caracteres, letras y números"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            disabled={isSubmitting}
          />

          <Input
            label="Confirmar nueva contraseña"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Repite la nueva contraseña"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={fieldErrors.confirmPassword}
            disabled={isSubmitting}
          />

          <Button type="submit" className="w-full" isLoading={isSubmitting}>
            Guardar nueva contraseña
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
