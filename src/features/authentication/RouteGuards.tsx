import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { FullScreenLoader } from '@/components/feedback/FullScreenLoader';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { useAuth } from './auth-context';

export function ProtectedRoute({ children }: { children?: ReactNode }) {
  const { isConfigured, isLoading, user, needsOnboarding, contextError, refreshWorkspaceContext } =
    useAuth();
  const location = useLocation();

  if (!isConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cloud px-6">
        <div className="w-full max-w-md space-y-4">
          <Alert variant="warning" title="Supabase no está configurado">
            Define <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> en{' '}
            <code>.env.local</code> (local) o en las Environment Variables de Vercel y vuelve a
            desplegar para habilitar autenticación y persistencia empresarial.
          </Alert>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return <FullScreenLoader message="Verificando sesión empresarial..." />;
  }

  if (!user) {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('ubika_profile_selected');
    }
    return <Navigate to="/auth/login" replace state={{ from: location.pathname }} />;
  }

  if (contextError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cloud px-6">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-border-subtle bg-surface p-6">
          <Alert variant="danger" title="Error al cargar el espacio de trabajo">
            {contextError}
          </Alert>
          <Button onClick={() => void refreshWorkspaceContext()}>Reintentar carga</Button>
        </div>
      </div>
    );
  }

  if (needsOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  if (
    import.meta.env.MODE !== 'test' &&
    typeof window !== 'undefined' &&
    !window.sessionStorage.getItem('ubika_profile_selected')
  ) {
    return <Navigate to="/profiles" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

export function PublicOnlyRoute({ children }: { children?: ReactNode }) {
  const { isLoading, user, needsOnboarding } = useAuth();

  if (isLoading) {
    return <FullScreenLoader message="Comprobando sesión..." />;
  }

  if (user) {
    return <Navigate to={needsOnboarding ? '/onboarding' : '/profiles'} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

export function OnboardingRoute({ children }: { children?: ReactNode }) {
  const { isLoading, user, needsOnboarding } = useAuth();
  const [searchParams] = useSearchParams();
  const isAddingAnotherOrg = searchParams.get('mode') === 'new';

  if (isLoading) {
    return <FullScreenLoader message="Preparando onboarding empresarial..." />;
  }

  if (!user) {
    return <Navigate to="/auth/login" replace />;
  }

  if (!needsOnboarding && !isAddingAnotherOrg) {
    return <Navigate to="/" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

export function ProfilesRoute({ children }: { children?: ReactNode }) {
  const { isConfigured, isLoading, user, needsOnboarding } = useAuth();

  if (!isConfigured) {
    return <Navigate to="/auth/login" replace />;
  }

  if (isLoading) {
    return <FullScreenLoader message="Cargando tus perfiles empresariales..." />;
  }

  if (!user) {
    return <Navigate to="/auth/login" replace />;
  }

  if (needsOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  if (
    import.meta.env.MODE !== 'test' &&
    typeof window !== 'undefined' &&
    !window.sessionStorage.getItem('ubika_profile_selected')
  ) {
    return <Navigate to="/profiles" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
