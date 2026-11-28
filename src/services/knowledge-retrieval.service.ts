import { MyceliumGraphAdapter } from '@/integrations/mycelium/adapter';
import type { MyceliumNodeSummary } from '@/integrations/mycelium/types';
import { getSupabaseClient } from '@/integrations/supabase/client';
import type { DecisionStatus, ProjectStatus } from '@/types/domain';
import { aiService, type AssistantExecutiveReport } from './ai.service';
import type { ExecutedAssistantAction } from './assistant-actions.service';

export type CitationEntityType = 'document' | 'process' | 'decision' | 'project' | 'mycelium_node';

export interface AssistantCitation {
  id: string;
  entityType: CitationEntityType;
  entityId: string;
  title: string;
  subtitle: string;
  excerpt: string;
  storagePath: string | null;
  canOpenDocument: boolean;
  score?: number;
}

export interface StructuredAssistantResponse {
  summary: string;
  sourcedClaims: Array<{
    statement: string;
    citationIds: string[];
  }>;
  inferences: string[];
  missingInformation: string[];
  citations: AssistantCitation[];
  engineUsed:
  | 'gemini_rag'
  | 'gemini_rag_mycelium'
  | 'supabase_hybrid'
  | 'supabase_with_mycelium'
  | 'demo_sandbox';
  aiModel?: string;
  isDemoData: boolean;
  myceliumStatusNote?: string;
  executedActions?: ExecutedAssistantAction[];
  report?: AssistantExecutiveReport;
}

export interface RetrievedDocumentChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  fileName: string;
  category: string | null;
  storagePath: string | null;
  chunkIndex: number;
  content: string;
  metadata: Record<string, unknown>;
  score: number;
}

export interface RetrievedProcess {
  id: string;
  title: string;
  category: string;
  summary: string;
  steps: string[];
  version: number;
  status: string;
}

export interface RetrievedDecision {
  id: string;
  title: string;
  description: string;
  decisionDate: string;
  rationale: string;
  expectedOutcome: string | null;
  status: DecisionStatus;
  projectName: string | null;
  ownerName: string | null;
}

export interface RetrievedProject {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  status: ProjectStatus;
  targetDate: string | null;
  pendingItems: string[];
  ownerName: string | null;
}

export interface RetrievedOrganizationEvidence {
  chunks: RetrievedDocumentChunk[];
  processes: RetrievedProcess[];
  decisions: RetrievedDecision[];
  projects: RetrievedProject[];
  myceliumNodes: MyceliumNodeSummary[];
  myceliumUsed: boolean;
  myceliumNote: string;
  semanticSearchUsed?: boolean;
  totalIndexedDocuments: number;
  totalProjects?: number;
  totalDecisions?: number;
  totalProcesses?: number;
}

const PROJECT_STATUS_ES: Record<ProjectStatus, string> = {
  planning: 'En planificación',
  active: 'Activo',
  at_risk: 'En riesgo',
  on_hold: 'En pausa',
  completed: 'Completado',
  archived: 'Archivado',
};

const DECISION_STATUS_ES: Record<DecisionStatus, string> = {
  proposed: 'Propuesta',
  approved: 'Aprobada',
  superseded: 'Reemplazada',
  reverted: 'Revertida',
};

const PROCESS_STATUS_ES: Record<string, string> = {
  active: 'Vigente',
  draft: 'Borrador',
  deprecated: 'Obsoleto',
};

const STOPWORDS_ES = new Set([
  'para', 'como', 'donde', 'cual', 'cuales', 'sobre', 'entre', 'desde', 'hasta',
  'esta', 'este', 'estos', 'estas', 'unos', 'unas', 'nuestro', 'nuestra', 'nuestros',
  'nuestras', 'acordamos', 'resume', 'resumen', 'dime', 'quien', 'cuando', 'porque',
  'ultimo', 'ultima', 'ultimos', 'ultimas', 'nuevo', 'nueva', 'esta', 'estan', 'tiene',
]);

export function extractSearchTerms(query: string): string[] {
  const normalized = query
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ');

  const seen = new Set<string>();
  const terms: string[] = [];
  for (const token of normalized.split(/\s+/)) {
    if (token.length >= 3 && !STOPWORDS_ES.has(token) && !seen.has(token)) {
      seen.add(token);
      terms.push(token);
    }
  }
  return terms.slice(0, 8);
}

function normalizeForMatch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function scoreTextMatch(haystack: string, terms: string[]): number {
  if (terms.length === 0) return 0;
  const norm = normalizeForMatch(haystack);
  let hits = 0;
  for (const term of terms) {
    if (norm.includes(term)) hits += 1;
  }
  return hits / terms.length;
}

function isProjectStatusIntent(query: string): boolean {
  const q = normalizeForMatch(query);
  return /(proyecto|proyectos|estado operativo|pendiente|pendientes|avance|riesgo)/.test(q);
}

function isDecisionIntent(query: string): boolean {
  const q = normalizeForMatch(query);
  return /(decision|decisiones|acordamos|acuerdo|reunion|comite|acta)/.test(q);
}

function isProcessIntent(query: string): boolean {
  const q = normalizeForMatch(query);
  return /(proceso|procesos|procedimiento|manual|incorporar|onboarding|empleado|pasos)/.test(q);
}

function isGeneralOverviewIntent(query: string): boolean {
  const q = normalizeForMatch(query);
  return /(hola|buenas|ayuda|que sabes|que tienes|que hay|resumen|reporte|informe|acta|estado general|memoria|empresa|organizacion|todo lo que|informacion|crea|crear|agrega|agregar|modifica|modificar|actualiza|actualizar|cambia|cambiar|elimina|eliminar)/.test(
    q,
  );
}

/**
 * Builds rich, untruncated evidence items for Gemini synthesis using the exact same
 * citation IDs as `buildGroundedResponse` so every AI claim maps 1:1 to verifiable UI citations.
 */
export function buildRichEvidenceForAI(evidence: RetrievedOrganizationEvidence): Array<{
  id: string;
  entityType: CitationEntityType;
  title: string;
  subtitle: string;
  excerpt: string;
}> {
  const items: Array<{
    id: string;
    entityType: CitationEntityType;
    title: string;
    subtitle: string;
    excerpt: string;
  }> = [];

  for (const chunk of evidence.chunks.slice(0, 6)) {
    const pageNum = typeof chunk.metadata.page === 'number' ? `Pág. ${chunk.metadata.page}` : null;
    const section =
      typeof chunk.metadata.section === 'string' && chunk.metadata.section
        ? `Sección: ${chunk.metadata.section}`
        : null;
    items.push({
      id: `doc-${chunk.chunkId}`,
      entityType: 'document',
      title: chunk.documentTitle,
      subtitle: [chunk.fileName, chunk.category, pageNum, section].filter(Boolean).join(' · '),
      excerpt: chunk.content.slice(0, 1600),
    });
  }

  for (const proc of evidence.processes.slice(0, 4)) {
    const statusLabel = PROCESS_STATUS_ES[proc.status] ?? proc.status;
    const fullSteps =
      proc.steps.length > 0
        ? `\nPasos:\n${proc.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
        : '';
    items.push({
      id: `proc-${proc.id}`,
      entityType: 'process',
      title: `Proceso: ${proc.title}`,
      subtitle: `Categoría: ${proc.category} · Versión ${proc.version} · Estado: ${statusLabel}`,
      excerpt: `${proc.summary}${fullSteps}`.slice(0, 1600),
    });
  }

  for (const dec of evidence.decisions.slice(0, 4)) {
    const statusLabel = DECISION_STATUS_ES[dec.status] ?? dec.status;
    items.push({
      id: `dec-${dec.id}`,
      entityType: 'decision',
      title: `Decisión: ${dec.title}`,
      subtitle: [
        `Fecha: ${dec.decisionDate}`,
        dec.projectName ? `Proyecto: ${dec.projectName}` : null,
        dec.ownerName ? `Responsable: ${dec.ownerName}` : null,
        `Estado: ${statusLabel}`,
      ]
        .filter(Boolean)
        .join(' · '),
      excerpt: [
        `Acuerdo: ${dec.description}`,
        `Motivo: ${dec.rationale}`,
        dec.expectedOutcome ? `Resultado esperado: ${dec.expectedOutcome}` : null,
      ]
        .filter(Boolean)
        .join('\n')
        .slice(0, 1600),
    });
  }

  for (const prj of evidence.projects.slice(0, 5)) {
    const statusLabel = PROJECT_STATUS_ES[prj.status] ?? prj.status;
    const pendingDetails =
      prj.pendingItems.length > 0
        ? `Pendientes (${prj.pendingItems.length}):\n${prj.pendingItems.map((p) => `- ${p}`).join('\n')}`
        : 'Sin tareas pendientes registradas todavía.';
    items.push({
      id: `prj-${prj.id}`,
      entityType: 'project',
      title: `Proyecto: ${prj.code ? `[${prj.code}] ` : ''}${prj.name}`,
      subtitle: [
        `Estado: ${statusLabel}`,
        prj.ownerName ? `Responsable: ${prj.ownerName}` : 'Sin responsable asignado',
        prj.targetDate ? `Fecha meta: ${prj.targetDate}` : 'Sin fecha meta',
      ].join(' · '),
      excerpt: [prj.description ? `Descripción: ${prj.description}` : null, pendingDetails]
        .filter(Boolean)
        .join('\n')
        .slice(0, 1600),
    });
  }

  for (const node of evidence.myceliumNodes.slice(0, 3)) {
    items.push({
      id: `myc-${node.id}`,
      entityType: 'mycelium_node',
      title: `Nodo Mycelium: ${node.name}`,
      subtitle: `ID: ${node.id} · Conexiones: ${node.degree}`,
      excerpt: `Concepto conectado en el grafo de equipo de Mycelium (${node.degree} conexiones).`,
    });
  }

  return items;
}

function truncateExcerpt(text: string, maxLen = 240): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Pure, deterministic synthesis over real retrieved organizational records.
 * Guarantees zero hallucination: every claim traces directly to a retrieved citation,
 * inferences are strictly explicit, and gaps are openly reported.
 */
export function buildGroundedResponse(
  query: string,
  evidence: RetrievedOrganizationEvidence,
): StructuredAssistantResponse {
  const citations: AssistantCitation[] = [];
  const sourcedClaims: StructuredAssistantResponse['sourcedClaims'] = [];
  const inferences: string[] = [];
  const missingInformation: string[] = [];

  // 1. Document chunks (highest documentary traceability)
  for (const chunk of evidence.chunks.slice(0, 4)) {
    const cid = `doc-${chunk.chunkId}`;
    const pageNum = typeof chunk.metadata.page === 'number' ? `Pág. ${chunk.metadata.page}` : null;
    const section =
      typeof chunk.metadata.section === 'string' && chunk.metadata.section
        ? `Sección: ${chunk.metadata.section}`
        : null;
    const subtitleParts = [chunk.fileName, chunk.category, pageNum, section].filter(Boolean);

    citations.push({
      id: cid,
      entityType: 'document',
      entityId: chunk.documentId,
      title: chunk.documentTitle,
      subtitle: subtitleParts.join(' · '),
      excerpt: truncateExcerpt(chunk.content, 280),
      storagePath: chunk.storagePath,
      canOpenDocument: Boolean(chunk.storagePath),
      score: chunk.score,
    });

    sourcedClaims.push({
      statement: `Según "${chunk.documentTitle}": ${truncateExcerpt(chunk.content, 260)}`,
      citationIds: [cid],
    });
  }

  // 2. Operational processes
  for (const proc of evidence.processes.slice(0, 3)) {
    const cid = `proc-${proc.id}`;
    const stepsPreview =
      proc.steps.length > 0
        ? ` Pasos clave (${proc.steps.length}): ${proc.steps.slice(0, 3).join(' → ')}.`
        : '';

    const procStatusLabel = PROCESS_STATUS_ES[proc.status] ?? proc.status;

    citations.push({
      id: cid,
      entityType: 'process',
      entityId: proc.id,
      title: `Proceso: ${proc.title}`,
      subtitle: `Categoría: ${proc.category} · Versión ${proc.version} · Estado: ${procStatusLabel}`,
      excerpt: truncateExcerpt(`${proc.summary}${stepsPreview}`, 260),
      storagePath: null,
      canOpenDocument: false,
    });

    sourcedClaims.push({
      statement: `El procedimiento "${proc.title}" (${proc.category}, v${proc.version}) establece: ${truncateExcerpt(proc.summary, 180)}${stepsPreview}`,
      citationIds: [cid],
    });
  }

  // 3. Institutional decisions
  for (const dec of evidence.decisions.slice(0, 3)) {
    const cid = `dec-${dec.id}`;
    const decStatusLabel = DECISION_STATUS_ES[dec.status] ?? dec.status;
    const meta = [
      `Fecha: ${dec.decisionDate}`,
      dec.projectName ? `Proyecto: ${dec.projectName}` : null,
      dec.ownerName ? `Responsable: ${dec.ownerName}` : null,
      `Estado: ${decStatusLabel}`,
    ]
      .filter(Boolean)
      .join(' · ');

    citations.push({
      id: cid,
      entityType: 'decision',
      entityId: dec.id,
      title: `Decisión: ${dec.title}`,
      subtitle: meta,
      excerpt: truncateExcerpt(`${dec.description} Motivo: ${dec.rationale}`, 260),
      storagePath: null,
      canOpenDocument: false,
    });

    sourcedClaims.push({
      statement: `Acuerdo registrado el ${dec.decisionDate}${dec.projectName ? ` para ${dec.projectName}` : ''}: "${dec.title}". ${truncateExcerpt(dec.description, 170)} Motivo: ${truncateExcerpt(dec.rationale, 120)}`,
      citationIds: [cid],
    });
  }

  // 4. Projects & pending items
  for (const prj of evidence.projects.slice(0, 5)) {
    const cid = `prj-${prj.id}`;
    const prjStatusLabel = PROJECT_STATUS_ES[prj.status] ?? prj.status;
    const pendingText =
      prj.pendingItems.length > 0
        ? `Pendientes (${prj.pendingItems.length}): ${prj.pendingItems.slice(0, 3).join('; ')}.`
        : 'Sin tareas pendientes registradas todavía.';

    citations.push({
      id: cid,
      entityType: 'project',
      entityId: prj.id,
      title: `Proyecto: ${prj.code ? `[${prj.code}] ` : ''}${prj.name}`,
      subtitle: [
        `Estado: ${prjStatusLabel}`,
        prj.ownerName ? `Responsable: ${prj.ownerName}` : 'Sin responsable asignado',
        prj.targetDate ? `Meta: ${prj.targetDate}` : 'Sin fecha meta',
      ].join(' · '),
      excerpt: truncateExcerpt(
        `${prj.description ? `${prj.description} ` : ''}${pendingText}`,
        260,
      ),
      storagePath: null,
      canOpenDocument: false,
    });

    sourcedClaims.push({
      statement: `Proyecto "${prj.name}" en estado ${prjStatusLabel}${prj.targetDate ? ` (meta ${prj.targetDate})` : ''}. ${pendingText}`,
      citationIds: [cid],
    });
  }

  // 5. Optional Mycelium Graph nodes (only when proxy is live and returned real nodes)
  for (const node of evidence.myceliumNodes.slice(0, 3)) {
    const cid = `myc-${node.id}`;
    citations.push({
      id: cid,
      entityType: 'mycelium_node',
      entityId: node.id,
      title: `Nodo Mycelium: ${node.name}`,
      subtitle: `ID: ${node.id} · Grado: ${node.degree}${node.community !== null ? ` · Comunidad: ${node.community}` : ''}`,
      excerpt: `Concepto conectado en el grafo de equipo de Mycelium (${node.degree} conexiones).`,
      storagePath: null,
      canOpenDocument: false,
    });
  }

  // Explicit, conservative inferences & gap detection
  if (evidence.projects.length > 0) {
    const atRisk = evidence.projects.filter((p) => p.status === 'at_risk');
    if (atRisk.length > 0) {
      inferences.push(
        `Los proyectos marcados en riesgo (${atRisk.map((p) => p.name).join(', ')}) requieren atención prioritaria antes de su fecha objetivo.`,
      );
    }
    const missingDates = evidence.projects.filter((p) => !p.targetDate);
    if (missingDates.length > 0) {
      missingInformation.push(
        `Los siguientes proyectos no tienen fecha objetivo registrada: ${missingDates.map((p) => p.name).join(', ')}.`,
      );
    }
    const missingOwners = evidence.projects.filter((p) => !p.ownerName);
    if (missingOwners.length > 0) {
      missingInformation.push(
        `Falta asignar responsable en: ${missingOwners.map((p) => p.name).join(', ')}.`,
      );
    }
  }

  if (evidence.myceliumNodes.length > 0 && sourcedClaims.length > 0) {
    inferences.push(
      `El grafo de Mycelium encontró ${evidence.myceliumNodes.length} conceptos relacionados que amplían el contexto de la consulta.`,
    );
  }

  const hasEvidence = sourcedClaims.length > 0 || evidence.myceliumNodes.length > 0;

  if (!hasEvidence) {
    if (evidence.totalIndexedDocuments === 0) {
      missingInformation.push(
        'Esta organización aún no tiene documentos indexados en el módulo Memory.',
      );
    }
    if (isProcessIntent(query) && evidence.processes.length === 0) {
      missingInformation.push(
        'No se encontraron procedimientos coincidentes en el módulo Processes ni en documentos indexados.',
      );
    }
    if (isDecisionIntent(query) && evidence.decisions.length === 0) {
      missingInformation.push(
        'No existen decisiones o actas indexadas que respondan a esta consulta.',
      );
    }
    if (isProjectStatusIntent(query) && evidence.projects.length === 0) {
      missingInformation.push(
        'No hay proyectos registrados en el módulo Projects para resumir su estado operativo.',
      );
    }
    if (missingInformation.length === 0) {
      missingInformation.push(
        `No se encontró evidencia respaldada en los documentos, procesos, decisiones ni proyectos de la organización para: "${query.trim()}".`,
      );
    }

    return {
      summary:
        'No encontré evidencia suficiente en la memoria real de tu organización para responder con certeza. Para evitar suposiciones, indico exactamente qué falta documentar.',
      sourcedClaims: [],
      inferences: [],
      missingInformation,
      citations: [],
      engineUsed: evidence.myceliumUsed ? 'supabase_with_mycelium' : 'supabase_hybrid',
      isDemoData: false,
      myceliumStatusNote: evidence.myceliumNote,
    };
  }

  if (evidence.chunks.length === 0 && (isProcessIntent(query) || isDecisionIntent(query))) {
    missingInformation.push(
      'No se hallaron documentos adjuntos indexados en Memory que complementen estos registros operativos.',
    );
  }

  return {
    summary: `Encontré ${citations.length} referencia${citations.length === 1 ? '' : 's'} verificable${citations.length === 1 ? '' : 's'} en la memoria real de tu organización.`,
    sourcedClaims,
    inferences,
    missingInformation,
    citations,
    engineUsed: evidence.myceliumUsed ? 'supabase_with_mycelium' : 'supabase_hybrid',
    isDemoData: false,
    myceliumStatusNote: evidence.myceliumNote,
  };
}

export const knowledgeRetrievalService = {
  async retrieveOrganizationEvidence(
    organizationId: string,
    query: string,
    conversationContextTerms: string[] = [],
  ): Promise<RetrievedOrganizationEvidence> {
    const supabase = getSupabaseClient();
    const terms = Array.from(new Set([...extractSearchTerms(query), ...conversationContextTerms]));
    const searchQuery = query.trim();

    // Generate 1536-dim semantic vector for hybrid FTS + pgvector retrieval when Gemini API is configured
    const queryEmbeddings = await aiService.embedTexts([searchQuery], 'query');
    const queryEmbeddingLiteral = queryEmbeddings?.[0] ?? null;

    const [
      rpcChunksRes,
      indexedCountRes,
      processesRes,
      decisionsRes,
      projectsRes,
    ] = await Promise.all([
      supabase.rpc('search_organization_chunks', {
        p_organization_id: organizationId,
        p_query_text: searchQuery,
        p_query_embedding: queryEmbeddingLiteral,
        p_match_count: 6,
      }),
      supabase
        .from('documents')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .eq('status', 'indexed')
        .is('deleted_at', null),
      supabase
        .from('processes')
        .select('id, title, category, summary, steps, version, status')
        .eq('organization_id', organizationId)
        .order('updated_at', { ascending: false })
        .limit(25),
      supabase
        .from('decisions')
        .select('id, title, description, decision_date, rationale, expected_outcome, status, project_id, owner_id')
        .eq('organization_id', organizationId)
        .order('decision_date', { ascending: false })
        .limit(25),
      supabase
        .from('projects')
        .select('id, name, code, description, status, target_date, pending_items, owner_id')
        .eq('organization_id', organizationId)
        .order('updated_at', { ascending: false })
        .limit(25),
    ]);

    // Map RPC chunks and resolve storage_path for clickable Signed URL access
    const rpcChunks = rpcChunksRes.data ?? [];
    let chunks: RetrievedDocumentChunk[] = [];

    if (rpcChunks.length > 0) {
      const docIds = Array.from(new Set(rpcChunks.map((c) => c.document_id)));
      const { data: docPaths } = await supabase
        .from('documents')
        .select('id, storage_path')
        .eq('organization_id', organizationId)
        .in('id', docIds);

      const pathByDocId = new Map((docPaths ?? []).map((d) => [d.id, d.storage_path]));

      chunks = rpcChunks.map((row) => ({
        chunkId: row.chunk_id,
        documentId: row.document_id,
        documentTitle: row.document_title,
        fileName: row.document_file_name,
        category: row.document_category,
        storagePath: pathByDocId.get(row.document_id) ?? null,
        chunkIndex: row.chunk_index,
        content: row.content,
        metadata:
          row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
            ? (row.metadata as Record<string, unknown>)
            : {},
        score: row.combined_score,
      }));
    } else if (terms.length > 0 && (indexedCountRes.count ?? 0) > 0) {
      // Fallback exact substring scan across latest chunks when Spanish FTS stemming misses codes/terms
      const { data: fallbackChunks } = await supabase
        .from('document_chunks')
        .select('id, document_id, chunk_index, content, metadata')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false })
        .limit(80);

      const matched = (fallbackChunks ?? [])
        .map((c) => ({ chunk: c, score: scoreTextMatch(c.content, terms) }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);

      if (matched.length > 0) {
        const docIds = Array.from(new Set(matched.map((m) => m.chunk.document_id)));
        const { data: docsData } = await supabase
          .from('documents')
          .select('id, title, file_name, category, storage_path')
          .eq('organization_id', organizationId)
          .is('deleted_at', null)
          .in('id', docIds);

        const docMap = new Map((docsData ?? []).map((d) => [d.id, d]));
        chunks = matched
          .map(({ chunk, score }): RetrievedDocumentChunk | null => {
            const parent = docMap.get(chunk.document_id);
            if (!parent) return null;
            return {
              chunkId: chunk.id,
              documentId: chunk.document_id,
              documentTitle: parent.title,
              fileName: parent.file_name,
              category: parent.category,
              storagePath: parent.storage_path ?? null,
              chunkIndex: chunk.chunk_index,
              content: chunk.content,
              metadata:
                chunk.metadata && typeof chunk.metadata === 'object' && !Array.isArray(chunk.metadata)
                  ? (chunk.metadata as Record<string, unknown>)
                  : {},
              score,
            };
          })
          .filter((item): item is RetrievedDocumentChunk => item !== null);
      }
    }

    // Resolve owners & project names for decisions and projects
    const ownerIds = Array.from(
      new Set([
        ...(decisionsRes.data ?? []).map((d) => d.owner_id),
        ...(projectsRes.data ?? []).map((p) => p.owner_id),
      ].filter((id): id is string => Boolean(id))),
    );
    const ownerMap = new Map<string, string>();
    if (ownerIds.length > 0) {
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', ownerIds);
      for (const p of profs ?? []) {
        ownerMap.set(p.id, p.full_name?.trim() || p.email);
      }
    }

    const projectNameMap = new Map((projectsRes.data ?? []).map((p) => [p.id, p.name]));

    const allProcesses: RetrievedProcess[] = (processesRes.data ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      summary: p.summary,
      steps: Array.isArray(p.steps)
        ? p.steps.filter((s): s is string => typeof s === 'string')
        : [],
      version: p.version,
      status: p.status,
    }));

    const generalOverview = isGeneralOverviewIntent(query);

    const matchedProcesses = allProcesses
      .map((proc) => ({
        proc,
        score: scoreTextMatch(
          `${proc.title} ${proc.category} ${proc.summary} ${proc.steps.join(' ')}`,
          terms,
        ),
      }))
      .filter(
        (item) =>
          item.score > 0 ||
          generalOverview ||
          (isProcessIntent(query) && allProcesses.length <= 5),
      )
      .sort((a, b) => b.score - a.score)
      .map((item) => item.proc);

    const allDecisions: RetrievedDecision[] = (decisionsRes.data ?? []).map((d) => ({
      id: d.id,
      title: d.title,
      description: d.description,
      decisionDate: d.decision_date,
      rationale: d.rationale,
      expectedOutcome: d.expected_outcome,
      status: d.status,
      projectName: d.project_id ? (projectNameMap.get(d.project_id) ?? null) : null,
      ownerName: d.owner_id ? (ownerMap.get(d.owner_id) ?? null) : null,
    }));

    const matchedDecisions = allDecisions
      .map((dec) => ({
        dec,
        score: scoreTextMatch(
          `${dec.title} ${dec.description} ${dec.rationale} ${dec.projectName ?? ''}`,
          terms,
        ),
      }))
      .filter((item) => item.score > 0 || isDecisionIntent(query) || generalOverview)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.dec);

    const allProjects: RetrievedProject[] = (projectsRes.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      code: p.code,
      description: p.description,
      status: p.status,
      targetDate: p.target_date,
      pendingItems: Array.isArray(p.pending_items)
        ? p.pending_items.filter((item): item is string => typeof item === 'string')
        : [],
      ownerName: p.owner_id ? (ownerMap.get(p.owner_id) ?? null) : null,
    }));

    const matchedProjects = allProjects
      .map((prj) => ({
        prj,
        score: scoreTextMatch(
          `${prj.name} ${prj.code ?? ''} ${prj.description ?? ''} ${prj.pendingItems.join(' ')}`,
          terms,
        ),
      }))
      .filter((item) => item.score > 0 || isProjectStatusIntent(query) || generalOverview)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.prj);

    // Optional Mycelium Graph API enrichment (strictly via authenticated proxy when configured)
    let myceliumNodes: MyceliumNodeSummary[] = [];
    let myceliumUsed = false;
    let myceliumNote = 'Memoria empresarial en Supabase';

    const sessionRes = await supabase.auth.getSession();
    const userJwt = sessionRes.data.session?.access_token ?? null;
    const proxyAdapter = new MyceliumGraphAdapter({
      getAuthToken: async () => userJwt,
    });

    if (proxyAdapter.isConfigured() && terms.length > 0) {
      try {
        const graphRes = await proxyAdapter.searchNodes(terms[0]!, 'team', 5);
        myceliumNodes = graphRes.results ?? [];
        myceliumUsed = true;
        myceliumNote = `Supabase + Mycelium (${myceliumNodes.length} nodos de grafo)`;
      } catch {
        myceliumNote = 'Memoria empresarial en Supabase';
      }
    }

    return {
      chunks,
      processes: matchedProcesses,
      decisions: matchedDecisions,
      projects: matchedProjects,
      myceliumNodes,
      myceliumUsed,
      myceliumNote,
      semanticSearchUsed: Boolean(queryEmbeddingLiteral),
      totalIndexedDocuments: indexedCountRes.count ?? 0,
      totalProjects: allProjects.length,
      totalDecisions: allDecisions.length,
      totalProcesses: allProcesses.length,
    };
  },
};
