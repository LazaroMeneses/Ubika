import { ArrowRight, Building2, LogOut, Plus, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/features/authentication/auth-context';
import type { OrganizationRole } from '@/types/domain';

const ROLE_LABELS: Record<OrganizationRole, string> = {
  owner: 'Propietario',
  admin: 'Administrador',
  member: 'Miembro',
  viewer: 'Lector',
};

const ROLE_BADGE_VARIANT: Record<OrganizationRole, 'info' | 'verified' | 'neutral'> = {
  owner: 'info',
  admin: 'verified',
  member: 'neutral',
  viewer: 'neutral',
};

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || 'UB';
}

export function ProfilesPage() {
  const { user, profile, memberships, activeOrganization, switchOrganization, signOut } =
    useAuth();
  const navigate = useNavigate();

  async function handleSelectOrganization(orgId: string) {
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem('ubika_profile_selected', orgId);
    }
    await switchOrganization(orgId);
    navigate('/', { replace: true });
  }

  return (
    <div className="fixed inset-0 z-50 flex h-screen w-screen flex-col overflow-y-auto bg-cloud px-6 py-8 text-ink sm:px-12 sm:py-10">
      <div className="flex w-full flex-1 flex-col">
        {/* Top bar */}
        <div className="mb-8 flex items-center justify-between border-b border-border-subtle pb-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy text-xs font-bold tracking-wider text-white">
              UB
            </div>
            <div>
              <p className="text-sm font-semibold text-ink">UBIKA</p>
              <p className="text-xs text-muted">{profile?.email ?? user?.email}</p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => void signOut()}
            className="gap-1.5 text-muted hover:text-ink"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </Button>
        </div>

        {/* Header */}
        <div className="mb-6">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            Selecciona un perfil
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Elige la empresa a la que deseas entrar. Aquí aparecen todas las organizaciones a las
            que perteneces o que administras.
          </p>
        </div>

        {/* Full-screen Vercel-style organization grid */}
        <div className="grid flex-1 content-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(memberships ?? [])
            .filter((membership) => Boolean(membership?.organization))
            .map((membership) => {
            const org = membership.organization;
            const isActive = activeOrganization?.id === org.id;
            const roleLabel = ROLE_LABELS[membership.role] ?? membership.role;
            const roleVariant = ROLE_BADGE_VARIANT[membership.role] ?? 'neutral';
            return (
              <button
                key={org.id}
                type="button"
                onClick={() => void handleSelectOrganization(org.id)}
                className="group flex flex-col justify-between gap-5 rounded-2xl border border-border-subtle bg-surface p-6 text-left shadow-sm transition-all hover:border-electric/50 hover:shadow-md cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-navy/5 font-display text-sm font-bold text-navy">
                    {getInitials(org.name ?? 'UB')}
                  </div>
                  <Badge variant={roleVariant}>
                    {roleLabel}
                  </Badge>
                </div>

                <div className="min-w-0">
                  <h2 className="truncate font-display text-lg font-semibold text-ink">
                    {org.name}
                  </h2>
                  <p className="mt-1 truncate text-xs text-muted">
                    <Building2 className="mr-1 inline h-3.5 w-3.5 align-text-bottom" />
                    {org.slug}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-border-subtle pt-4">
                  {isActive ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-mint-dark">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Última usada
                    </span>
                  ) : (
                    <span className="text-xs text-muted">Espacio disponible</span>
                  )}

                  <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border-subtle bg-cloud px-3 py-1.5 text-xs font-semibold text-ink transition-colors group-hover:border-electric/40 group-hover:text-electric">
                    Entrar
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Create new organization */}
        <div className="mt-5 flex justify-end">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => navigate('/onboarding?mode=new')}
            className="gap-1.5"
          >
            <Plus className="h-4 w-4" />
            Crear nueva empresa
          </Button>
        </div>
      </div>
    </div>
  );
}
