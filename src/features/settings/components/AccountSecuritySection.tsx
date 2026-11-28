import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, LogOut, ShieldAlert, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Alert } from '@/components/ui/Alert';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/features/authentication/auth-context';
import { changePasswordSchema } from '@/features/settings/schemas';
import {
  accountService,
  type AccountDeletionPreflight,
  type AccountDeletionStatus,
} from '@/services/account.service';
import { authService } from '@/services/auth.service';
import { toAppError } from '@/utils/errors';

export function AccountSecuritySection() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, signOut } = useAuth();

  // Password form state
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

  // Direct password-confirmed account deletion state
  const [deleteStatus, setDeleteStatus] = useState<AccountDeletionStatus | null>(null);
  const [preflight, setPreflight] = useState<AccountDeletionPreflight | null>(null);
  const [showConfirmForm, setShowConfirmForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [confirmationText, setConfirmationText] = useState('');
  const [deleteFeedback, setDeleteFeedback] = useState<{
    type: 'success' | 'danger' | 'info';
    message: string;
  } | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadDeletionState() {
      const status = await accountService.getDeletionStatus();
      if (!active) return;
      setDeleteStatus(status);

      if (status.configured) {
        try {
          const check = await accountService.preflightDeletion();
          if (active) setPreflight(check);
        } catch {
          // Non-fatal: server will re-validate on confirm
        }
      }
    }

    void loadDeletionState();
    return () => {
      active = false;
    };
  }, []);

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

  async function handleConfirmPermanentDeletion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDeleteFeedback(null);

    if (!currentPassword) {
      setDeleteFeedback({
        type: 'danger',
        message: 'Ingresa tu contraseña actual para confirmar la eliminación.',
      });
      return;
    }

    if (confirmationText.trim().toUpperCase() !== 'ELIMINAR') {
      setDeleteFeedback({
        type: 'danger',
        message: 'Escribe exactamente ELIMINAR para confirmar el borrado permanente.',
      });
      return;
    }

    setIsConfirmingDelete(true);
    try {
      await accountService.confirmDeletion({
        currentPassword,
        confirmationText,
      });

      queryClient.clear();
      try {
        await signOut();
      } catch {
        // Session may already be invalidated after auth.admin.deleteUser
      }
      navigate('/auth/login?accountDeleted=1', { replace: true });
    } catch (error) {
      setDeleteFeedback({ type: 'danger', message: toAppError(error).message });
    } finally {
      setIsConfirmingDelete(false);
    }
  }

  function handleCancelDelete() {
    setShowConfirmForm(false);
    setCurrentPassword('');
    setConfirmationText('');
    setDeleteFeedback(null);
  }

  const blockingOrgs = preflight?.blockingOrganizations ?? [];
  const soloOrgs = preflight?.soloOrganizations ?? [];
  const serverReady = deleteStatus?.configured ?? false;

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

      {/* Danger Zone: Direct Password-Confirmed Account Deletion */}
      <Card className="border-danger/30">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-danger" />
              <CardTitle className="text-danger">Zona de peligro · Eliminar cuenta</CardTitle>
            </div>
            {deleteStatus && (
              <Badge variant={serverReady ? 'info' : 'warning'} className="font-mono text-[11px]">
                {serverReady
                  ? 'Confirmación directa por contraseña'
                  : 'Pendiente clave de servidor en Vercel'}
              </Badge>
            )}
          </div>
          <CardDescription>
            Elimina permanentemente tu cuenta ({' '}
            <span className="font-mono text-navy">{user?.email}</span> ) y tus credenciales de
            acceso sin necesidad de correo de verificación. Esta acción no se puede deshacer.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {deleteFeedback && <Alert variant={deleteFeedback.type}>{deleteFeedback.message}</Alert>}

          {deleteStatus && !serverReady && (
            <Alert variant="warning">
              Para activar el borrado real de cuentas en producción, agrega la variable privada de
              servidor <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> (o{' '}
              <code className="font-mono">SUPABASE_SECRET_KEY</code>) en Vercel y ejecuta la
              migración SQL <code className="font-mono">0008</code> en Supabase.
            </Alert>
          )}

          {blockingOrgs.length > 0 && (
            <Alert variant="warning">
              <span className="font-semibold">Acción requerida antes de eliminar tu cuenta:</span>{' '}
              eres el único propietario (Owner) de{' '}
              <strong>{blockingOrgs.map((o) => o.name).join(', ')}</strong>, donde participan otros
              miembros. Asigna otro Owner en la pestaña <strong>Usuarios y roles</strong> para no
              dejar al equipo sin administrador.
            </Alert>
          )}

          {soloOrgs.length > 0 && blockingOrgs.length === 0 && (
            <Alert variant="info">
              Eres el único miembro de{' '}
              <strong>{soloOrgs.map((o) => o.name).join(', ')}</strong>. Al eliminar tu cuenta,
              esos espacios personales y sus documentos privados en Storage también serán eliminados
              permanentemente.
            </Alert>
          )}

          {!showConfirmForm ? (
            <div className="space-y-3 rounded-xl border border-danger/20 bg-danger/5 p-4">
              <div className="flex items-start gap-2.5 text-xs text-ink-secondary">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
                <p>
                  Se eliminarán tus credenciales de acceso, perfil personal y organizaciones donde
                  seas el único miembro. Los documentos compartidos de organizaciones con otros
                  integrantes permanecerán bajo gobierno del equipo.
                </p>
              </div>
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  setDeleteFeedback(null);
                  setShowConfirmForm(true);
                }}
                disabled={blockingOrgs.length > 0}
              >
                <Trash2 className="h-4 w-4" />
                Eliminar mi cuenta
              </Button>
            </div>
          ) : (
            <form
              onSubmit={handleConfirmPermanentDeletion}
              className="max-w-lg space-y-4 rounded-xl border border-danger/25 bg-danger/5 p-4"
              noValidate
            >
              <p className="text-xs font-semibold text-navy">
                Confirmación de eliminación permanente
              </p>

              <p className="text-xs leading-relaxed text-ink-secondary">
                Para confirmar que deseas borrar definitivamente la cuenta{' '}
                <span className="font-mono text-navy">{user?.email}</span>, ingresa tu contraseña
                actual y escribe{' '}
                <code className="font-mono font-semibold text-danger">ELIMINAR</code>.
              </p>

              <Input
                label="Contraseña actual"
                name="deleteCurrentPassword"
                type="password"
                autoComplete="current-password"
                placeholder="Tu contraseña actual"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={isConfirmingDelete}
              />

              <Input
                label="Escribe ELIMINAR para confirmar"
                name="deleteConfirmationText"
                type="text"
                autoComplete="off"
                placeholder="ELIMINAR"
                value={confirmationText}
                onChange={(e) => setConfirmationText(e.target.value)}
                disabled={isConfirmingDelete}
              />

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button type="submit" variant="danger" isLoading={isConfirmingDelete}>
                  <Trash2 className="h-4 w-4" />
                  Eliminar cuenta permanentemente
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleCancelDelete}
                  disabled={isConfirmingDelete}
                >
                  Cancelar
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
