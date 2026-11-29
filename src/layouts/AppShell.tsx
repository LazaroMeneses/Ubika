import { useEffect, useState } from 'react';
import { Building2, LogOut, Menu, MoreHorizontal, Plus, Search, X } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { UbikaMark } from '@/components/brand/UbikaMark';
import { Badge } from '@/components/ui/Badge';
import { CommandPalette } from '@/components/ui/CommandPalette';
import { MemoryAlertsBell } from '@/components/ui/MemoryAlertsBell';
import { useAuth } from '@/features/authentication/auth-context';
import { WORKSPACE_MODULES } from '@/features/manifest';
import { useOrganizationMeetingLobby } from '@/features/meetings/useLiveMeetingRoom';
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
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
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
  const { activeRooms } = useOrganizationMeetingLobby(activeOrganization?.id);

  useEffect(() => {
    function handleGlobalShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, []);

  const mobilePrimaryItems = WORKSPACE_MODULES.filter((item) => item.primaryMobile);
  const mobileSecondaryPaths = WORKSPACE_MODULES.filter((item) => !item.primaryMobile).map(
    (item) => item.path,
  );
  const isOnSecondaryMobileRoute = mobileSecondaryPaths.some((p) =>
    location.pathname.startsWith(p),
  );
  const activeModule =
    WORKSPACE_MODULES.find((item) =>
      item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path),
    ) ?? WORKSPACE_MODULES[0];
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
    <div className="flex min-h-dvh bg-cloud text-navy">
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
                <span className="rounded border border-border-subtle bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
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
                <span className="flex-1 truncate">{item.label}</span>
                {item.id === 'meetings' && activeRooms.length > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-mint/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-mint-dark">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-mint" />
                    {activeRooms.length}
                  </span>
                )}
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
            {envStatus.myceliumProxyConfigured && (
              <div className="mt-1 flex items-center justify-between">
                <span className="text-ink-secondary">Grafo</span>
                <span className="font-mono text-mint-dark">Activo</span>
              </div>
            )}
          </div>

          <p className="text-[10px] leading-snug text-ink-muted">
            UBIKA (nombre provisional pendiente de validación legal y de marca).
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="safe-pt sticky top-0 z-30 border-b border-border-subtle bg-surface/95 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-2 px-3.5 sm:px-6 lg:h-16">
            {/* Mobile App Header */}
            <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menú de navegación"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border-subtle bg-cloud text-navy active:scale-95 transition-transform"
              >
                <Menu className="h-4 w-4" />
              </button>
              <Link to="/" className="shrink-0" aria-label="Ir al inicio de UBIKA">
                <UbikaMark variant="app-icon-dark" sizeClassName="h-8 w-8" />
              </Link>
              <div className="min-w-0 flex-1">
                <p className="truncate font-sans text-sm font-bold leading-tight text-navy">
                  {activeOrganization?.name ?? 'ubika'}
                </p>
                <p className="truncate text-[11px] leading-tight text-ink-muted">
                  {activeModule?.label ?? 'Workspace'}
                  {activeRole ? ` · ${ROLE_LABELS[activeRole] ?? activeRole}` : ''}
                </p>
              </div>
            </div>

            {/* Desktop Tagline */}
            <div className="hidden items-center gap-2 lg:flex">
              <span className="text-xs font-medium text-ink-muted">
                Tu empresa tiene memoria · Conocimiento conectado. Inteligencia compartida.
              </span>
            </div>

            {/* Right Header Indicator + Global Search Trigger */}
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                aria-label="Abrir buscador global (Ctrl+K)"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-subtle bg-cloud text-ink-secondary transition-colors hover:border-electric hover:text-navy sm:w-auto sm:gap-2 sm:rounded-lg sm:px-3 cursor-pointer"
              >
                <Search className="h-3.5 w-3.5 text-electric" />
                <span className="hidden text-xs text-ink-secondary sm:inline">
                  Buscar memoria...
                </span>
                <kbd className="hidden rounded border border-border-subtle bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted md:inline">
                  Ctrl K
                </kbd>
              </button>
              <MemoryAlertsBell organizationId={activeOrganization?.id} />
              {activeRole && (
                <Badge variant="neutral" className="font-mono text-[10px] sm:hidden">
                  {ROLE_LABELS[activeRole] ?? activeRole}
                </Badge>
              )}
              <Badge variant="verified" className="hidden sm:inline-flex">
                UBIKA · MVP 0.1
              </Badge>
            </div>
          </div>
        </header>

        <main className="keyboard-safe-main mx-auto w-full max-w-6xl flex-1 px-3.5 py-5 pb-24 sm:px-6 sm:py-6 lg:px-8 lg:py-8 lg:pb-10">
          <Outlet />
        </main>

        {/* Native-Style 5-Tab Mobile / Android Bottom Navigation */}
        <nav
          aria-label="Navegación rápida móvil"
          className="capacitor-hide-on-keyboard safe-pb fixed inset-x-0 bottom-0 z-30 border-t border-border-subtle bg-surface/95 shadow-[0_-4px_20px_-8px_rgba(16,24,39,0.12)] backdrop-blur-md lg:hidden"
        >
          <div className="grid grid-cols-5 gap-0.5 px-1.5 py-1.5">
            {mobilePrimaryItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.id}
                  to={item.path}
                  end={item.path === '/'}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium transition-colors',
                      isActive
                        ? 'bg-navy text-cloud shadow-[var(--shadow-card)]'
                        : 'text-ink-muted active:bg-surface-subtle hover:text-navy',
                    )
                  }
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  <span className="max-w-full truncate leading-none">{item.shortLabel}</span>
                </NavLink>
              );
            })}

            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Más módulos y opciones"
              className={cn(
                'flex min-h-[50px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium transition-colors cursor-pointer',
                isOnSecondaryMobileRoute || mobileMenuOpen
                  ? 'bg-navy text-cloud shadow-[var(--shadow-card)]'
                  : 'text-ink-muted active:bg-surface-subtle hover:text-navy',
              )}
            >
              <MoreHorizontal className="h-[18px] w-[18px] shrink-0" />
              <span className="leading-none">Más</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Redesigned Mobile Slide-Over Navigation Sheet */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-navy/45 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="safe-pt safe-pb relative flex h-full w-[86vw] max-w-xs flex-col rounded-r-2xl bg-surface shadow-[var(--shadow-elevated)]">
            <div className="flex h-14 items-center justify-between border-b border-border-subtle px-4">
              <UbikaMark variant="primary-horizontal" sizeClassName="h-7" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-ink-secondary hover:bg-surface-subtle hover:text-navy"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mobile Organization Switcher */}
            <div className="border-b border-border-subtle px-4 py-3">
              <div className="rounded-xl border border-border-subtle bg-cloud p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Building2 className="h-4 w-4 shrink-0 text-ink-muted" />
                    <span className="truncate text-xs font-semibold text-navy">
                      {activeOrganization?.name ?? 'Sin organización'}
                    </span>
                  </div>
                  {activeRole && (
                    <span className="rounded border border-border-subtle bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
                      {ROLE_LABELS[activeRole] ?? activeRole}
                    </span>
                  )}
                </div>

                {memberships.length > 1 && activeOrganization && (
                  <select
                    aria-label="Cambiar organización activa en móvil"
                    value={activeOrganization.id}
                    onChange={(e) => {
                      void switchOrganization(e.target.value);
                      setMobileMenuOpen(false);
                    }}
                    className="mt-2.5 block h-10 w-full rounded-lg border border-border-subtle bg-surface px-2.5 text-sm text-navy focus:border-electric focus:outline-none"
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
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-medium text-electric-dark hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nueva o unirse a organización
                </Link>
              </div>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="Menú móvil">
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
                        'flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors',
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
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-border-subtle bg-cloud text-xs font-semibold text-navy hover:bg-surface-subtle"
              >
                <LogOut className="h-3.5 w-3.5" />
                Cerrar sesión
              </button>
              <p className="text-[10px] leading-snug text-ink-muted">
                UBIKA · Nombre provisional sujeto a validación legal y de marca.
              </p>
            </div>
          </div>
        </div>
      )}

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        organizationId={activeOrganization?.id}
      />
    </div>
  );
}
