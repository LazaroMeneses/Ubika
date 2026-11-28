import {
  getAIProvider,
  type ConversationTurn,
  type EvidencePromptItem,
  type OrganizationContextCounts,
  type WorkspaceCatalogForAI,
} from './_lib/ai-provider.js';
import {
  applyCorsHeaders,
  readJsonBody,
  verifySupabaseCaller,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

interface AssistantRequestBody {
  organizationId?: string;
  organizationName?: string;
  query?: string;
  evidence?: EvidencePromptItem[];
  conversationHistory?: ConversationTurn[];
  organizationContext?: OrganizationContextCounts;
  userRole?: 'owner' | 'admin' | 'member' | 'viewer';
  workspaceCatalog?: WorkspaceCatalogForAI;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authCheck = await verifySupabaseCaller(req);
  if (!authCheck.caller) {
    res.status(authCheck.status ?? 401).json({ error: authCheck.error ?? 'Unauthorized' });
    return;
  }

  const provider = getAIProvider();
  const status = provider.getStatus();
  if (!status.configured) {
    res.status(503).json({
      code: 'AI_NOT_CONFIGURED',
      error: 'GEMINI_API_KEY no está configurada en las variables de servidor de Vercel.',
    });
    return;
  }

  const body = readJsonBody<AssistantRequestBody>(req);
  const organizationId = body?.organizationId?.trim();
  const query = body?.query?.trim();

  if (!organizationId || !query) {
    res.status(400).json({ error: 'organizationId y query son obligatorios.' });
    return;
  }

  // Server-side multi-tenant verification under caller JWT & RLS (also reads real caller role)
  const { data: membershipRow, error: memberErr } = await authCheck.caller.supabase
    .from('organization_members')
    .select('role')
    .eq('organization_id', organizationId)
    .eq('user_id', authCheck.caller.userId)
    .maybeSingle();

  if (memberErr || !membershipRow) {
    res.status(403).json({ error: 'No tienes acceso a la organización solicitada.' });
    return;
  }

  const verifiedRole = membershipRow.role as 'owner' | 'admin' | 'member' | 'viewer';

  const evidence = Array.isArray(body?.evidence) ? body.evidence.slice(0, 16) : [];
  const conversationHistory = Array.isArray(body?.conversationHistory)
    ? body.conversationHistory.slice(-6)
    : [];

  try {
    const synthesized = await provider.synthesizeGroundedAnswer({
      organizationName: body?.organizationName?.trim() || 'Organización',
      query,
      evidence,
      conversationHistory,
      organizationContext: body?.organizationContext,
      userRole: verifiedRole,
      workspaceCatalog: body?.workspaceCatalog,
    });

    res.status(200).json(synthesized);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error generando respuesta con IA.';
    res.status(502).json({ error: message });
  }
}
