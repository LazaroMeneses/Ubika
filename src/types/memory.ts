import type { CitationReference, StructuredAssistantClaim } from './domain';

export type MemoryProviderKind = 'supabase_hybrid' | 'mycelium_graph' | 'demo_sandbox';

export type MemoryProviderState = 'ready' | 'pending_configuration' | 'degraded' | 'unavailable';

export interface MemoryProviderStatus {
  provider: MemoryProviderKind;
  label: string;
  state: MemoryProviderState;
  supportsIngestion: boolean;
  supportsSemanticQuery: boolean;
  supportsGraphTraversal: boolean;
  summary: string;
}

export interface MemoryQueryRequest {
  organizationId: string;
  conversationId?: string;
  query: string;
  projectId?: string;
  maxResults?: number;
}

export interface MemoryQueryResponse {
  provider: MemoryProviderKind;
  isDemoData: boolean;
  summary: string;
  claims: StructuredAssistantClaim[];
  citations: CitationReference[];
  missingInformation: string[];
  generatedAt: string;
}

export interface MemoryEngineAdapter {
  readonly kind: MemoryProviderKind;
  getStatus(): Promise<MemoryProviderStatus>;
  queryMemory(request: MemoryQueryRequest): Promise<MemoryQueryResponse>;
}
