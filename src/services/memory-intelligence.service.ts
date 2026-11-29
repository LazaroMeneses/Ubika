import type { DecisionDetailItem } from './decision.service';
import type { OrganizationDocumentItem } from './document.service';
import type { ProcessDetailItem } from './process.service';
import type { ProjectDetailItem } from './project.service';

export type MemoryEntityKind = 'document' | 'project' | 'decision' | 'process';

export interface MemoryGraphNode {
  id: string;
  entityId: string;
  kind: MemoryEntityKind;
  label: string;
  subtitle: string;
  statusLabel: string;
  isAlert: boolean;
  degree: number;
  x: number;
  y: number;
  modulePath: '/memory' | '/projects' | '/decisions' | '/processes';
  summary: string;
}

export interface MemoryGraphEdge {
  id: string;
  source: string;
  target: string;
  relationLabel: string;
}

export interface MemoryGraphModel {
  nodes: MemoryGraphNode[];
  edges: MemoryGraphEdge[];
  counts: {
    documents: number;
    projects: number;
    decisions: number;
    processes: number;
    edges: number;
    isolatedNodes: number;
  };
}

export type MemoryGapSeverity = 'critical' | 'warning' | 'info';

export interface MemoryGapFinding {
  id: string;
  severity: MemoryGapSeverity;
  title: string;
  description: string;
  affectedCount: number;
  modulePath: '/memory' | '/projects' | '/decisions' | '/processes';
  copilotPrompt: string;
}

export interface MemoryHealthReport {
  score: number;
  totalEntities: number;
  connectedRatio: number;
  findings: MemoryGapFinding[];
}

export interface WorkspaceMemoryInput {
  documents: OrganizationDocumentItem[];
  projects: ProjectDetailItem[];
  decisions: DecisionDetailItem[];
  processes: ProcessDetailItem[];
}

const PROJECT_STATUS_ES: Record<string, string> = {
  planning: 'Planificación',
  active: 'Activo',
  at_risk: 'En riesgo',
  on_hold: 'En pausa',
  completed: 'Completado',
  archived: 'Archivado',
};

const DECISION_STATUS_ES: Record<string, string> = {
  proposed: 'Propuesta',
  approved: 'Aprobada',
  superseded: 'Reemplazada',
  reverted: 'Revertida',
};

const PROCESS_STATUS_ES: Record<string, string> = {
  draft: 'Borrador',
  active: 'Activo',
  deprecated: 'Obsoleto',
};

const DOC_STATUS_ES: Record<string, string> = {
  indexed: 'Indexado',
  processing: 'Procesando',
  uploaded: 'Subido',
  failed: 'Fallido',
};

/**
 * Builds a deterministic, collision-free radial constellation graph of the
 * organization's connected memory (Documents ↔ Projects ↔ Decisions ↔ Processes)
 * in a virtual 1000x680 coordinate space.
 */
export function buildMemoryGraphModel(input: WorkspaceMemoryInput): MemoryGraphModel {
  const rawNodes: Omit<MemoryGraphNode, 'degree' | 'x' | 'y'>[] = [];
  const nodeKeySet = new Set<string>();

  for (const doc of input.documents) {
    const id = `document:${doc.id}`;
    nodeKeySet.add(id);
    rawNodes.push({
      id,
      entityId: doc.id,
      kind: 'document',
      label: doc.title,
      subtitle: `${doc.category ?? 'General'} · ${doc.chunkCount} fragmentos`,
      statusLabel: DOC_STATUS_ES[doc.status] ?? doc.status,
      isAlert: doc.status === 'failed',
      modulePath: '/memory',
      summary: `Archivo ${doc.fileName} (${DOC_STATUS_ES[doc.status] ?? doc.status}). Categoría: ${doc.category ?? 'General'}.`,
    });
  }

  for (const prj of input.projects) {
    const id = `project:${prj.id}`;
    nodeKeySet.add(id);
    rawNodes.push({
      id,
      entityId: prj.id,
      kind: 'project',
      label: prj.name,
      subtitle: `${prj.code ? `${prj.code} · ` : ''}${prj.ownerName ?? 'Sin responsable'}`,
      statusLabel: PROJECT_STATUS_ES[prj.status] ?? prj.status,
      isAlert: prj.status === 'at_risk',
      modulePath: '/projects',
      summary:
        prj.description?.trim() ||
        `Proyecto ${PROJECT_STATUS_ES[prj.status] ?? prj.status} con ${prj.pendingItems.length} pendientes.`,
    });
  }

  for (const dec of input.decisions) {
    const id = `decision:${dec.id}`;
    nodeKeySet.add(id);
    rawNodes.push({
      id,
      entityId: dec.id,
      kind: 'decision',
      label: dec.title,
      subtitle: `${dec.decisionDate}${dec.projectName ? ` · ${dec.projectName}` : ''}`,
      statusLabel: DECISION_STATUS_ES[dec.status] ?? dec.status,
      isAlert: dec.status === 'reverted' || dec.status === 'superseded',
      modulePath: '/decisions',
      summary: dec.rationale || dec.description,
    });
  }

  for (const proc of input.processes) {
    const id = `process:${proc.id}`;
    nodeKeySet.add(id);
    rawNodes.push({
      id,
      entityId: proc.id,
      kind: 'process',
      label: proc.title,
      subtitle: `${proc.category} · v${proc.version} (${proc.steps.length} pasos)`,
      statusLabel: PROCESS_STATUS_ES[proc.status] ?? proc.status,
      isAlert: proc.status === 'deprecated',
      modulePath: '/processes',
      summary: proc.summary,
    });
  }

  const edges: MemoryGraphEdge[] = [];
  const edgeKeys = new Set<string>();
  const degreeMap = new Map<string, number>();

  function addEdge(source: string, target: string, relationLabel: string) {
    if (!nodeKeySet.has(source) || !nodeKeySet.has(target) || source === target) return;
    const key = source < target ? `${source}--${target}` : `${target}--${source}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ id: key, source, target, relationLabel });
    degreeMap.set(source, (degreeMap.get(source) ?? 0) + 1);
    degreeMap.set(target, (degreeMap.get(target) ?? 0) + 1);
  }

  for (const prj of input.projects) {
    for (const doc of prj.linkedDocuments) {
      addEdge(`project:${prj.id}`, `document:${doc.id}`, 'Respalda proyecto');
    }
  }

  for (const dec of input.decisions) {
    if (dec.projectId) {
      addEdge(`decision:${dec.id}`, `project:${dec.projectId}`, 'Rige proyecto');
    }
    for (const doc of dec.linkedDocuments) {
      addEdge(`decision:${dec.id}`, `document:${doc.id}`, 'Evidencia de decisión');
    }
  }

  for (const proc of input.processes) {
    for (const doc of proc.linkedDocuments) {
      addEdge(`process:${proc.id}`, `document:${doc.id}`, 'Manual / SOP vinculado');
    }
  }

  // Deterministic concentric constellation layout around center (500, 340)
  const cx = 500;
  const cy = 340;
  const docs = rawNodes.filter((n) => n.kind === 'document');
  const operational = rawNodes.filter((n) => n.kind !== 'document');

  const positioned = new Map<string, { x: number; y: number }>();

  // Inner hub ring: Documents (core evidence layer)
  docs.forEach((doc, idx) => {
    if (docs.length === 1 && operational.length === 0) {
      positioned.set(doc.id, { x: cx, y: cy });
      return;
    }
    const radiusX = docs.length <= 2 ? 125 : Math.min(205, 115 + docs.length * 14);
    const radiusY = docs.length <= 2 ? 95 : Math.min(150, 90 + docs.length * 10);
    const angle = -Math.PI / 2 + (idx / Math.max(1, docs.length)) * Math.PI * 2;
    positioned.set(doc.id, {
      x: Math.round(cx + Math.cos(angle) * radiusX),
      y: Math.round(cy + Math.sin(angle) * radiusY),
    });
  });

  // Outer operational ring: Projects, Decisions, Processes sorted by kind & connections so clusters look clean
  const kindOrder: Record<MemoryEntityKind, number> = {
    project: 0,
    decision: 1,
    process: 2,
    document: 3,
  };
  const sortedOps = [...operational].sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind]);

  sortedOps.forEach((node, idx) => {
    const count = Math.max(1, sortedOps.length);
    const ringBoost = idx % 2 === 0 ? 0 : 28;
    const radiusX = (docs.length > 0 ? 345 : 260) + ringBoost;
    const radiusY = (docs.length > 0 ? 235 : 185) + (idx % 2 === 0 ? 0 : 18);
    const angle = -Math.PI / 2 + 0.28 + (idx / count) * Math.PI * 2;
    positioned.set(node.id, {
      x: Math.max(85, Math.min(915, Math.round(cx + Math.cos(angle) * radiusX))),
      y: Math.max(65, Math.min(615, Math.round(cy + Math.sin(angle) * radiusY))),
    });
  });

  const nodes: MemoryGraphNode[] = rawNodes.map((n) => {
    const coords = positioned.get(n.id) ?? { x: cx, y: cy };
    return {
      ...n,
      degree: degreeMap.get(n.id) ?? 0,
      x: coords.x,
      y: coords.y,
    };
  });

  const isolatedNodes = nodes.filter((n) => n.degree === 0).length;

  return {
    nodes,
    edges,
    counts: {
      documents: input.documents.length,
      projects: input.projects.length,
      decisions: input.decisions.length,
      processes: input.processes.length,
      edges: edges.length,
      isolatedNodes,
    },
  };
}

/**
 * Computes real, zero-hallucination operational memory gaps and risks directly
 * from the organization's live Supabase entities.
 */
export function evaluateMemoryHealth(input: WorkspaceMemoryInput): MemoryHealthReport {
  const findings: MemoryGapFinding[] = [];
  const totalEntities =
    input.documents.length +
    input.projects.length +
    input.decisions.length +
    input.processes.length;

  if (totalEntities === 0) {
    return {
      score: 0,
      totalEntities: 0,
      connectedRatio: 0,
      findings: [],
    };
  }

  // 1. Critical: Projects AT RISK without documentary backing
  const atRiskUnbacked = input.projects.filter(
    (p) => p.status === 'at_risk' && p.linkedDocuments.length === 0,
  );
  if (atRiskUnbacked.length > 0) {
    const names = atRiskUnbacked.map((p) => `«${p.name}»`).join(', ');
    findings.push({
      id: 'at-risk-unbacked-projects',
      severity: 'critical',
      title: `${atRiskUnbacked.length} ${atRiskUnbacked.length === 1 ? 'proyecto en riesgo' : 'proyectos en riesgo'} sin respaldo documental`,
      description: `${names} figura en estado crítico pero no tiene documentos ni actas vinculadas que expliquen el plan de mitigación.`,
      affectedCount: atRiskUnbacked.length,
      modulePath: '/projects',
      copilotPrompt: `Analiza los proyectos en riesgo (${names}), identifica qué información documental falta y propón un plan concreto de mitigación con tareas accionables.`,
    });
  }

  // 2. Critical/Warning: Superseded or reverted decisions linked to active/at_risk projects
  const activeProjectIds = new Set(
    input.projects
      .filter((p) => p.status === 'active' || p.status === 'at_risk' || p.status === 'planning')
      .map((p) => p.id),
  );
  const staleDecisionsOnActive = input.decisions.filter(
    (d) =>
      (d.status === 'superseded' || d.status === 'reverted') &&
      d.projectId &&
      activeProjectIds.has(d.projectId),
  );
  if (staleDecisionsOnActive.length > 0) {
    const titles = staleDecisionsOnActive.map((d) => `«${d.title}»`).join(', ');
    findings.push({
      id: 'stale-decisions-active-projects',
      severity: 'critical',
      title: `${staleDecisionsOnActive.length} ${staleDecisionsOnActive.length === 1 ? 'decisión obsoleta vinculada' : 'decisiones obsoletas vinculadas'} a proyectos activos`,
      description: `${titles} fue reemplazada o revertida pero sigue asociada a un proyecto en curso, generando riesgo de alineación operativa.`,
      affectedCount: staleDecisionsOnActive.length,
      modulePath: '/decisions',
      copilotPrompt: `Revisa las decisiones reemplazadas o revertidas (${titles}) asociadas a proyectos activos, detecta posibles contradicciones con las decisiones vigentes y recomienda cómo alinear al equipo.`,
    });
  }

  // 3. Warning: Active projects with zero linked documents AND zero linked decisions
  const orphanActiveProjects = input.projects.filter(
    (p) =>
      p.status === 'active' &&
      p.linkedDocuments.length === 0 &&
      p.linkedDecisions.length === 0,
  );
  if (orphanActiveProjects.length > 0) {
    const names = orphanActiveProjects.map((p) => `«${p.name}»`).join(', ');
    findings.push({
      id: 'orphan-active-projects',
      severity: 'warning',
      title: `${orphanActiveProjects.length} ${orphanActiveProjects.length === 1 ? 'proyecto activo aislado' : 'proyectos activos aislados'} de la memoria`,
      description: `${names} está en ejecución sin decisiones ni manuales vinculados. Si cambia el responsable, se perderá contexto clave.`,
      affectedCount: orphanActiveProjects.length,
      modulePath: '/projects',
      copilotPrompt: `Evalúa los proyectos activos sin trazabilidad (${names}) y genera una decisión inicial o estructura documental recomendada para proteger su continuidad operativa.`,
    });
  }

  // 4. Warning: Active processes without owner or without SOP steps/documents
  const fragileProcesses = input.processes.filter(
    (proc) =>
      proc.status === 'active' &&
      (!proc.ownerId || proc.steps.length < 2 || proc.linkedDocuments.length === 0),
  );
  if (fragileProcesses.length > 0) {
    const names = fragileProcesses.map((p) => `«${p.title}»`).join(', ');
    findings.push({
      id: 'fragile-active-processes',
      severity: 'warning',
      title: `${fragileProcesses.length} ${fragileProcesses.length === 1 ? 'proceso operativo incompleto' : 'procesos operativos incompletos'}`,
      description: `${names} carece de responsable asignado, manual de respaldo o secuencia completa de pasos verificables.`,
      affectedCount: fragileProcesses.length,
      modulePath: '/processes',
      copilotPrompt: `Audita los procesos operativos (${names}) y sugiere mejoras en sus pasos, controles y documentación de respaldo.`,
    });
  }

  // 5. Failed or unindexed documents
  const unindexedDocs = input.documents.filter((d) => d.status !== 'indexed');
  if (unindexedDocs.length > 0) {
    findings.push({
      id: 'unindexed-documents',
      severity: unindexedDocs.some((d) => d.status === 'failed') ? 'warning' : 'info',
      title: `${unindexedDocs.length} ${unindexedDocs.length === 1 ? 'documento pendiente' : 'documentos pendientes'} de indexación vectorial`,
      description:
        'Existen archivos subidos o con error que aún no aportan evidencia semántica a las consultas del asistente.',
      affectedCount: unindexedDocs.length,
      modulePath: '/memory',
      copilotPrompt:
        'Resume qué cobertura documental tenemos actualmente indexada y qué áreas operativas necesitan nuevos manuales o actas.',
    });
  }

  // Compute connected ratio & composite score (0-100)
  const graph = buildMemoryGraphModel(input);
  const connectedNodes = graph.nodes.length - graph.counts.isolatedNodes;
  const connectedRatio =
    graph.nodes.length > 0 ? Math.round((connectedNodes / graph.nodes.length) * 100) : 0;

  let penalty = 0;
  for (const f of findings) {
    if (f.severity === 'critical') penalty += 18;
    else if (f.severity === 'warning') penalty += 10;
    else penalty += 5;
  }
  const connectivityPenalty = Math.round((100 - connectedRatio) * 0.25);
  const score = Math.max(12, Math.min(100, 100 - penalty - connectivityPenalty));

  return {
    score,
    totalEntities,
    connectedRatio,
    findings,
  };
}
