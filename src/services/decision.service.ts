import { getSupabaseClient } from '@/integrations/supabase/client';
import type { DecisionStatus } from '@/types/domain';
import { AppError } from '@/utils/errors';
import type { LinkedDocumentSummary } from './project.service';

export interface DecisionDetailItem {
  id: string;
  organizationId: string;
  projectId: string | null;
  projectName: string | null;
  title: string;
  description: string;
  decisionDate: string;
  ownerId: string | null;
  ownerName: string | null;
  rationale: string;
  expectedOutcome: string | null;
  status: DecisionStatus;
  linkedDocuments: LinkedDocumentSummary[];
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveDecisionInput {
  organizationId: string;
  actorId: string;
  projectId?: string | null;
  title: string;
  description: string;
  decisionDate: string;
  ownerId?: string | null;
  rationale: string;
  expectedOutcome?: string | null;
  status: DecisionStatus;
  documentIds: string[];
}

function mapDecisionError(error: { message?: string; code?: string }): AppError {
  if (error.code === '42501') {
    return new AppError('FORBIDDEN', 'No tienes permisos suficientes para modificar decisiones.');
  }
  return new AppError(
    'UNEXPECTED_ERROR',
    error.message || 'No fue posible completar la operación sobre decisiones.',
  );
}

async function syncDecisionDocuments(
  organizationId: string,
  decisionId: string,
  actorId: string,
  documentIds: string[],
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error: deleteErr } = await supabase
    .from('decision_documents')
    .delete()
    .eq('organization_id', organizationId)
    .eq('decision_id', decisionId);

  if (deleteErr) throw mapDecisionError(deleteErr);

  const uniqueIds = Array.from(new Set(documentIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const { error: insertErr } = await supabase.from('decision_documents').insert(
    uniqueIds.map((docId) => ({
      organization_id: organizationId,
      decision_id: decisionId,
      document_id: docId,
      linked_by: actorId,
    })),
  );

  if (insertErr) throw mapDecisionError(insertErr);
}

export const decisionService = {
  async listDecisions(organizationId: string): Promise<DecisionDetailItem[]> {
    const supabase = getSupabaseClient();

    const [decisionsRes, linksRes, projectsRes] = await Promise.all([
      supabase
        .from('decisions')
        .select('*')
        .eq('organization_id', organizationId)
        .order('decision_date', { ascending: false }),
      supabase
        .from('decision_documents')
        .select('decision_id, document_id')
        .eq('organization_id', organizationId),
      supabase.from('projects').select('id, name').eq('organization_id', organizationId),
    ]);

    if (decisionsRes.error) throw mapDecisionError(decisionsRes.error);

    const decisionRows = decisionsRes.data ?? [];
    const linkRows = linksRes.data ?? [];

    const ownerIds = Array.from(
      new Set(decisionRows.map((d) => d.owner_id).filter((id): id is string => Boolean(id))),
    );
    const docIds = Array.from(new Set(linkRows.map((l) => l.document_id)));

    const [profilesRes, docsRes] = await Promise.all([
      ownerIds.length > 0
        ? supabase.from('profiles').select('id, full_name, email').in('id', ownerIds)
        : Promise.resolve({ data: [] }),
      docIds.length > 0
        ? supabase
            .from('documents')
            .select('id, title, file_name, storage_path')
            .eq('organization_id', organizationId)
            .is('deleted_at', null)
            .in('id', docIds)
        : Promise.resolve({ data: [] }),
    ]);

    const ownerMap = new Map(
      (profilesRes.data ?? []).map((p) => [p.id, p.full_name?.trim() || p.email]),
    );
    const projectMap = new Map((projectsRes.data ?? []).map((p) => [p.id, p.name]));
    const docMap = new Map<string, LinkedDocumentSummary>(
      (docsRes.data ?? []).map((d) => [
        d.id,
        { id: d.id, title: d.title, fileName: d.file_name, storagePath: d.storage_path },
      ]),
    );

    const docsByDecision = new Map<string, LinkedDocumentSummary[]>();
    for (const link of linkRows) {
      const doc = docMap.get(link.document_id);
      if (!doc) continue;
      const list = docsByDecision.get(link.decision_id) ?? [];
      list.push(doc);
      docsByDecision.set(link.decision_id, list);
    }

    return decisionRows.map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      projectId: row.project_id,
      projectName: row.project_id ? (projectMap.get(row.project_id) ?? null) : null,
      title: row.title,
      description: row.description,
      decisionDate: row.decision_date,
      ownerId: row.owner_id,
      ownerName: row.owner_id ? (ownerMap.get(row.owner_id) ?? null) : null,
      rationale: row.rationale,
      expectedOutcome: row.expected_outcome,
      status: row.status,
      linkedDocuments: docsByDecision.get(row.id) ?? [],
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  },

  async createDecision(input: SaveDecisionInput): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('decisions')
      .insert({
        organization_id: input.organizationId,
        project_id: input.projectId || null,
        title: input.title.trim(),
        description: input.description.trim(),
        decision_date: input.decisionDate,
        owner_id: input.ownerId || null,
        rationale: input.rationale.trim(),
        expected_outcome: input.expectedOutcome?.trim() || null,
        status: input.status,
        created_by: input.actorId,
      })
      .select('id')
      .single();

    if (error || !data) {
      throw mapDecisionError(error ?? { message: 'No se pudo registrar la decisión.' });
    }

    await syncDecisionDocuments(input.organizationId, data.id, input.actorId, input.documentIds);

    await supabase.from('activity_logs').insert({
      organization_id: input.organizationId,
      actor_id: input.actorId,
      action: 'decision.created',
      entity_type: 'decision',
      entity_id: data.id,
      metadata: { title: input.title.trim(), decision_date: input.decisionDate },
    });

    return data.id;
  },

  async updateDecision(decisionId: string, input: SaveDecisionInput): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('decisions')
      .update({
        project_id: input.projectId || null,
        title: input.title.trim(),
        description: input.description.trim(),
        decision_date: input.decisionDate,
        owner_id: input.ownerId || null,
        rationale: input.rationale.trim(),
        expected_outcome: input.expectedOutcome?.trim() || null,
        status: input.status,
      })
      .eq('id', decisionId)
      .eq('organization_id', input.organizationId);

    if (error) throw mapDecisionError(error);

    await syncDecisionDocuments(input.organizationId, decisionId, input.actorId, input.documentIds);

    await supabase.from('activity_logs').insert({
      organization_id: input.organizationId,
      actor_id: input.actorId,
      action: 'decision.updated',
      entity_type: 'decision',
      entity_id: decisionId,
      metadata: { title: input.title.trim(), status: input.status },
    });
  },

  async deleteDecision(
    organizationId: string,
    decisionId: string,
    title: string,
    actorId: string,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('decisions')
      .delete()
      .eq('id', decisionId)
      .eq('organization_id', organizationId);

    if (error) throw mapDecisionError(error);

    await supabase.from('activity_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'decision.deleted',
      entity_type: 'decision',
      entity_id: decisionId,
      metadata: { title },
    });
  },
};
