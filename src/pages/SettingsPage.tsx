import { useEffect, useState } from 'react';
import { Building2, KeyRound, User, Users } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/Badge';
import { useAuth } from '@/features/authentication/auth-context';
import {
  AccountSecuritySection,
  OrganizationSettingsSection,
  ProfileSettingsSection,
  TeamAndRolesSection,
} from '@/features/settings';
import { cn } from '@/utils/cn';
import { ROLE_LABELS } from '@/utils/format';

type SettingsTab = 'profile' | 'organization' | 'team' | 'account';

const TABS: ReadonlyArray<{ id: SettingsTab; label: string; icon: typeof User }> = [
  { id: 'profile', label: 'Perfil', icon: User },
  { id: 'organization', label: 'Organización', icon: Building2 },
  { id: 'team', label: 'Usuarios y roles', icon: Users },
  { id: 'account', label: 'Cuenta y seguridad', icon: KeyRound },
];

function parseTabParam(raw: string | null): SettingsTab | null {
  if (raw === 'profile' || raw === 'organization' || raw === 'team' || raw === 'account') {
    return raw;
  }
  return null;
}

export function SettingsPage() {
  const { activeOrganization, activeRole } = useAuth();
  const [searchParams] = useSearchParams();
  const urlTab = parseTabParam(searchParams.get('tab'));
  const [activeTab, setActiveTab] = useState<SettingsTab>(urlTab ?? 'profile');

  useEffect(() => {
    if (urlTab) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-2 border-b border-border-subtle pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">Settings</Badge>
            {activeRole && (
              <Badge variant="info" className="font-mono">
                Rol activo: {ROLE_LABELS[activeRole]}
              </Badge>
            )}
          </div>
          <h1 className="font-sans text-2xl font-bold tracking-tight text-navy">
            Configuración y permisos
          </h1>
          <p className="text-sm text-ink-secondary">
            Administra tu perfil, los datos de{' '}
            <strong className="font-semibold text-navy">
              {activeOrganization?.name ?? 'tu organización'}
            </strong>
            , usuarios, invitaciones y seguridad de cuenta.
          </p>
        </div>
      </header>

      {/* Responsive Touch-Friendly Tab Strip */}
      <div
        role="tablist"
        aria-label="Secciones de configuración"
        className="no-scrollbar flex snap-x gap-1.5 overflow-x-auto border-b border-border-subtle pb-2.5"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'inline-flex h-10 shrink-0 snap-start items-center gap-2 rounded-xl px-3.5 text-xs font-medium transition-colors cursor-pointer sm:h-9 sm:rounded-lg',
                isSelected
                  ? 'bg-navy text-cloud'
                  : 'bg-surface text-ink-secondary hover:bg-surface-subtle hover:text-navy sm:bg-transparent',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <section>
        {activeTab === 'profile' && <ProfileSettingsSection />}
        {activeTab === 'organization' && <OrganizationSettingsSection />}
        {activeTab === 'team' && <TeamAndRolesSection />}
        {activeTab === 'account' && <AccountSecuritySection />}
      </section>
    </div>
  );
}
