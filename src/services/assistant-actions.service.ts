import type {
  AssistantActionType,
  AssistantExecutiveReport,
  ProposedAssistantActionPayload,
  WorkspaceCatalogSnapshot,
} from '@/services/ai.service';
import { decisionService } from '@/services/decision.service';
import { documentService } from '@/services/document.service';
import { processService } from '@/services/process.service';
import { projectService, type ProjectPriority } from '@/services/project.service';
import { userService } from '@/services/user.service';
import type {
  DecisionStatus,
  OrganizationRole,
  ProcessStatus,
  ProjectStatus,
} from '@/types/domain';
import { toAppError } from '@/utils/errors';
import { canManageOrganization, canWriteWorkspaceContent } from '@/utils/format';

export interface ExecutedAssistantAction {
  id: string;
  type: AssistantActionType;
  status: 'executed' | 'pending_confirmation' | 'blocked' | 'failed' | 'cancelled';
  entityLabel: string;
  entityId?: string;
  modulePath: '/projects' | '/decisions' | '/processes';
  summary: string;
  error?: string;
}

const VALID_PROJECT_STATUSES = new Set<ProjectStatus>([
  'planning',
  'active',
  'at_risk',
  'on_hold',
  'completed',
  'archived',
]);
const VALID_PROJECT_PRIORITIES = new Set<ProjectPriority>(['low', 'medium', 'high', 'critical']);
const VALID_DECISION_STATUSES = new Set<DecisionStatus>([
  'proposed',
  'approved',
  'superseded',
  'reverted',
]);
const VALID_PROCESS_STATUSES = new Set<ProcessStatus>(['draft', 'active', 'deprecated']);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeIsoDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return ISO_DATE_RE.test(trimmed) ? trimmed : null;
}

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function resolveModulePath(type: AssistantActionType): '/projects' | '/decisions' | '/processes' {
  if (type.endsWith('_project')) return '/projects';
  if (type.endsWith('_decision')) return '/decisions';
  return '/processes';
}

function mergePendingItems(
  current: string[],
  action: ProposedAssistantActionPayload,
): string[] {
  let next = action.pendingItems ? [...action.pendingItems] : [...current];

  if (action.removePendingItems && action.removePendingItems.length > 0) {
    const removals = action.removePendingItems.map((r) => r.trim().toLowerCase());
    next = next.filter((existing) => {
      const low = existing.trim().toLowerCase();
      return !removals.some((rem) => low === rem || low.includes(rem));
    });
  }

  if (action.addPendingItems && action.addPendingItems.length > 0) {
    const existingSet = new Set(next.map((item) => item.trim().toLowerCase()));
    for (const candidate of action.addPendingItems) {
      const clean = candidate.trim();
      if (clean && !existingSet.has(clean.toLowerCase())) {
        existingSet.add(clean.toLowerCase());
        next.push(clean);
      }
    }
  }

  return next.slice(0, 30);
}

function mergeProcessSteps(
  current: string[],
  action: ProposedAssistantActionPayload,
): string[] {
  const next = action.steps && action.steps.length > 0 ? [...action.steps] : [...current];
  if (action.addSteps && action.addSteps.length > 0) {
    for (const step of action.addSteps) {
      const clean = step.trim();
      if (clean) next.push(clean);
    }
  }
  return next.slice(0, 40);
}

function findUniqueByIdOrLabel<T>(
  items: T[],
  targetId: string | undefined,
  targetLabel: string | undefined,
  getId: (item: T) => string,
  getLabel: (item: T) => string,
): T | undefined {
  if (targetId) {
    const byId = items.find((item) => getId(item) === targetId);
    if (byId) return byId;
  }
  if (targetLabel) {
    const normalized = targetLabel.trim().toLowerCase();
    const matches = items.filter((item) => getLabel(item).trim().toLowerCase() === normalized);
    if (matches.length === 1) return matches[0];
  }
  return undefined;
}

function makeActionId(type: AssistantActionType, index: number): string {
  return `${type}-${Date.now()}-${index}`;
}

export function slugifyReportFilename(title: string): string {
  const base = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${base || 'reporte-ubika'}-${todayIsoDate()}.md`;
}

export const assistantActionsService = {
  async loadWorkspaceCatalog(organizationId: string): Promise<WorkspaceCatalogSnapshot> {
    const [projects, processes, decisions, members] = await Promise.all([
      projectService.listProjects(organizationId).catch(() => []),
      processService.listProcesses(organizationId).catch(() => []),
      decisionService.listDecisions(organizationId).catch(() => []),
      userService.listOrganizationMembers(organizationId).catch(() => []),
    ]);

    return {
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        code: p.code,
        status: p.status,
        priority: p.priority,
        targetDate: p.targetDate,
        ownerName: p.ownerName,
        pendingItems: p.pendingItems,
      })),
      processes: processes.map((pr) => ({
        id: pr.id,
        title: pr.title,
        category: pr.category,
        status: pr.status,
        version: pr.version,
        stepsCount: pr.steps.length,
      })),
      decisions: decisions.map((d) => ({
        id: d.id,
        title: d.title,
        status: d.status,
        decisionDate: d.decisionDate,
        projectName: d.projectName,
      })),
      members: members.map((m) => ({
        userId: m.userId,
        fullName: m.fullName,
        email: m.email,
        role: m.role,
      })),
    };
  },

  async executeProposedActions(params: {
    organizationId: string;
    userId: string;
    userRole: OrganizationRole | null;
    actions: ProposedAssistantActionPayload[];
  }): Promise<ExecutedAssistantAction[]> {
    const { organizationId, userId, userRole, actions } = params;
    if (actions.length === 0) return [];

    const canWrite = canWriteWorkspaceContent(userRole);
    const canDelete = canManageOrganization(userRole);
    const results: ExecutedAssistantAction[] = [];

    // Lazy-load full records only if caller has permission and an update/delete needs them
    const needsProjects =
      (canWrite || canDelete) &&
      actions.some((a) => a.type === 'update_project' || a.type === 'delete_project');
    const needsDecisions =
      (canWrite || canDelete) &&
      actions.some((a) => a.type === 'update_decision' || a.type === 'delete_decision');
    const needsProcesses =
      (canWrite || canDelete) &&
      actions.some((a) => a.type === 'update_process' || a.type === 'delete_process');

    const [existingProjects, existingDecisions, existingProcesses] = await Promise.all([
      needsProjects ? projectService.listProjects(organizationId) : Promise.resolve([]),
      needsDecisions ? decisionService.listDecisions(organizationId) : Promise.resolve([]),
      needsProcesses ? processService.listProcesses(organizationId) : Promise.resolve([]),
    ]);

    for (let i = 0; i < actions.length; i += 1) {
      const action = actions[i]!;
      const modulePath = resolveModulePath(action.type);
      const actionId = makeActionId(action.type, i);

      // Destructive actions ALWAYS require explicit user click confirmation (and owner/admin role)
      if (
        action.type === 'delete_project' ||
        action.type === 'delete_decision' ||
        action.type === 'delete_process'
      ) {
        if (!canDelete) {
          results.push({
            id: actionId,
            type: action.type,
            status: 'blocked',
            entityLabel: action.targetLabel || 'Registro',
            entityId: action.targetId,
            modulePath,
            summary: 'Solo usuarios con rol Owner o Admin pueden eliminar registros.',
          });
          continue;
        }

        const matchedEntity =
          action.type === 'delete_project'
            ? findUniqueByIdOrLabel(
                existingProjects,
                action.targetId,
                action.targetLabel,
                (p) => p.id,
                (p) => p.name,
              )
            : action.type === 'delete_decision'
              ? findUniqueByIdOrLabel(
                  existingDecisions,
                  action.targetId,
                  action.targetLabel,
                  (d) => d.id,
                  (d) => d.title,
                )
              : findUniqueByIdOrLabel(
                  existingProcesses,
                  action.targetId,
                  action.targetLabel,
                  (p) => p.id,
                  (p) => p.title,
                );

        if (!matchedEntity) {
          results.push({
            id: actionId,
            type: action.type,
            status: 'failed',
            entityLabel: action.targetLabel || 'Registro no encontrado',
            modulePath,
            summary: 'No se encontró el registro exacto en la organización para eliminar.',
          });
          continue;
        }

        const label =
          'name' in matchedEntity ? matchedEntity.name : matchedEntity.title;

        results.push({
          id: actionId,
          type: action.type,
          status: 'pending_confirmation',
          entityLabel: label,
          entityId: matchedEntity.id,
          modulePath,
          summary: `Confirmación requerida antes de eliminar "${label}".`,
        });
        continue;
      }

      // Non-destructive write actions require write permission (owner / admin / member)
      if (!canWrite) {
        results.push({
          id: actionId,
          type: action.type,
          status: 'blocked',
          entityLabel: action.name || action.title || action.targetLabel || 'Acción',
          modulePath,
          summary: 'Tu rol actual (Lector) es de solo lectura y no permite modificar registros.',
        });
        continue;
      }

      try {
        if (action.type === 'create_project') {
          const name = action.name?.trim() || action.title?.trim();
          if (!name || name.length < 2) {
            throw new Error('Se requiere un nombre válido para crear el proyecto.');
          }
          const status =
            action.status && VALID_PROJECT_STATUSES.has(action.status as ProjectStatus)
              ? (action.status as ProjectStatus)
              : 'active';
          const priority =
            action.priority && VALID_PROJECT_PRIORITIES.has(action.priority as ProjectPriority)
              ? (action.priority as ProjectPriority)
              : 'medium';

          const newId = await projectService.createProject({
            organizationId,
            actorId: userId,
            name,
            code: action.code?.trim().toUpperCase() || null,
            description: action.description?.trim() || null,
            status,
            priority,
            ownerId: action.ownerId || userId,
            startDate: sanitizeIsoDate(action.startDate),
            targetDate: sanitizeIsoDate(action.targetDate),
            pendingItems: action.pendingItems ?? action.addPendingItems ?? [],
            documentIds: [],
          });

          results.push({
            id: actionId,
            type: action.type,
            status: 'executed',
            entityLabel: name,
            entityId: newId,
            modulePath: '/projects',
            summary: `Proyecto creado${action.targetDate ? ` · Meta ${action.targetDate}` : ''}${
              (action.pendingItems?.length ?? action.addPendingItems?.length ?? 0) > 0
                ? ` · ${(action.pendingItems ?? action.addPendingItems ?? []).length} pendientes`
                : ''
            }.`,
          });
          continue;
        }

        if (action.type === 'update_project') {
          const target = findUniqueByIdOrLabel(
            existingProjects,
            action.targetId,
            action.targetLabel,
            (p) => p.id,
            (p) => p.name,
          );

          if (!target) {
            throw new Error(
              `No se encontró el proyecto "${action.targetLabel ?? action.targetId ?? ''}".`,
            );
          }

          const nextName = action.name?.trim() || target.name;
          const nextStatus =
            action.status && VALID_PROJECT_STATUSES.has(action.status as ProjectStatus)
              ? (action.status as ProjectStatus)
              : target.status;
          const nextPriority =
            action.priority && VALID_PROJECT_PRIORITIES.has(action.priority as ProjectPriority)
              ? (action.priority as ProjectPriority)
              : target.priority;
          const nextPending = mergePendingItems(target.pendingItems, action);

          await projectService.updateProject(target.id, {
            organizationId,
            actorId: userId,
            name: nextName,
            code: action.code !== undefined ? action.code.trim().toUpperCase() || null : target.code,
            description: action.description !== undefined ? action.description.trim() : target.description,
            status: nextStatus,
            priority: nextPriority,
            ownerId: action.ownerId !== undefined ? action.ownerId || null : target.ownerId,
            startDate:
              action.startDate !== undefined ? sanitizeIsoDate(action.startDate) : target.startDate,
            targetDate:
              action.targetDate !== undefined
                ? sanitizeIsoDate(action.targetDate)
                : target.targetDate,
            pendingItems: nextPending,
            documentIds: target.linkedDocuments.map((d) => d.id),
          });

          const changes: string[] = [];
          if (nextStatus !== target.status) changes.push(`Estado actualizado`);
          if (action.targetDate && action.targetDate !== target.targetDate) {
            changes.push(`Meta ${action.targetDate}`);
          }
          if (action.addPendingItems?.length) {
            changes.push(`+${action.addPendingItems.length} pendiente(s)`);
          }
          if (action.removePendingItems?.length) {
            changes.push(`-${action.removePendingItems.length} pendiente(s)`);
          }
          if (action.pendingItems) {
            changes.push(`${nextPending.length} pendiente(s)`);
          }

          results.push({
            id: actionId,
            type: action.type,
            status: 'executed',
            entityLabel: nextName,
            entityId: target.id,
            modulePath: '/projects',
            summary:
              changes.length > 0
                ? `Proyecto actualizado (${changes.join(' · ')}).`
                : 'Proyecto actualizado correctamente.',
          });
          continue;
        }

        if (action.type === 'create_decision') {
          const title = action.title?.trim() || action.name?.trim();
          const description = action.description?.trim() || action.summary?.trim();
          const rationale =
            action.rationale?.trim() || 'Decisión registrada desde UBIKA Assistant.';
          if (!title || !description) {
            throw new Error('Se requiere título y descripción para registrar una decisión.');
          }
          const status =
            action.status && VALID_DECISION_STATUSES.has(action.status as DecisionStatus)
              ? (action.status as DecisionStatus)
              : 'approved';

          const newId = await decisionService.createDecision({
            organizationId,
            actorId: userId,
            projectId: action.projectId || null,
            title,
            description,
            decisionDate: sanitizeIsoDate(action.decisionDate) ?? todayIsoDate(),
            ownerId: action.ownerId || userId,
            rationale,
            expectedOutcome: action.expectedOutcome?.trim() || null,
            status,
            documentIds: [],
          });

          results.push({
            id: actionId,
            type: action.type,
            status: 'executed',
            entityLabel: title,
            entityId: newId,
            modulePath: '/decisions',
            summary: 'Decisión registrada en el historial de la organización.',
          });
          continue;
        }

        if (action.type === 'update_decision') {
          const target = findUniqueByIdOrLabel(
            existingDecisions,
            action.targetId,
            action.targetLabel,
            (d) => d.id,
            (d) => d.title,
          );
          if (!target) {
            throw new Error(`No se encontró la decisión "${action.targetLabel ?? ''}".`);
          }
          const nextTitle = action.title?.trim() || target.title;
          const nextStatus =
            action.status && VALID_DECISION_STATUSES.has(action.status as DecisionStatus)
              ? (action.status as DecisionStatus)
              : target.status;

          await decisionService.updateDecision(target.id, {
            organizationId,
            actorId: userId,
            projectId: action.projectId !== undefined ? action.projectId || null : target.projectId,
            title: nextTitle,
            description: action.description?.trim() || target.description,
            decisionDate: sanitizeIsoDate(action.decisionDate) ?? target.decisionDate,
            ownerId: action.ownerId !== undefined ? action.ownerId || null : target.ownerId,
            rationale: action.rationale?.trim() || target.rationale,
            expectedOutcome:
              action.expectedOutcome !== undefined
                ? action.expectedOutcome.trim() || null
                : target.expectedOutcome,
            status: nextStatus,
            documentIds: target.linkedDocuments.map((d) => d.id),
          });

          results.push({
            id: actionId,
            type: action.type,
            status: 'executed',
            entityLabel: nextTitle,
            entityId: target.id,
            modulePath: '/decisions',
            summary: 'Decisión actualizada correctamente.',
          });
          continue;
        }

        if (action.type === 'create_process') {
          const title = action.title?.trim() || action.name?.trim();
          const summary = action.summary?.trim() || action.description?.trim();
          const steps = (action.steps ?? action.addSteps ?? []).filter((s) => s.trim().length > 0);
          if (!title || !summary || steps.length === 0) {
            throw new Error('Se requiere título, resumen y al menos un paso para crear un proceso.');
          }
          const status =
            action.status && VALID_PROCESS_STATUSES.has(action.status as ProcessStatus)
              ? (action.status as ProcessStatus)
              : 'active';

          const newId = await processService.createProcess({
            organizationId,
            actorId: userId,
            title,
            category: action.category?.trim() || 'Operaciones',
            summary,
            steps,
            ownerId: action.ownerId || userId,
            status,
            version: action.version && action.version >= 1 ? action.version : 1,
            documentIds: [],
          });

          results.push({
            id: actionId,
            type: action.type,
            status: 'executed',
            entityLabel: title,
            entityId: newId,
            modulePath: '/processes',
            summary: `Proceso publicado (${steps.length} pasos).`,
          });
          continue;
        }

        if (action.type === 'update_process') {
          const target = findUniqueByIdOrLabel(
            existingProcesses,
            action.targetId,
            action.targetLabel,
            (p) => p.id,
            (p) => p.title,
          );
          if (!target) {
            throw new Error(`No se encontró el proceso "${action.targetLabel ?? ''}".`);
          }
          const nextTitle = action.title?.trim() || target.title;
          const nextStatus =
            action.status && VALID_PROCESS_STATUSES.has(action.status as ProcessStatus)
              ? (action.status as ProcessStatus)
              : target.status;
          const nextSteps = mergeProcessSteps(target.steps, action);

          await processService.updateProcess(target.id, {
            organizationId,
            actorId: userId,
            title: nextTitle,
            category: action.category?.trim() || target.category,
            summary: action.summary?.trim() || action.description?.trim() || target.summary,
            steps: nextSteps,
            ownerId: action.ownerId !== undefined ? action.ownerId || null : target.ownerId,
            status: nextStatus,
            version:
              action.version && action.version >= 1 ? action.version : target.version + 1,
            documentIds: target.linkedDocuments.map((d) => d.id),
          });

          results.push({
            id: actionId,
            type: action.type,
            status: 'executed',
            entityLabel: nextTitle,
            entityId: target.id,
            modulePath: '/processes',
            summary: `Proceso actualizado (${nextSteps.length} pasos).`,
          });
        }
      } catch (err) {
        results.push({
          id: actionId,
          type: action.type,
          status: 'failed',
          entityLabel: action.name || action.title || action.targetLabel || 'Operación',
          entityId: action.targetId,
          modulePath,
          summary: 'No se pudo completar esta acción.',
          error: toAppError(err).message,
        });
      }
    }

    return results;
  },

  async executeConfirmedDeletion(params: {
    organizationId: string;
    userId: string;
    userRole: OrganizationRole | null;
    action: ExecutedAssistantAction;
  }): Promise<void> {
    if (!canManageOrganization(params.userRole)) {
      throw new Error('Solo usuarios con rol Owner o Admin pueden eliminar registros.');
    }
    if (!params.action.entityId) {
      throw new Error('Falta el identificador del registro a eliminar.');
    }

    if (params.action.type === 'delete_project') {
      await projectService.deleteProject(
        params.organizationId,
        params.action.entityId,
        params.action.entityLabel,
        params.userId,
      );
      return;
    }

    if (params.action.type === 'delete_decision') {
      await decisionService.deleteDecision(
        params.organizationId,
        params.action.entityId,
        params.action.entityLabel,
        params.userId,
      );
      return;
    }

    if (params.action.type === 'delete_process') {
      await processService.deleteProcess(
        params.organizationId,
        params.action.entityId,
        params.action.entityLabel,
        params.userId,
      );
    }
  },

  async saveReportToMemory(params: {
    organizationId: string;
    userId: string;
    report: AssistantExecutiveReport;
  }): Promise<{ documentId: string; chunkCount: number }> {
    const fileName = slugifyReportFilename(params.report.title);
    const file = new File([params.report.markdown], fileName, {
      type: 'text/markdown;charset=utf-8',
    });

    const result = await documentService.uploadAndProcessDocument({
      organizationId: params.organizationId,
      userId: params.userId,
      file,
      title: params.report.title,
      category: params.report.category || 'Dirección',
      tags: ['reporte', 'ubika-assistant'],
      sourceId: null,
    });

    return { documentId: result.documentId, chunkCount: result.chunkCount };
  },
};
