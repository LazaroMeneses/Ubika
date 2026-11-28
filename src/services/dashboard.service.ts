import { getSupabaseClient } from '@/integrations/supabase/client';
import type {
  ConnectedSourceStatus,
  ConnectedSourceType,
  DecisionStatus,
  DocumentStatus,
  ProjectStatus,
} from '@/types/domain';
import { AppError } from '@/utils/errors';

export interface DashboardDocumentBreakdown {
  total: number;
  indexed: number;
  processing: number;
  uploaded: number;
  failed: number;
}

export interface DashboardSourceItem {
  id: string;
  name: string;
  sourceType: ConnectedSourceType;
  status: ConnectedSourceStatus;
  lastSyncedAt: string | null;
}

export interface DashboardConversationItem {
  id: string;
  title: string;
  isDemo: boolean;
  updatedAt: string;
}

export interface DashboardProjectItem {
  id: string;
  name: string;
  code: string | null;
  status: ProjectStatus;
  targetDate: string | null;
  updatedAt: string;
}

export interface DashboardDecisionItem {
  id: string;
  title: string;
  decisionDate: string;
  status: DecisionStatus;
}

export interface DashboardActivityItem {
  id: string;
  action: string;
  entityType: string;
  actorName: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DashboardSnapshot {
  documents: DashboardDocumentBreakdown;
  sources: DashboardSourceItem[];
  recentConversations: DashboardConversationItem[];
  totalConversations: number;
  activeProjects: DashboardProjectItem[];
  totalActiveProjects: number;
  totalProjects: number;
  recentDecisions: DashboardDecisionItem[];
  totalDecisions: number;
  totalProcesses: number;
  totalMembers: number;
  recentActivity: DashboardActivityItem[];
  fetchedAt: string;
}

export const dashboardService = {
  async getOrganizationSnapshot(organizationId: string): Promise<DashboardSnapshot> {
    const supabase = getSupabaseClient();

    const [
      docsRes,
      sourcesRes,
      convRecentRes,
      convCountRes,
      projectsRes,
      decisionsRecentRes,
      decisionsCountRes,
      processesCountRes,
      membersCountRes,
      activityRes,
    ] = await Promise.all([
      supabase
        .from('documents')
        .select('status')
        .eq('organization_id', organizationId)
        .is('deleted_at', null),
      supabase
        .from('connected_sources')
        .select('id, name, source_type, status, last_synced_at')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: true }),
      supabase
        .from('conversations')
        .select('id, title, is_demo, updated_at')
        .eq('organization_id', organizationId)
        .order('updated_at', { ascending: false })
        .limit(5),
      supabase
        .from('conversations')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId),
      supabase
        .from('projects')
        .select('id, name, code, status, target_date, updated_at')
        .eq('organization_id', organizationId)
        .order('updated_at', { ascending: false }),
      supabase
        .from('decisions')
        .select('id, title, decision_date, status')
        .eq('organization_id', organizationId)
        .order('decision_date', { ascending: false })
        .limit(5),
      supabase
        .from('decisions')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId),
      supabase
        .from('processes')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId),
      supabase
        .from('organization_members')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId),
      supabase
        .from('activity_logs')
        .select('id, actor_id, action, entity_type, metadata, created_at')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false })
        .limit(8),
    ]);

    const firstError =
      docsRes.error ??
      sourcesRes.error ??
      convRecentRes.error ??
      convCountRes.error ??
      projectsRes.error ??
      decisionsRecentRes.error ??
      decisionsCountRes.error ??
      processesCountRes.error ??
      membersCountRes.error ??
      activityRes.error;

    if (firstError) {
      throw new AppError(
        'NETWORK_ERROR',
        firstError.message || 'No fue posible consultar los indicadores del dashboard.',
      );
    }

    const docBreakdown: DashboardDocumentBreakdown = {
      total: 0,
      indexed: 0,
      processing: 0,
      uploaded: 0,
      failed: 0,
    };

    for (const row of docsRes.data ?? []) {
      docBreakdown.total += 1;
      const status = row.status as DocumentStatus;
      if (status === 'indexed') docBreakdown.indexed += 1;
      else if (status === 'processing') docBreakdown.processing += 1;
      else if (status === 'uploaded') docBreakdown.uploaded += 1;
      else if (status === 'failed') docBreakdown.failed += 1;
    }

    const allProjects = projectsRes.data ?? [];
    const activeProjectRows = allProjects.filter(
      (p) => p.status === 'active' || p.status === 'at_risk' || p.status === 'planning',
    );

    const activityRows = activityRes.data ?? [];
    const actorIds = Array.from(
      new Set(activityRows.map((a) => a.actor_id).filter((id): id is string => Boolean(id))),
    );

    const actorNames = new Map<string, string>();
    if (actorIds.length > 0) {
      const { data: profilesData } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', actorIds);

      for (const p of profilesData ?? []) {
        actorNames.set(p.id, p.full_name?.trim() || p.email);
      }
    }

    return {
      documents: docBreakdown,
      sources: (sourcesRes.data ?? []).map((s) => ({
        id: s.id,
        name: s.name,
        sourceType: s.source_type,
        status: s.status,
        lastSyncedAt: s.last_synced_at,
      })),
      recentConversations: (convRecentRes.data ?? []).map((c) => ({
        id: c.id,
        title: c.title,
        isDemo: c.is_demo,
        updatedAt: c.updated_at,
      })),
      totalConversations: convCountRes.count ?? 0,
      activeProjects: activeProjectRows.slice(0, 5).map((p) => ({
        id: p.id,
        name: p.name,
        code: p.code,
        status: p.status,
        targetDate: p.target_date,
        updatedAt: p.updated_at,
      })),
      totalActiveProjects: activeProjectRows.length,
      totalProjects: allProjects.length,
      recentDecisions: (decisionsRecentRes.data ?? []).map((d) => ({
        id: d.id,
        title: d.title,
        decisionDate: d.decision_date,
        status: d.status,
      })),
      totalDecisions: decisionsCountRes.count ?? 0,
      totalProcesses: processesCountRes.count ?? 0,
      totalMembers: membersCountRes.count ?? 0,
      recentActivity: activityRows.map((item) => ({
        id: item.id,
        action: item.action,
        entityType: item.entity_type,
        actorName: (item.actor_id && actorNames.get(item.actor_id)) || 'Sistema',
        metadata:
          item.metadata && typeof item.metadata === 'object' && !Array.isArray(item.metadata)
            ? (item.metadata as Record<string, unknown>)
            : {},
        createdAt: item.created_at,
      })),
      fetchedAt: new Date().toISOString(),
    };
  },
};
