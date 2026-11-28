import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import capacitorConfig from '../capacitor.config';
import { useCapacitorAndroid } from '@/hooks/useCapacitorAndroid';

function ProbeComponent() {
  useCapacitorAndroid();
  return <div>web-ok</div>;
}

describe('Stage 10 — Capacitor Android Configuration & Native Lifecycle Guard', () => {
  it('configures official UBIKA Android appId, HTTPS scheme, dist webDir, and Deep Navy theme', () => {
    expect(capacitorConfig.appId).toBe('app.ubika.memory');
    expect(capacitorConfig.appName).toBe('UBIKA');
    expect(capacitorConfig.webDir).toBe('dist');
    expect(capacitorConfig.server?.androidScheme).toBe('https');
    expect(capacitorConfig.server?.cleartext).toBe(false);
    expect(capacitorConfig.android?.backgroundColor).toBe('#101827');
  });

  it('safely acts as a no-op on non-native web environments without throwing', () => {
    const { getByText } = render(<ProbeComponent />);
    expect(getByText('web-ok')).toBeInTheDocument();
    expect(document.documentElement.classList.contains('is-capacitor-native')).toBe(false);
  });
});
