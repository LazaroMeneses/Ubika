import { getSupabaseClient } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/database.types';
import type { OrganizationRole } from '@/types/domain';
import { AppError } from '@/utils/errors';
import { aiService, type AssistantExecutiveReport } from './ai.service';
import {
  assistantActionsService,
  type ExecutedAssistantAction,
} from './assistant-actions.service';
import { queryDemoSandboxMemory } from './demo-memory.service';
import {
  buildGroundedResponse,
  buildRichEvidenceForAI,
  extractSearchTerms,
  knowledgeRetrievalService,
  type AssistantCitation,
  type StructuredAssistantResponse,
} from './knowledge-retrieval.service';

export type AssistantMode = 'real' | 'demo';

export interface AssistantConversationItem {
  id: string;
  organizationId: string;
  createdBy: string;
  title: string;
  contextProjectId: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AssistantMessageItem {
  id: string;
  organizationId: string;
  conversationId: string;
  senderType: 'user' | 'assistant' | 'system';
  senderUserId: string | null;
  content: string;
  structuredResponse: StructuredAssistantResponse | null;
  citations: AssistantCitation[];
  engineUsed: string | null;
  createdAt: string;
}

export interface SendAssistantQueryInput {
  organizationId: string;
  organizationName?: string;
  userId: string;
  userRole?: OrganizationRole | null;
  conversationId: string;
  query: string;
  mode: AssistantMode;
  previousUserQueries?: string[];
  conversationHistory?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

function mapAssistantError(error: { message?: string; code?: string }): AppError {
  if (error.code === '42501') {
    return new AppError('FORBIDDEN', 'No tienes permisos para acceder a esta conversación.');
  }
  return new AppError(
    'UNEXPECTED_ERROR',
    error.message || 'No fue posible procesar la consulta en UBIKA Assistant.',
  );
}

function parseStructuredResponse(raw: Json | null): StructuredAssistantResponse | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.summary !== 'string') return null;

  return {
    summary: candidate.summary,
    sourcedClaims: Array.isArray(candidate.sourcedClaims)
      ? (candidate.sourcedClaims as StructuredAssistantResponse['sourcedClaims'])
      : [],
    inferences: Array.isArray(candidate.inferences)
      ? (candidate.inferences as string[])
      : [],
    missingInformation: Array.isArray(candidate.missingInformation)
      ? (candidate.missingInformation as string[])
      : [],
    citations: Array.isArray(candidate.citations)
      ? (candidate.citations as AssistantCitation[])
      : [],
    engineUsed:
      candidate.engineUsed === 'gemini_rag' ||
      candidate.engineUsed === 'gemini_rag_mycelium' ||
      candidate.engineUsed === 'supabase_with_mycelium' ||
      candidate.engineUsed === 'demo_sandbox'
        ? candidate.engineUsed
        : 'supabase_hybrid',
    aiModel: typeof candidate.aiModel === 'string' ? candidate.aiModel : undefined,
    isDemoData: Boolean(candidate.isDemoData),
    myceliumStatusNote:
      typeof candidate.myceliumStatusNote === 'string' ? candidate.myceliumStatusNote : undefined,
    executedActions: Array.isArray(candidate.executedActions)
      ? (candidate.executedActions as ExecutedAssistantAction[])
      : undefined,
    report:
      candidate.report &&
      typeof candidate.report === 'object' &&
      !Array.isArray(candidate.report) &&
      typeof (candidate.report as Record<string, unknown>).markdown === 'string'
        ? (candidate.report as unknown as AssistantExecutiveReport)
        : undefined,
  };
}

export const assistantService = {
  async listConversations(organizationId: string): Promise<AssistantConversationItem[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('conversations')
      .select('*')
      .eq('organization_id', organizationId)
      .order('updated_at', { ascending: false })
      .limit(40);

    if (error) {
      throw mapAssistantError(error);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      createdBy: row.created_by,
      title: row.title,
      contextProjectId: row.context_project_id,
      isDemo: row.is_demo,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  },

  async createConversation(
    organizationId: string,
    userId: string,
    options?: { title?: string; isDemo?: boolean; contextProjectId?: string | null },
  ): Promise<AssistantConversationItem> {
    const supabase = getSupabaseClient();
    const title =
      options?.title?.trim().slice(0, 120) ||
      (options?.isDemo ? 'Consulta en Modo Demo' : 'Nueva consulta');

    const { data, error } = await supabase
      .from('conversations')
      .insert({
        organization_id: organizationId,
        created_by: userId,
        title,
        is_demo: Boolean(options?.isDemo),
        context_project_id: options?.contextProjectId ?? null,
      })
      .select('*')
      .single();

    if (error || !data) {
      throw mapAssistantError(error ?? { message: 'No se pudo crear la conversación.' });
    }

    return {
      id: data.id,
      organizationId: data.organization_id,
      createdBy: data.created_by,
      title: data.title,
      contextProjectId: data.context_project_id,
      isDemo: data.is_demo,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };
  },

  async deleteConversation(organizationId: string, conversationId: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('conversations')
      .delete()
      .eq('id', conversationId)
      .eq('organization_id', organizationId);

    if (error) {
      throw mapAssistantError(error);
    }
  },

  async listMessages(
    organizationId: string,
    conversationId: string,
  ): Promise<AssistantMessageItem[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('organization_id', organizationId)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (error) {
      throw mapAssistantError(error);
    }

    return (data ?? []).map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      conversationId: row.conversation_id,
      senderType: row.sender_type,
      senderUserId: row.sender_user_id,
      content: row.content,
      structuredResponse: parseStructuredResponse(row.structured_response),
      citations: Array.isArray(row.citations)
        ? (row.citations as unknown as AssistantCitation[])
        : [],
      engineUsed: row.engine_used,
      createdAt: row.created_at,
    }));
  },

  async sendMessage(input: SendAssistantQueryInput): Promise<AssistantMessageItem> {
    const cleanQuery = input.query.trim();
    if (!cleanQuery) {
      throw new AppError('VALIDATION_ERROR', 'Escribe una consulta antes de enviar.');
    }

    const supabase = getSupabaseClient();

    // 1. Persist user message
    const { error: userMsgErr } = await supabase.from('messages').insert({
      organization_id: input.organizationId,
      conversation_id: input.conversationId,
      sender_type: 'user',
      sender_user_id: input.userId,
      content: cleanQuery,
      citations: [],
    });

    if (userMsgErr) {
      throw mapAssistantError(userMsgErr);
    }

    // 2. Execute grounded retrieval OR explicitly separated Demo Sandbox
    let structured: StructuredAssistantResponse;
    if (input.mode === 'demo') {
      structured = queryDemoSandboxMemory(cleanQuery);
    } else {
      // Carry light context terms from the immediately preceding user message for follow-ups
      const lastUserQuery = input.previousUserQueries?.slice(-1)[0];
      const contextTerms =
        lastUserQuery && cleanQuery.length < 48 ? extractSearchTerms(lastUserQuery).slice(0, 3) : [];

      const [evidence, workspaceCatalog] = await Promise.all([
        knowledgeRetrievalService.retrieveOrganizationEvidence(
          input.organizationId,
          cleanQuery,
          contextTerms,
        ),
        assistantActionsService.loadWorkspaceCatalog(input.organizationId),
      ]);
      const deterministic = buildGroundedResponse(cleanQuery, evidence);

      // Send FULL retrieved evidence + real workspace catalog & counts to Gemini
      const richEvidence = buildRichEvidenceForAI(evidence);
      const aiSynthesized = await aiService.synthesizeGroundedAnswer({
        organizationId: input.organizationId,
        organizationName: input.organizationName ?? 'Organización',
        query: cleanQuery,
        evidence: richEvidence,
        conversationHistory: input.conversationHistory ?? [],
        organizationContext: {
          totalIndexedDocuments: evidence.totalIndexedDocuments,
          totalProjects: evidence.totalProjects ?? evidence.projects.length,
          totalDecisions: evidence.totalDecisions ?? evidence.decisions.length,
          totalProcesses: evidence.totalProcesses ?? evidence.processes.length,
        },
        workspaceCatalog,
      });

      if (aiSynthesized) {
        // Execute authorized operational actions directly under caller's RLS & RBAC
        const executedActions =
          aiSynthesized.actions && aiSynthesized.actions.length > 0
            ? await assistantActionsService.executeProposedActions({
                organizationId: input.organizationId,
                userId: input.userId,
                userRole: input.userRole ?? null,
                actions: aiSynthesized.actions,
              })
            : [];

        const searchLabel = evidence.semanticSearchUsed
          ? 'Búsqueda semántica pgvector + FTS'
          : 'Búsqueda FTS';
        structured = {
          summary: aiSynthesized.summary,
          sourcedClaims: aiSynthesized.sourcedClaims,
          inferences: aiSynthesized.inferences,
          missingInformation: aiSynthesized.missingInformation,
          citations: deterministic.citations,
          engineUsed: evidence.myceliumUsed ? 'gemini_rag_mycelium' : 'gemini_rag',
          aiModel: aiSynthesized.model,
          isDemoData: false,
          myceliumStatusNote: `${searchLabel} · ${evidence.myceliumNote}`,
          executedActions: executedActions.length > 0 ? executedActions : undefined,
          report: aiSynthesized.report,
        };
      } else {
        structured = deterministic;
      }
    }

    // 3. Persist grounded assistant response with full citations
    const { data: assistantRow, error: assistantMsgErr } = await supabase
      .from('messages')
      .insert({
        organization_id: input.organizationId,
        conversation_id: input.conversationId,
        sender_type: 'assistant',
        sender_user_id: null,
        content: structured.summary,
        structured_response: structured as unknown as Json,
        citations: structured.citations as unknown as Json,
        engine_used: structured.engineUsed,
      })
      .select('*')
      .single();

    if (assistantMsgErr || !assistantRow) {
      throw mapAssistantError(
        assistantMsgErr ?? { message: 'No se pudo guardar la respuesta del asistente.' },
      );
    }

    // 4. Update conversation title on first exchange and bump updated_at
    const shouldRetitle = (input.previousUserQueries?.length ?? 0) === 0;
    await supabase
      .from('conversations')
      .update({
        ...(shouldRetitle
          ? {
              title: `${input.mode === 'demo' ? '[DEMO] ' : ''}${cleanQuery.slice(0, 80)}`,
            }
          : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.conversationId)
      .eq('organization_id', input.organizationId);

    if (input.mode === 'real') {
      await supabase.from('activity_logs').insert({
        organization_id: input.organizationId,
        actor_id: input.userId,
        action: 'assistant.queried',
        entity_type: 'conversation',
        entity_id: input.conversationId,
        metadata: {
          citations_count: structured.citations.length,
          engine: structured.engineUsed,
          executed_actions_count:
            structured.executedActions?.filter((a) => a.status === 'executed').length ?? 0,
          has_report: Boolean(structured.report),
        },
      });
    }

    return {
      id: assistantRow.id,
      organizationId: assistantRow.organization_id,
      conversationId: assistantRow.conversation_id,
      senderType: assistantRow.sender_type,
      senderUserId: assistantRow.sender_user_id,
      content: assistantRow.content,
      structuredResponse: parseStructuredResponse(assistantRow.structured_response),
      citations: structured.citations,
      engineUsed: assistantRow.engine_used,
      createdAt: assistantRow.created_at,
    };
  },
};
