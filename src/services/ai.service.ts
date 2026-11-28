import { getSupabaseClient, isSupabaseConfigured } from '@/integrations/supabase/client';
import { appEnv } from '@/utils/env';

export interface AIHealthStatus {
  configured: boolean;
  provider: string;
  chatModel: string;
  embeddingModel: string;
  vectorDimensions: number;
  reachable: boolean;
}

export interface AISynthesisEvidenceItem {
  id: string;
  entityType: 'document' | 'process' | 'decision' | 'project' | 'mycelium_node';
  title: string;
  subtitle: string;
  excerpt: string;
}

export type AssistantActionType =
  | 'create_project'
  | 'update_project'
  | 'delete_project'
  | 'create_decision'
  | 'update_decision'
  | 'delete_decision'
  | 'create_process'
  | 'update_process'
  | 'delete_process';

export interface ProposedAssistantActionPayload {
  type: AssistantActionType;
  targetId?: string;
  targetLabel?: string;
  name?: string;
  title?: string;
  code?: string;
  category?: string;
  description?: string;
  summary?: string;
  rationale?: string;
  expectedOutcome?: string;
  status?: string;
  priority?: string;
  ownerId?: string;
  projectId?: string;
  startDate?: string;
  targetDate?: string;
  decisionDate?: string;
  version?: number;
  pendingItems?: string[];
  addPendingItems?: string[];
  removePendingItems?: string[];
  steps?: string[];
  addSteps?: string[];
}

export interface AssistantExecutiveReport {
  title: string;
  category: string;
  markdown: string;
}

export interface WorkspaceCatalogSnapshot {
  projects: Array<{
    id: string;
    name: string;
    code: string | null;
    status: string;
    priority: string;
    targetDate: string | null;
    ownerName: string | null;
    pendingItems: string[];
  }>;
  processes: Array<{
    id: string;
    title: string;
    category: string;
    status: string;
    version: number;
    stepsCount: number;
  }>;
  decisions: Array<{
    id: string;
    title: string;
    status: string;
    decisionDate: string;
    projectName: string | null;
  }>;
  members: Array<{
    userId: string;
    fullName: string;
    email: string;
    role: string;
  }>;
}

export interface AISynthesisResult {
  summary: string;
  sourcedClaims: Array<{ statement: string; citationIds: string[] }>;
  inferences: string[];
  missingInformation: string[];
  actions?: ProposedAssistantActionPayload[];
  report?: AssistantExecutiveReport;
  provider: string;
  model: string;
}

export function resolveApiBaseUrl(): string {
  if (import.meta.env.MODE === 'test') {
    return '';
  }

  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    // Both Capacitor WebView (`capacitor://localhost`, `http://localhost`) and local Vite dev
    // (`http://localhost:5173`) don't host Vercel Serverless `/api/*` routes, so call `VITE_APP_URL`.
    if (
      (protocol === 'capacitor:' || hostname === 'localhost' || hostname === '127.0.0.1') &&
      appEnv.appUrl
    ) {
      return appEnv.appUrl.replace(/\/+$/, '');
    }
  }
  return '';
}

export function formatPgVectorLiteral(vector: number[]): string {
  return `[${vector.join(',')}]`;
}

async function getCurrentAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = getSupabaseClient();
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export const aiService = {
  async checkHealth(): Promise<AIHealthStatus> {
    const fallback: AIHealthStatus = {
      configured: false,
      provider: 'gemini',
      chatModel: 'gemini-flash-lite-latest',
      embeddingModel: 'gemini-embedding-001',
      vectorDimensions: 1536,
      reachable: false,
    };

    try {
      const base = resolveApiBaseUrl();
      const res = await fetch(`${base}/api/ai-health`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) return fallback;
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) return fallback;

      const data = (await res.json()) as Partial<AIHealthStatus>;
      return {
        configured: Boolean(data.configured),
        provider: data.provider ?? 'gemini',
        chatModel: data.chatModel ?? 'gemini-flash-lite-latest',
        embeddingModel: data.embeddingModel ?? 'gemini-embedding-001',
        vectorDimensions: data.vectorDimensions ?? 1536,
        reachable: true,
      };
    } catch {
      return fallback;
    }
  },

  /**
   * Generates L2-normalized 1536-dim pgvector literals via `/api/embeddings`.
   * Returns `null` gracefully if `GEMINI_API_KEY` is not yet configured so document
   * uploads and FTS search continue working without interruption.
   */
  async embedTexts(
    texts: string[],
    taskType: 'document' | 'query',
  ): Promise<string[] | null> {
    if (texts.length === 0) return [];
    const token = await getCurrentAccessToken();
    if (!token) return null;

    const base = resolveApiBaseUrl();
    const BATCH_SIZE = 30;
    const allLiterals: string[] = [];

    try {
      for (let i = 0; i < texts.length; i += BATCH_SIZE) {
        const slice = texts.slice(i, i + BATCH_SIZE);
        const res = await fetch(`${base}/api/embeddings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ texts: slice, taskType }),
        });

        if (!res.ok) {
          return null;
        }

        const contentType = res.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) {
          return null;
        }

        const data = (await res.json()) as { embeddings?: number[][] };
        if (!Array.isArray(data.embeddings) || data.embeddings.length !== slice.length) {
          return null;
        }

        for (const vector of data.embeddings) {
          allLiterals.push(formatPgVectorLiteral(vector));
        }
      }

      return allLiterals;
    } catch {
      return null;
    }
  },

  /**
   * Calls `/api/assistant` to synthesize a grounded executive answer from retrieved
   * multi-tenant evidence. Returns `null` cleanly if AI is not yet configured.
   */
  async synthesizeGroundedAnswer(input: {
    organizationId: string;
    organizationName: string;
    query: string;
    evidence: AISynthesisEvidenceItem[];
    conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>;
    organizationContext?: {
      totalIndexedDocuments: number;
      totalProjects: number;
      totalDecisions: number;
      totalProcesses: number;
    };
    workspaceCatalog?: WorkspaceCatalogSnapshot;
  }): Promise<AISynthesisResult | null> {
    const token = await getCurrentAccessToken();
    if (!token) return null;

    try {
      const base = resolveApiBaseUrl();
      const res = await fetch(`${base}/api/assistant`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(input),
      });

      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('application/json')) return null;

      return (await res.json()) as AISynthesisResult;
    } catch {
      return null;
    }
  },
};
