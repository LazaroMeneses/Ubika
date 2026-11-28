import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { registerSchema } from '@/features/authentication/schemas';
import { AuthLayout } from '@/layouts/AuthLayout';
import { authService } from '@/services/auth.service';
import { toAppError } from '@/utils/errors';

type FieldErrors = Partial<Record<'fullName' | 'email' | 'password' | 'confirmPassword', string>>;

export function RegisterPage() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [resendFeedback, setResendFeedback] = useState<{
    type: 'success' | 'danger';
    message: string;
  } | null>(null);
  const [isResending, setIsResending] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleResendEmail() {
    if (!confirmationEmail) return;
    setResendFeedback(null);
    setIsResending(true);
    try {
      await authService.resendSignupConfirmation(confirmationEmail);
      setResendFeedback({
        type: 'success',
        message: `Reenviamos el enlace de verificación a ${confirmationEmail}. Revisa también Spam o Todos.`,
      });
    } catch (error) {
      setResendFeedback({ type: 'danger', message: toAppError(error).message });
    } finally {
      setIsResending(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setFieldErrors({});

    const parsed = registerSchema.safeParse({
      fullName,
      email,
      password,
      confirmPassword,
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (
          key === 'fullName' ||
          key === 'email' ||
          key === 'password' ||
          key === 'confirmPassword'
        ) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await authService.signUp({
        fullName: parsed.data.fullName,
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (result.requiresEmailConfirmation) {
        setConfirmationEmail(parsed.data.email);
      } else {
        navigate('/onboarding', { replace: true });
      }
    } catch (error) {
      setSubmitError(toAppError(error).message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Crear cuenta"
      subtitle="Comienza configurando tu cuenta personal antes de crear o unirte a una organización."
      footer={
        <>
          ¿Ya tienes cuenta?{' '}
          <Link to="/auth/login" className="font-semibold text-electric-dark hover:underline">
            Iniciar sesión
          </Link>
        </>
      }
    >
      {confirmationEmail ? (
        <div className="space-y-4">
          <Alert variant="success" title="Revisa tu correo para activar tu cuenta">
            Enviamos un enlace de verificación a <strong>{confirmationEmail}</strong>. Una vez
            confirmado tu correo, podrás iniciar sesión y completar el onboarding empresarial.
          </Alert>
          {resendFeedback && <Alert variant={resendFeedback.type}>{resendFeedback.message}</Alert>}
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              onClick={() => void handleResendEmail()}
              isLoading={isResending}
            >
              Reenviar correo de verificación
            </Button>
            <Link
              to="/auth/login"
              className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-navy px-4 text-sm font-medium text-cloud hover:bg-navy-soft"
            >
              Ir a iniciar sesión
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {submitError && <Alert variant="danger">{submitError}</Alert>}

          <Input
            label="Nombre completo"
            name="fullName"
            type="text"
            autoComplete="name"
            placeholder="Ej. Laura Méndez"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            error={fieldErrors.fullName}
            disabled={isSubmitting}
          />

          <Input
            label="Correo electrónico corporativo"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="laura@empresa.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            disabled={isSubmitting}
          />

          <Input
            label="Contraseña"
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
            label="Confirmar contraseña"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Repite tu contraseña"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={fieldErrors.confirmPassword}
            disabled={isSubmitting}
          />

          <Button type="submit" className="w-full" isLoading={isSubmitting}>
            Crear cuenta y continuar
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
