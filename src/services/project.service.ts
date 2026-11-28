import { getSupabaseClient } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/database.types';
import type { ProjectStatus } from '@/types/domain';
import { AppError } from '@/utils/errors';

export type ProjectPriority = Database['public']['Enums']['project_priority'];

export interface LinkedDocumentSummary {
  id: string;
  title: string;
  fileName: string;
  storagePath: string;
}

export interface LinkedDecisionSummary {
  id: string;
  title: string;
  decisionDate: string;
  status: Database['public']['Enums']['decision_status'];
}

export interface ProjectDetailItem {
  id: string;
  organizationId: string;
  name: string;
  code: string | null;
  description: string | null;
  status: ProjectStatus;
  priority: ProjectPriority;
  ownerId: string | null;
  ownerName: string | null;
  startDate: string | null;
  targetDate: string | null;
  pendingItems: string[];
  linkedDocuments: LinkedDocumentSummary[];
  linkedDecisions: LinkedDecisionSummary[];
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SaveProjectInput {
  organizationId: string;
  actorId: string;
  name: string;
  code?: string | null;
  description?: string | null;
  status: ProjectStatus;
  priority: ProjectPriority;
  ownerId?: string | null;
  startDate?: string | null;
  targetDate?: string | null;
  pendingItems: string[];
  documentIds: string[];
}

function mapProjectError(error: { message?: string; code?: string }): AppError {
  if (error.code === '42501') {
    return new AppError('FORBIDDEN', 'No tienes permisos suficientes para modificar proyectos.');
  }
  if (error.code === '23514') {
    return new AppError(
      'VALIDATION_ERROR',
      'Verifica los datos del proyecto (la fecha objetivo no puede ser anterior a la fecha de inicio).',
    );
  }
  return new AppError(
    'UNEXPECTED_ERROR',
    error.message || 'No fue posible completar la operación sobre proyectos.',
  );
}

async function syncProjectDocuments(
  organizationId: string,
  projectId: string,
  actorId: string,
  documentIds: string[],
): Promise<void> {
  const supabase = getSupabaseClient();
  const { error: deleteErr } = await supabase
    .from('project_documents')
    .delete()
    .eq('organization_id', organizationId)
    .eq('project_id', projectId);

  if (deleteErr) throw mapProjectError(deleteErr);

  const uniqueIds = Array.from(new Set(documentIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  const { error: insertErr } = await supabase.from('project_documents').insert(
    uniqueIds.map((docId) => ({
      organization_id: organizationId,
      project_id: projectId,
      document_id: docId,
      linked_by: actorId,
    })),
  );

  if (insertErr) throw mapProjectError(insertErr);
}

export const projectService = {
  async listProjects(organizationId: string): Promise<ProjectDetailItem[]> {
    const supabase = getSupabaseClient();

    const [projectsRes, linksRes, decisionsRes] = await Promise.all([
      supabase
        .from('projects')
        .select('*')
        .eq('organization_id', organizationId)
        .order('updated_at', { ascending: false }),
      supabase
        .from('project_documents')
        .select('project_id, document_id')
        .eq('organization_id', organizationId),
      supabase
        .from('decisions')
        .select('id, project_id, title, decision_date, status')
        .eq('organization_id', organizationId)
        .not('project_id', 'is', null)
        .order('decision_date', { ascending: false }),
    ]);

    if (projectsRes.error) throw mapProjectError(projectsRes.error);

    const projectRows = projectsRes.data ?? [];
    const linkRows = linksRes.data ?? [];
    const decisionRows = decisionsRes.data ?? [];

    const ownerIds = Array.from(
      new Set(projectRows.map((p) => p.owner_id).filter((id): id is string => Boolean(id))),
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

    const docsByProject = new Map<string, LinkedDocumentSummary[]>();
    for (const link of linkRows) {
      const doc = docMap.get(link.document_id);
      if (!doc) continue;
      const list = docsByProject.get(link.project_id) ?? [];
      list.push(doc);
      docsByProject.set(link.project_id, list);
    }

    const decisionsByProject = new Map<string, LinkedDecisionSummary[]>();
    for (const dec of decisionRows) {
      if (!dec.project_id) continue;
      const list = decisionsByProject.get(dec.project_id) ?? [];
      list.push({
        id: dec.id,
        title: dec.title,
        decisionDate: dec.decision_date,
        status: dec.status,
      });
      decisionsByProject.set(dec.project_id, list);
    }

    return projectRows.map((row) => ({
      id: row.id,
      organizationId: row.organization_id,
      name: row.name,
      code: row.code,
      description: row.description,
      status: row.status,
      priority: row.priority,
      ownerId: row.owner_id,
      ownerName: row.owner_id ? (ownerMap.get(row.owner_id) ?? null) : null,
      startDate: row.start_date,
      targetDate: row.target_date,
      pendingItems: Array.isArray(row.pending_items)
        ? row.pending_items.filter((item): item is string => typeof item === 'string')
        : [],
      linkedDocuments: docsByProject.get(row.id) ?? [],
      linkedDecisions: decisionsByProject.get(row.id) ?? [],
      createdBy: row.created_by,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  },

  async createProject(input: SaveProjectInput): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('projects')
      .insert({
        organization_id: input.organizationId,
        name: input.name.trim(),
        code: input.code?.trim().toUpperCase() || null,
        description: input.description?.trim() || null,
        status: input.status,
        priority: input.priority,
        owner_id: input.ownerId || null,
        start_date: input.startDate || null,
        target_date: input.targetDate || null,
        pending_items: input.pendingItems,
        created_by: input.actorId,
      })
      .select('id')
      .single();

    if (error || !data) throw mapProjectError(error ?? { message: 'No se pudo crear el proyecto.' });

    await syncProjectDocuments(input.organizationId, data.id, input.actorId, input.documentIds);

    await supabase.from('activity_logs').insert({
      organization_id: input.organizationId,
      actor_id: input.actorId,
      action: 'project.created',
      entity_type: 'project',
      entity_id: data.id,
      metadata: { name: input.name.trim(), status: input.status },
    });

    return data.id;
  },

  async updateProject(projectId: string, input: SaveProjectInput): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('projects')
      .update({
        name: input.name.trim(),
        code: input.code?.trim().toUpperCase() || null,
        description: input.description?.trim() || null,
        status: input.status,
        priority: input.priority,
        owner_id: input.ownerId || null,
        start_date: input.startDate || null,
        target_date: input.targetDate || null,
        pending_items: input.pendingItems,
      })
      .eq('id', projectId)
      .eq('organization_id', input.organizationId);

    if (error) throw mapProjectError(error);

    await syncProjectDocuments(input.organizationId, projectId, input.actorId, input.documentIds);

    await supabase.from('activity_logs').insert({
      organization_id: input.organizationId,
      actor_id: input.actorId,
      action: 'project.updated',
      entity_type: 'project',
      entity_id: projectId,
      metadata: { name: input.name.trim(), status: input.status },
    });
  },

  async deleteProject(
    organizationId: string,
    projectId: string,
    projectName: string,
    actorId: string,
  ): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('projects')
      .delete()
      .eq('id', projectId)
      .eq('organization_id', organizationId);

    if (error) throw mapProjectError(error);

    await supabase.from('activity_logs').insert({
      organization_id: organizationId,
      actor_id: actorId,
      action: 'project.deleted',
      entity_type: 'project',
      entity_id: projectId,
      metadata: { name: projectName },
    });
  },
};
