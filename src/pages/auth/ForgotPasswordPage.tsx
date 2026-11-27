import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { forgotPasswordSchema } from '@/features/authentication/schemas';
import { AuthLayout } from '@/layouts/AuthLayout';
import { authService } from '@/services/auth.service';
import { toAppError } from '@/utils/errors';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    setEmailError(undefined);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message);
      return;
    }

    setIsSubmitting(true);
    try {
      await authService.requestPasswordReset(parsed.data.email);
      setSentTo(parsed.data.email);
    } catch (error) {
      setSubmitError(toAppError(error).message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Recuperar contraseña"
      subtitle="Te enviaremos un enlace seguro para establecer una nueva contraseña."
      footer={
        <Link to="/auth/login" className="font-semibold text-electric-dark hover:underline">
          Volver a iniciar sesión
        </Link>
      }
    >
      {sentTo ? (
        <Alert variant="success" title="Solicitud enviada">
          Si existe una cuenta asociada a <strong>{sentTo}</strong>, recibirás un correo con el
          enlace para restablecer tu contraseña.
        </Alert>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {submitError && <Alert variant="danger">{submitError}</Alert>}

          <Input
            label="Correo electrónico"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="nombre@empresa.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={emailError}
            disabled={isSubmitting}
          />

          <Button type="submit" className="w-full" isLoading={isSubmitting}>
            Enviar enlace de recuperación
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
