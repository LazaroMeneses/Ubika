import { describe, expect, it } from 'vitest';
import { MyceliumGraphAdapter } from '@/integrations/mycelium/adapter';
import { AppError } from '@/utils/errors';

describe('MyceliumGraphAdapter', () => {
  it('honestly reports pending_configuration and read-only capabilities when unconfigured', async () => {
    const adapter = new MyceliumGraphAdapter({ proxyBaseUrl: undefined });
    const status = await adapter.getStatus();

    expect(adapter.isConfigured()).toBe(false);
    expect(status.provider).toBe('mycelium_graph');
    expect(status.state).toBe('pending_configuration');
    expect(status.supportsIngestion).toBe(false);
    expect(status.supportsGraphTraversal).toBe(true);
  });

  it('throws INTEGRATION_PENDING rather than fabricating responses when queried unconfigured', async () => {
    const adapter = new MyceliumGraphAdapter({ proxyBaseUrl: undefined });

    await expect(
      adapter.queryMemory({
        organizationId: 'org-1',
        query: '¿Dónde está el proceso de onboarding?',
      }),
    ).rejects.toMatchObject({
      name: 'AppError',
      code: 'INTEGRATION_PENDING',
    } satisfies Partial<AppError>);
  });
});
