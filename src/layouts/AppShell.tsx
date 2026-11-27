import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { UbikaMark } from '@/components/brand/UbikaMark';
import { Badge } from '@/components/ui/Badge';
import { WORKSPACE_MODULES } from '@/features/manifest';
import { useEnvironmentStatus } from '@/hooks/useEnvironmentStatus';
import { cn } from '@/utils/cn';

export function AppShell() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const envStatus = useEnvironmentStatus();

  const mobilePrimaryItems = WORKSPACE_MODULES.filter((item) => item.primaryMobile);

  return (
    <div className="flex min-h-screen bg-cloud text-navy">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-border-subtle bg-surface lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-border-subtle px-5">
          <UbikaMark />
          <Badge variant="neutral" className="font-mono text-[11px]">
            v0.1
          </Badge>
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

        <div className="border-t border-border-subtle p-4">
          <div className="rounded-lg border border-border-subtle bg-cloud p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-navy">Estado del entorno</span>
              <span className="font-mono text-[10px] uppercase text-ink-muted">
                {envStatus.appEnv}
              </span>
            </div>
            <div className="mt-2.5 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-ink-secondary">Supabase</span>
                <span
                  className={cn(
                    'font-mono text-[11px]',
                    envStatus.supabaseConfigured ? 'text-mint-dark' : 'text-warning',
                  )}
                >
                  {envStatus.supabaseConfigured ? 'Configurado' : 'Pendiente'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-ink-secondary">Mycelium Proxy</span>
                <span
                  className={cn(
                    'font-mono text-[11px]',
                    envStatus.myceliumProxyConfigured ? 'text-mint-dark' : 'text-ink-muted',
                  )}
                >
                  {envStatus.myceliumProxyConfigured ? 'Configurado' : 'Pendiente'}
                </span>
              </div>
            </div>
          </div>
          <p className="mt-3 text-[11px] leading-snug text-ink-muted">
            UBIKA (nombre provisional pendiente de validación legal y de marca).
          </p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar (Mobile + Desktop context bar) */}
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
              <UbikaMark compact />
              <span className="font-sans text-sm font-bold tracking-[0.06em] text-navy">UBIKA</span>
            </div>

            <div className="hidden items-center gap-2 lg:flex">
              <span className="text-xs font-medium text-ink-muted">
                Tu empresa tiene memoria · Conocimiento conectado. Inteligencia compartida.
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Badge variant="info">Etapa 4 · Supabase y seguridad</Badge>
            </div>
          </div>
        </header>

        {/* Page Content */}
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

      {/* Mobile Drawer for full module list */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-navy/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="safe-pt safe-pb relative flex w-72 max-w-[85vw] flex-col bg-surface shadow-[var(--shadow-elevated)]">
            <div className="flex h-14 items-center justify-between border-b border-border-subtle px-4">
              <UbikaMark />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-subtle hover:text-navy"
              >
                <X className="h-4 w-4" />
              </button>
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
            <div className="border-t border-border-subtle px-4 py-3 text-[11px] text-ink-muted">
              UBIKA · Nombre provisional sujeto a validación legal y de marca.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
