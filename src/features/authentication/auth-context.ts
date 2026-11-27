import { createContext, useContext } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type { OrganizationMembershipSummary } from '@/services/organization.service';
import type { Organization, OrganizationRole, Profile } from '@/types/domain';

export interface AuthContextValue {
  isConfigured: boolean;
  isLoading: boolean;
  isPasswordRecovery: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  memberships: OrganizationMembershipSummary[];
  activeMembership: OrganizationMembershipSummary | null;
  activeOrganization: Organization | null;
  activeRole: OrganizationRole | null;
  needsOnboarding: boolean;
  contextError: string | null;
  refreshWorkspaceContext: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearPasswordRecovery: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider.');
  }
  return ctx;
}
