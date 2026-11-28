import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { authService } from '@/services/auth.service';
import {
  organizationService,
  type OrganizationMembershipSummary,
} from '@/services/organization.service';
import type { Profile } from '@/types/domain';
import { toAppError } from '@/utils/errors';
import { AuthContext, type AuthContextValue } from './auth-context';

const ACTIVE_ORG_STORAGE_PREFIX = 'ubika.active_org.';

function readStoredOrgId(userId: string): string | null {
  try {
    return window.localStorage.getItem(`${ACTIVE_ORG_STORAGE_PREFIX}${userId}`);
  } catch {
    return null;
  }
}

function saveStoredOrgId(userId: string, orgId: string): void {
  try {
    window.localStorage.setItem(`${ACTIVE_ORG_STORAGE_PREFIX}${userId}`, orgId);
  } catch {
    // Storage may be unavailable in restricted contexts; ignore gracefully.
  }
}

function clearStoredOrgId(userId: string): void {
  try {
    window.localStorage.removeItem(`${ACTIVE_ORG_STORAGE_PREFIX}${userId}`);
  } catch {
    // Ignore storage cleanup errors.
  }
}

export function AuthProvider({
  children,
  initialValue,
}: {
  children: ReactNode;
  initialValue?: AuthContextValue;
}) {
  const queryClient = useQueryClient();
  const isConfigured = authService.isAvailable();

  const [isLoading, setIsLoading] = useState<boolean>(!initialValue && isConfigured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(false);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [memberships, setMemberships] = useState<OrganizationMembershipSummary[]>([]);
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [contextError, setContextError] = useState<string | null>(null);

  const loadWorkspaceContext = useCallback(async (nextSession: Session | null) => {
    if (!nextSession?.user) {
      setProfile(null);
      setMemberships([]);
      setActiveOrgId(null);
      setContextError(null);
      return;
    }

    const currentUser = nextSession.user;
    try {
      setContextError(null);
      const userFullName =
        typeof currentUser.user_metadata?.full_name === 'string'
          ? currentUser.user_metadata.full_name
          : undefined;

      const loadedProfile = await organizationService.ensureProfileExists(
        currentUser.id,
        currentUser.email ?? '',
        userFullName,
      );
      const loadedMemberships = await organizationService.getMyMemberships(currentUser.id);

      setProfile(loadedProfile);
      setMemberships(loadedMemberships);

      const storedOrgId = readStoredOrgId(currentUser.id);
      const preferredIds = [
        storedOrgId,
        loadedProfile.defaultOrganizationId,
        loadedMemberships[0]?.organization.id ?? null,
      ];

      const validOrgId =
        preferredIds.find(
          (candidate) =>
            candidate && loadedMemberships.some((m) => m.organization.id === candidate),
        ) ?? null;

      setActiveOrgId(validOrgId);
      if (validOrgId) {
        saveStoredOrgId(currentUser.id, validOrgId);
      }
    } catch (error) {
      const normalized = toAppError(
        error,
        'No fue posible cargar el perfil y las organizaciones del usuario.',
      );
      setContextError(normalized.message);
    }
  }, []);

  useEffect(() => {
    if (initialValue || !isConfigured) {
      return;
    }

    let isMounted = true;

    async function bootstrap() {
      setIsLoading(true);
      try {
        const currentSession = await authService.getSession();
        if (!isMounted) return;
        setSession(currentSession);
        await loadWorkspaceContext(currentSession);
      } catch (error) {
        if (!isMounted) return;
        setContextError(toAppError(error).message);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    void bootstrap();

    const subscription = authService.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      setSession(nextSession);

      if (event === 'SIGNED_OUT') {
        setProfile(null);
        setMemberships([]);
        setActiveOrgId(null);
        setContextError(null);
        setIsPasswordRecovery(false);
        queryClient.clear();
        setIsLoading(false);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void loadWorkspaceContext(nextSession).finally(() => {
          if (isMounted) setIsLoading(false);
        });
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [initialValue, isConfigured, loadWorkspaceContext, queryClient]);

  const refreshWorkspaceContext = useCallback(async () => {
    const currentSession = await authService.getSession();
    setSession(currentSession);
    await loadWorkspaceContext(currentSession);
  }, [loadWorkspaceContext]);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      if (!session?.user) return;
      const target = memberships.find((m) => m.organization.id === organizationId);
      if (!target) return;

      setActiveOrgId(organizationId);
      saveStoredOrgId(session.user.id, organizationId);
      queryClient.invalidateQueries();

      try {
        await organizationService.setDefaultOrganization(session.user.id, organizationId);
      } catch {
        // Non-blocking preference persistence
      }
    },
    [memberships, queryClient, session?.user],
  );

  const signOut = useCallback(async () => {
    const currentUserId = session?.user?.id;
    try {
      await authService.signOut();
    } finally {
      if (currentUserId) {
        clearStoredOrgId(currentUserId);
      }
      setSession(null);
      setProfile(null);
      setMemberships([]);
      setActiveOrgId(null);
      setContextError(null);
      queryClient.clear();
    }
  }, [queryClient, session?.user?.id]);

  const clearPasswordRecovery = useCallback(() => {
    setIsPasswordRecovery(false);
  }, []);

  const computedValue = useMemo<AuthContextValue>(() => {
    if (initialValue) {
      return initialValue;
    }

    const activeMembership =
      memberships.find((m) => m.organization.id === activeOrgId) ?? memberships[0] ?? null;

    const needsOnboarding = Boolean(
      session?.user && (!profile?.onboardingCompleted || memberships.length === 0),
    );

    return {
      isConfigured,
      isLoading,
      isPasswordRecovery,
      session,
      user: session?.user ?? null,
      profile,
      memberships,
      activeMembership,
      activeOrganization: activeMembership?.organization ?? null,
      activeRole: activeMembership?.role ?? null,
      needsOnboarding,
      contextError,
      refreshWorkspaceContext,
      switchOrganization,
      signOut,
      clearPasswordRecovery,
    };
  }, [
    activeOrgId,
    clearPasswordRecovery,
    contextError,
    initialValue,
    isConfigured,
    isLoading,
    isPasswordRecovery,
    memberships,
    profile,
    refreshWorkspaceContext,
    session,
    signOut,
    switchOrganization,
  ]);

  return <AuthContext.Provider value={computedValue}>{children}</AuthContext.Provider>;
}
