import { getSupabaseClient } from '@/integrations/supabase/client';
import type { ProcessStatus } from '@/types/domain';
import { AppError } from '@/utils/errors';
import type { LinkedDocumentSummary } from './project.service';

export interface ProcessDetailItem {
  id: string;
  organizationId: string;
  title: string;
  category: string;
  summary: string;
  steps: string[];
  ownerId: string | null;
  ownerName: string | null;
  status: ProcessStatus;
  version: number;
  linkedDocuments: LinkedDocumentSummary[];
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveProcessInput {
  organizationId: string;
  actorId: string;
  title: string;
  category: string;
  summary: string;
  steps: string[];
  ownerId?: string | null;
  status: ProcessStatus;
  version: number;
  documentIds: string[];
}

function mapProcessError(error: { message?: string; code?: string }): AppError {
  if (error.code === '42501') {
    return new AppError('FORBIDDEN', 'No tienes permisos suficientes para modificar procesos.');
  }
  return new AppError(
    'UNEXPECTED_ERROR',
    error.message || 'No fue posible completar la operación sobre procesos.',
  );
}

async function syncProcessDocuments(
  organizationId: string,
  processId: string,
  actorId: string,
  documentIds: string[],
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error: deleteErr } = await supabase
    .from('process_documents')
    .delete()
    .eq('organization_id', organizationId)
    .eq('process_id', processId);

  if (deleteErr) throw mapProcessError(deleteErr);

  const uniqueIds = Array.from(new Set(documentIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const { error: insertErr } = await supabase.from('process_documents').insert(
    uniqueIds.map((docId) => ({
      organization_id: organizationId,
      process_id: processId,
      document_id: docId,
      linked_by: actorId,
    })),
  );

  if (insertErr) throw mapProcessError(insertErr);
}

export const processService = {
  async listProcesses(organizationId: string): Promise<ProcessDetailItem[]> {
    const supabase = getSupabaseClient();

    const [processesRes, linksRes] = await Promise.all([
      supabase
        .from('processes')
        .select('*')
        .eq('organization_id', organizationId)
        .order('updated_at', { ascending: false }),
      supabase
        .from('process_documents')
        .select('process_id, document_id')
        .eq('organization_id', organizationId),
    ]);

    if (processesRes.error) throw mapProcessError(processesRes.error);

    const processRows = processesRes.data ?? [];
    const linkRows = linksRes.data ?? [];

    const ownerIds = Array.from(
      new Set(processRows.map((p) => p.owner_id).filter((id): id is string => Boolean(id))),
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
    const docMap = new Map<string, LinkedDocumentSummary>(
      (docsRes.data ?? []).map((d) => [
        d.id,
        { id: d.id, title: d.title, fileName: d.file_name, storagePath: d.storage_path },
      ]),
    );

    const docsByProcess = new Map<string, LinkedDocumentSummary[]>();
    for (const link of linkRows) {
      const doc = docMap.get(link.document_id);
      if (!doc) continue;
      const list = docsByProcess.get(link.process_id) ?? [];
      list.push(doc);
      docsByProcess.set(link.process_id, list);
    }

    return processRows.map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      title: row.title,
      category: row.category,
      summary: row.summary,
      steps: Array.isArray(row.steps)
        ? row.steps.filter((s): s is string => typeof s === 'string')
        : [],
      ownerId: row.owner_id,
      ownerName: row.owner_id ? (ownerMap.get(row.owner_id) ?? null) : null,
      status: row.status,
      version: row.version,
      linkedDocuments: docsByProcess.get(row.id) ?? [],
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  },

  async createProcess(input: SaveProcessInput): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('processes')
      .insert({
        organization_id: input.organizationId,
        title: input.title.trim(),
        category: input.category.trim(),
        summary: input.summary.trim(),
        steps: input.steps,
        owner_id: input.ownerId || null,
        status: input.status,
        version: input.version,
        created_by: input.actorId,
      })
      .select('id')
      .single();

    if (error || !data) {
      throw mapProcessError(error ?? { message: 'No se pudo registrar el proceso.' });
    }

    await syncProcessDocuments(input.organizationId, data.id, input.actorId, input.documentIds);

    await supabase.from('activity_logs').insert({
      organization_id: input.organizationId,
      actor_id: input.actorId,
      action: 'process.created',
      entity_type: 'process',
      entity_id: data.id,
      metadata: { title: input.title.trim(), category: input.category.trim() },
    });

    return data.id;
  },

  async updateProcess(processId: string, input: SaveProcessInput): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('processes')
      .update({
        title: input.title.trim(),
        category: input.category.trim(),
        summary: input.summary.trim(),
        steps: input.steps,
        owner_id: input.ownerId || null,
        status: input.status,
        version: input.version,
      })
      .eq('id', processId)
      .eq('organization_id', input.organizationId);

    if (error) throw mapProcessError(error);

    await syncProcessDocuments(input.organizationId, processId, input.actorId, input.documentIds);

    await supabase.from('activity_logs').insert({
      organization_id: input.organizationId,
      actor_id: input.actorId,
      action: 'process.updated',
      entity_type: 'process',
      entity_id: processId,
      metadata: { title: input.title.trim(), version: input.version },
    });
  },

  async deleteProcess(
    organizationId: string,
    processId: string,
    title: string,
    actorId: string,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('processes')
      .delete()
      .eq('id', processId)
      .eq('organization_id', organizationId);

    if (error) throw mapProcessError(error);

    await supabase.from('activity_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'process.deleted',
      entity_type: 'process',
      entity_id: processId,
      metadata: { title },
    });
  },
};
