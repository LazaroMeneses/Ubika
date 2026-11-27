import type {
  MemoryEngineAdapter,
  MemoryProviderStatus,
  MemoryQueryRequest,
  MemoryQueryResponse,
} from '@/types/memory';
import { appEnv } from '@/utils/env';
import { AppError } from '@/utils/errors';
import type {
  MyceliumHealthResponse,
  MyceliumNodeDetailResponse,
  MyceliumScope,
  MyceliumSearchResponse,
  MyceliumSubgraphRequest,
  MyceliumSubgraphResponse,
} from './types';

export interface MyceliumProxyClientOptions {
  proxyBaseUrl?: string;
  getAuthToken?: () => Promise<string | null>;
}

/**
 * Adapter for `mycelium-hq/ai-brain-starter/services/memory-api`.
 *
 * Security & architecture constraints:
 * - Always communicates through a server-side proxy (e.g. Supabase Edge Function)
 *   so `MEMORY_API_TOKEN` is never exposed to client bundles.
 * - Exposes only the real read-only endpoints documented in `services/memory-api`:
 *   /healthz, /search, /node/{id}, /neighbors/{id}, /path, /community/{id}, /subgraph, /top-nodes.
 * - Never fabricates answers when unconfigured.
 */
export class MyceliumGraphAdapter implements MemoryEngineAdapter {
  public readonly kind = 'mycelium_graph' as const;
  private readonly proxyBaseUrl?: string;
  private readonly getAuthToken?: () => Promise<string | null>;

  constructor(options?: MyceliumProxyClientOptions) {
    this.proxyBaseUrl = options?.proxyBaseUrl ?? appEnv.myceliumProxyUrl;
    this.getAuthToken = options?.getAuthToken;
  }

  public isConfigured(): boolean {
    return Boolean(this.proxyBaseUrl);
  }

  public async getStatus(): Promise<MemoryProviderStatus> {
    if (!this.proxyBaseUrl) {
      return {
        provider: this.kind,
        label: 'Mycelium Graph API (solo lectura)',
        state: 'pending_configuration',
        supportsIngestion: false,
        supportsSemanticQuery: false,
        supportsGraphTraversal: true,
        summary:
          'Pendiente de configurar VITE_MYCELIUM_PROXY_URL hacia una Supabase Edge Function conectada a services/memory-api.',
      };
    }

    try {
      const health = await this.checkHealth();
      const hasTeamScope = health.loaded_scopes.includes('team');
      return {
        provider: this.kind,
        label: 'Mycelium Graph API (solo lectura)',
        state: hasTeamScope ? 'ready' : 'degraded',
        supportsIngestion: false,
        supportsSemanticQuery: false,
        supportsGraphTraversal: true,
        summary: hasTeamScope
          ? `Conectado vía proxy. Scopes cargados: ${health.loaded_scopes.join(', ')}.`
          : `Conectado vía proxy, pero el scope "team" no está cargado (${health.loaded_scopes.join(', ') || 'ninguno'}).`,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error al verificar /healthz';
      return {
        provider: this.kind,
        label: 'Mycelium Graph API (solo lectura)',
        state: 'unavailable',
        supportsIngestion: false,
        supportsSemanticQuery: false,
        supportsGraphTraversal: true,
        summary: `Proxy inaccesible: ${message}`,
      };
    }
  }

  public async checkHealth(): Promise<MyceliumHealthResponse> {
    return this.request<MyceliumHealthResponse>('/healthz', { method: 'GET' });
  }

  public async searchNodes(
    query: string,
    scope: MyceliumScope = 'team',
    limit = 20,
  ): Promise<MyceliumSearchResponse> {
    const params = new URLSearchParams({
      query,
      scope,
      limit: String(limit),
    });
    return this.request<MyceliumSearchResponse>(`/search?${params.toString()}`, {
      method: 'GET',
    });
  }

  public async getNode(
    nodeId: string,
    scope: MyceliumScope = 'team',
  ): Promise<MyceliumNodeDetailResponse> {
    const params = new URLSearchParams({ scope });
    return this.request<MyceliumNodeDetailResponse>(
      `/node/${encodeURIComponent(nodeId)}?${params.toString()}`,
      { method: 'GET' },
    );
  }

  public async getSubgraph(payload: MyceliumSubgraphRequest): Promise<MyceliumSubgraphResponse> {
    return this.request<MyceliumSubgraphResponse>('/subgraph', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  public async queryMemory(_request: MemoryQueryRequest): Promise<MemoryQueryResponse> {
    if (!this.proxyBaseUrl) {
      throw new AppError(
        'INTEGRATION_PENDING',
        'La integración con Mycelium (services/memory-api) aún no está configurada. Define VITE_MYCELIUM_PROXY_URL para habilitar consultas de grafo.',
      );
    }

    throw new AppError(
      'INTEGRATION_PENDING',
      'La síntesis conversacional sobre el grafo de Mycelium se implementará en la Etapa 8 junto con el motor híbrido de recuperación en Supabase Edge Functions.',
    );
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    if (!this.proxyBaseUrl) {
      throw new AppError(
        'INTEGRATION_PENDING',
        'Proxy de Mycelium no configurado (VITE_MYCELIUM_PROXY_URL).',
      );
    }

    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    if (init.body) {
      headers.set('Content-Type', 'application/json');
    }

    if (this.getAuthToken) {
      const token = await this.getAuthToken();
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
    }

    const base = this.proxyBaseUrl.replace(/\/+$/, '');
    const response = await fetch(`${base}${path}`, {
      ...init,
      headers,
    });

    if (!response.ok) {
      throw new AppError(
        response.status === 401
          ? 'UNAUTHORIZED'
          : response.status === 404
            ? 'NOT_FOUND'
            : 'NETWORK_ERROR',
        `Error del proxy Mycelium (${response.status} ${response.statusText}).`,
        { status: response.status },
      );
    }

    return (await response.json()) as T;
  }
}

export const myceliumAdapter = new MyceliumGraphAdapter();
