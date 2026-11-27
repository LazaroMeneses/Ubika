/**
 * Exact contract verified against `mycelium-hq/ai-brain-starter/services/memory-api`.
 *
 * Important architectural fact:
 * `services/memory-api` is a read-only FastAPI mirror over NetworkX node-link graphs
 * (`personal` and `team` scopes). It exposes NO document ingestion endpoints.
 */

export type MyceliumScope = 'personal' | 'team';

export interface MyceliumHealthResponse {
  status: string;
  loaded_scopes: MyceliumScope[];
}

export interface MyceliumNodeSummary {
  id: string;
  name: string;
  degree: number;
  community: string | number | null;
}

export interface MyceliumSearchResponse {
  scope: MyceliumScope;
  query: string;
  results: MyceliumNodeSummary[];
}

export interface MyceliumNodeDetailResponse {
  scope: MyceliumScope;
  node: Record<string, unknown>;
  neighbors: MyceliumNodeSummary[];
}

export interface MyceliumSubgraphRequest {
  concepts: string[];
  max_hops?: number;
  limit?: number;
  scope?: MyceliumScope;
}

export interface MyceliumSubgraphResponse {
  scope: MyceliumScope;
  nodes: MyceliumNodeSummary[];
  edges: Array<{
    source: string;
    target: string;
    [key: string]: unknown;
  }>;
}
