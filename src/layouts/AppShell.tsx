import { useState } from 'react';
import { Building2, LogOut, Menu, Plus, X } from 'lucide-react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { UbikaMark } from '@/components/brand/UbikaMark';
import { Badge } from '@/components/ui/Badge';
import { useAuth } from '@/features/authentication/auth-context';
import { WORKSPACE_MODULES } from '@/features/manifest';
import { useEnvironmentStatus } from '@/hooks/useEnvironmentStatus';
import { cn } from '@/utils/cn';

const ROLE_LABELS: Record<string, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Miembro',
  viewer: 'Lector',
};

export function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const navigate = useNavigate();
  const envStatus = useEnvironmentStatus();
  const {
    profile,
    user,
    memberships,
    activeOrganization,
    activeRole,
    switchOrganization,
    signOut,
  } = useAuth();

  const mobilePrimaryItems = WORKSPACE_MODULES.filter((item) => item.primaryMobile);
  const displayName = profile?.fullName || user?.email || 'Usuario';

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
    <div className="flex min-h-screen bg-cloud text-navy">
      {/* Desktop Sidebar (viewport-locked, independent from main content height) */}
      <aside className="hidden h-screen w-64 shrink-0 flex-col border-r border-border-subtle bg-surface lg:sticky lg:top-0 lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-border-subtle px-5">
          <UbikaMark variant="primary-horizontal" sizeClassName="h-7" />
          <Badge variant="neutral" className="font-mono text-[11px]">
            v0.1
          </Badge>
        </div>

        {/* Active Organization Switcher */}
        <div className="border-b border-border-subtle px-3 py-3">
          <div className="rounded-lg border border-border-subtle bg-cloud p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <Building2 className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                <span className="truncate text-xs font-semibold text-navy">
                  {activeOrganization?.name ?? 'Sin organización'}
                </span>
              </div>
              {activeRole && (
                <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary border border-border-subtle">
                  {ROLE_LABELS[activeRole] ?? activeRole}
                </span>
              )}
            </div>

            {memberships.length > 1 && activeOrganization && (
              <select
                aria-label="Cambiar organización activa"
                value={activeOrganization.id}
                onChange={(e) => void switchOrganization(e.target.value)}
                className="mt-2 block h-8 w-full rounded-md border border-border-subtle bg-surface px-2 text-xs text-navy focus:border-electric focus:outline-none"
              >
                {memberships.map((m) => (
                  <option key={m.organization.id} value={m.organization.id}>
                    {m.organization.name} ({ROLE_LABELS[m.role] ?? m.role})
                  </option>
                ))}
              </select>
            )}

            <Link
              to="/onboarding?mode=new"
              className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-electric-dark hover:underline"
            >
              <Plus className="h-3 w-3" />
              Nueva o unirse a organización
            </Link>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Navegación principal">
          {WORKSPACE_MODULES.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-navy text-cloud'
                      : 'text-ink-secondary hover:bg-surface-subtle hover:text-navy',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-border-subtle p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-navy">{displayName}</p>
              {user?.email && (
                <p className="truncate font-mono text-[10px] text-ink-muted">{user.email}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={isSigningOut}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle text-ink-secondary hover:bg-surface-subtle hover:text-navy cursor-pointer disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="rounded-lg border border-border-subtle bg-cloud px-3 py-2 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="text-ink-secondary">Supabase</span>
              <span
                className={cn(
                  'font-mono',
                  envStatus.supabaseConfigured ? 'text-mint-dark' : 'text-warning',
                )}
              >
                {envStatus.supabaseConfigured ? 'Activo' : 'Pendiente'}
              </span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span className="text-ink-secondary">Mycelium Proxy</span>
              <span
                className={cn(
                  'font-mono',
                  envStatus.myceliumProxyConfigured ? 'text-mint-dark' : 'text-ink-muted',
                )}
              >
                {envStatus.myceliumProxyConfigured ? 'Activo' : 'Pendiente'}
              </span>
            </div>
          </div>

          <p className="text-[10px] leading-snug text-ink-muted">
            UBIKA (nombre provisional pendiente de validación legal y de marca).
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="safe-pt sticky top-0 z-30 border-b border-border-subtle bg-surface/95 backdrop-blur-sm">
          <div className="flex h-14 items-center justify-between px-4 sm:px-6 lg:h-16">
            <div className="flex items-center gap-3 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menú de navegación"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle text-navy hover:bg-surface-subtle"
              >
                <Menu className="h-4 w-4" />
              </button>
              <UbikaMark variant="app-icon-dark" sizeClassName="h-7 w-7" />
              <div className="min-w-0">
                <p className="truncate font-sans text-sm font-bold text-navy">
                  {activeOrganization?.name ?? 'ubika'}
                </p>
              </div>
            </div>

            <div className="hidden items-center gap-2 lg:flex">
              <span className="text-xs font-medium text-ink-muted">
                Tu empresa tiene memoria · Conocimiento conectado. Inteligencia compartida.
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant="verified">Etapa 9 · Operaciones completas</Badge>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-8 lg:pb-10">
          <Outlet />
        </main>

        {/* Mobile / Android Bottom Navigation */}
        <nav
          aria-label="Navegación rápida móvil"
          className="safe-pb fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-surface/95 backdrop-blur-sm lg:hidden"
        >
          <div className="grid grid-cols-4 px-2 py-1.5">
            {mobilePrimaryItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.id}
                  to={item.path}
                  end={item.path === '/'}
                  className={({ isActive }) =>
                    cn(
                      'flex flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition-colors',
                      isActive ? 'text-electric-dark' : 'text-ink-muted hover:text-navy',
                    )
                  }
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.shortLabel}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-navy/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="safe-pt safe-pb relative flex w-72 max-w-[85vw] flex-col bg-surface shadow-[var(--shadow-elevated)]">
            <div className="flex h-14 items-center justify-between border-b border-border-subtle px-4">
              <UbikaMark variant="primary-horizontal" sizeClassName="h-7" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-subtle hover:text-navy"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-border-subtle px-4 py-3">
              <p className="text-xs font-semibold text-navy">
                {activeOrganization?.name ?? 'Sin organización'}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">{displayName}</p>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
              {WORKSPACE_MODULES.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.id}
                    to={item.path}
                    end={item.path === '/'}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-navy text-cloud'
                          : 'text-ink-secondary hover:bg-surface-subtle hover:text-navy',
                      )
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>

            <div className="space-y-2 border-t border-border-subtle p-4">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={isSigningOut}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border-subtle py-2 text-xs font-medium text-navy hover:bg-surface-subtle"
              >
                <LogOut className="h-3.5 w-3.5" />
                Cerrar sesión
              </button>
              <p className="text-[10px] text-ink-muted">
                UBIKA · Nombre provisional sujeto a validación legal y de marca.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
