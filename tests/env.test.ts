import { describe, expect, it } from 'vitest';
import { parseAppEnvironment } from '@/utils/env';

describe('parseAppEnvironment', () => {
  it('returns safe unconfigured defaults when variables are empty', () => {
    const result = parseAppEnvironment({});

    expect(result.appName).toBe('UBIKA');
    expect(result.appEnv).toBe('development');
    expect(result.isSupabaseConfigured).toBe(false);
    expect(result.isMyceliumProxyConfigured).toBe(false);
    expect(result.isDemoModeEnabled).toBe(false);
    expect(result.validationErrors).toEqual([]);
  });

  it('marks Supabase and Mycelium configured when valid URLs and anon key are supplied', () => {
    const result = parseAppEnvironment({
      VITE_SUPABASE_URL: 'https://demo-project.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'public-anon-key-placeholder',
      VITE_APP_URL: 'https://ubika-nine.vercel.app/',
      VITE_MYCELIUM_PROXY_URL: 'https://demo-project.supabase.co/functions/v1/mycelium-proxy',
      VITE_ENABLE_DEMO_MODE: 'true',
    });

    expect(result.isSupabaseConfigured).toBe(true);
    expect(result.appUrl).toBe('https://ubika-nine.vercel.app');
    expect(result.isMyceliumProxyConfigured).toBe(true);
    expect(result.isDemoModeEnabled).toBe(true);
    expect(result.validationErrors).toEqual([]);
  });

  it('captures validation errors for malformed URLs without crashing', () => {
    const result = parseAppEnvironment({
      VITE_SUPABASE_URL: 'not-a-valid-url',
    });

    expect(result.isSupabaseConfigured).toBe(false);
    expect(result.validationErrors.length).toBeGreaterThan(0);
  });

  it('rejects VITE_SUPABASE_ANON_KEY values containing newlines or spaces', () => {
    const result = parseAppEnvironment({
      VITE_SUPABASE_URL: 'https://demo-project.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'sb_publishable_abc123\nVITE_APP_NAME=UBIKA',
    });

    expect(result.isSupabaseConfigured).toBe(false);
    expect(result.validationErrors.some((e) => e.includes('VITE_SUPABASE_ANON_KEY'))).toBe(true);
  });
});
