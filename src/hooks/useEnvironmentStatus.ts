import { useMemo } from 'react';
import { myceliumAdapter } from '@/integrations/mycelium/adapter';
import { isSupabaseConfigured } from '@/integrations/supabase/client';
import { appEnv } from '@/utils/env';

export interface EnvironmentReadiness {
  appName: string;
  appEnv: string;
  supabaseConfigured: boolean;
  myceliumProxyConfigured: boolean;
  demoModeEnabled: boolean;
  validationErrors: string[];
}

export function useEnvironmentStatus(): EnvironmentReadiness {
  return useMemo(
    () => ({
      appName: appEnv.appName,
      appEnv: appEnv.appEnv,
      supabaseConfigured: isSupabaseConfigured(),
      myceliumProxyConfigured: myceliumAdapter.isConfigured(),
      demoModeEnabled: appEnv.isDemoModeEnabled,
      validationErrors: appEnv.validationErrors,
    }),
    [],
  );
}
