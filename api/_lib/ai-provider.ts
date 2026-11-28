export const EMBEDDING_DIMENSIONS = 1536;

export interface EvidencePromptItem {
  id: string;
  entityType: 'document' | 'process' | 'decision' | 'project' | 'mycelium_node';
  title: string;
  subtitle: string;
  excerpt: string;
}

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface OrganizationContextCounts {
  totalIndexedDocuments: number;
  totalProjects: number;
  totalDecisions: number;
  totalProcesses: number;
}

export interface WorkspaceCatalogForAI {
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

export type ProposedAssistantActionType =
  | 'create_project'
  | 'update_project'
  | 'delete_project'
  | 'create_decision'
  | 'update_decision'
  | 'delete_decision'
  | 'create_process'
  | 'update_process'
  | 'delete_process';

export interface ProposedAssistantAction {
  type: ProposedAssistantActionType;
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

export interface GeneratedExecutiveReport {
  title: string;
  category: string;
  markdown: string;
}

export interface GroundedSynthesisInput {
  organizationName: string;
  query: string;
  evidence: EvidencePromptItem[];
  conversationHistory: ConversationTurn[];
  organizationContext?: OrganizationContextCounts;
  userRole?: 'owner' | 'admin' | 'member' | 'viewer';
  workspaceCatalog?: WorkspaceCatalogForAI;
}

export interface GroundedSynthesisOutput {
  summary: string;
  sourcedClaims: Array<{
    statement: string;
    citationIds: string[];
  }>;
  inferences: string[];
  missingInformation: string[];
  actions: ProposedAssistantAction[];
  report?: GeneratedExecutiveReport;
  provider: string;
  model: string;
}

export interface AIProviderStatusInfo {
  configured: boolean;
  provider: string;
  chatModel: string;
  embeddingModel: string;
  vectorDimensions: number;
}

export interface AIProviderAdapter {
  getStatus(): AIProviderStatusInfo;
  embedTexts(texts: string[], taskType: 'document' | 'query'): Promise<number[][]>;
  synthesizeGroundedAnswer(input: GroundedSynthesisInput): Promise<GroundedSynthesisOutput>;
}

const VALID_ACTION_TYPES = new Set<ProposedAssistantActionType>([
  'create_project',
  'update_project',
  'delete_project',
  'create_decision',
  'update_decision',
  'delete_decision',
  'create_process',
  'update_process',
  'delete_process',
]);

/**
 * L2-normalizes truncated Matryoshka embeddings (e.g. gemini-embedding-001 at 1536 dims)
 * as recommended by Google for accurate cosine similarity in pgvector.
 */
export function normalizeL2(vector: number[]): number[] {
  let sumSq = 0;
  for (const v of vector) {
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) {
    return vector;
  }
  return vector.map((v) => Number((v / norm).toFixed(7)));
}

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: {
      type: 'STRING',
      description:
        'Respuesta principal clara, natural y ejecutiva en español. Si ejecutaste acciones operativas o generaste un reporte, explícalo con naturalidad confirmando lo realizado.',
    },
    sourcedClaims: {
      type: 'ARRAY',
      description:
        'Opcional (puede ir vacío []): hechos concretos respaldados directamente por IDs reales de la evidencia.',
      items: {
        type: 'OBJECT',
        properties: {
          statement: { type: 'STRING' },
          citationIds: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['statement', 'citationIds'],
      },
    },
    inferences: {
      type: 'ARRAY',
      description: 'Opcional (usualmente []): solo inferencias operativas de alto valor.',
      items: { type: 'STRING' },
    },
    missingInformation: {
      type: 'ARRAY',
      description: 'Opcional (usualmente []): vacíos concretos relevantes a la pregunta.',
      items: { type: 'STRING' },
    },
    actions: {
      type: 'ARRAY',
      description:
        'Acciones operativas reales a ejecutar en UBIKA SOLO cuando el usuario lo pida explícitamente (crear/modificar/eliminar proyectos, decisiones o procesos). Si el usuario solo hace una pregunta informativa o saluda, devolver [].',
      items: {
        type: 'OBJECT',
        properties: {
          type: {
            type: 'STRING',
            enum: [
              'create_project',
              'update_project',
              'delete_project',
              'create_decision',
              'update_decision',
              'delete_decision',
              'create_process',
              'update_process',
              'delete_process',
            ],
          },
          targetId: {
            type: 'STRING',
            description: 'UUID exacto del registro existente del CATÁLOGO para update_* o delete_*.',
          },
          targetLabel: {
            type: 'STRING',
            description: 'Nombre legible del proyecto/decisión/proceso afectado.',
          },
          name: { type: 'STRING', description: 'Nombre del proyecto (create_project / update_project).' },
          title: { type: 'STRING', description: 'Título de decisión o proceso.' },
          code: { type: 'STRING', description: 'Código corto del proyecto (ej. PRJ-02).' },
          category: {
            type: 'STRING',
            description: 'Categoría del proceso (ej. Operaciones, RRHH y Talento, Tecnología y TI, Comercial y Ventas, Finanzas y Legal, Dirección, General).',
          },
          description: { type: 'STRING', description: 'Descripción del proyecto o del acuerdo de decisión.' },
          summary: { type: 'STRING', description: 'Resumen ejecutivo del proceso.' },
          rationale: { type: 'STRING', description: 'Motivo o justificación de la decisión.' },
          expectedOutcome: { type: 'STRING', description: 'Resultado esperado de la decisión.' },
          status: {
            type: 'STRING',
            description:
              'Estado técnico válido: proyectos (planning|active|at_risk|on_hold|completed|archived), decisiones (proposed|approved|superseded|reverted), procesos (draft|active|deprecated).',
          },
          priority: {
            type: 'STRING',
            description: 'Prioridad de proyecto: low | medium | high | critical.',
          },
          ownerId: {
            type: 'STRING',
            description: 'UUID exacto de un miembro del CATÁLOGO (solo si el usuario menciona a alguien existente).',
          },
          projectId: {
            type: 'STRING',
            description: 'UUID exacto de un proyecto del CATÁLOGO para vincular una decisión.',
          },
          startDate: { type: 'STRING', description: 'Fecha YYYY-MM-DD.' },
          targetDate: { type: 'STRING', description: 'Fecha objetivo YYYY-MM-DD.' },
          decisionDate: { type: 'STRING', description: 'Fecha de decisión YYYY-MM-DD.' },
          version: { type: 'INTEGER', description: 'Número entero de versión del proceso (>=1).' },
          pendingItems: {
            type: 'ARRAY',
            description: 'Lista completa de pendientes (para create_project o reemplazo total).',
            items: { type: 'STRING' },
          },
          addPendingItems: {
            type: 'ARRAY',
            description: 'Pendientes nuevos a AGREGAR a un proyecto existente sin borrar los anteriores.',
            items: { type: 'STRING' },
          },
          removePendingItems: {
            type: 'ARRAY',
            description: 'Texto de pendientes existentes a quitar/marcar completados en update_project.',
            items: { type: 'STRING' },
          },
          steps: {
            type: 'ARRAY',
            description: 'Lista completa de pasos ordenados para create_process o reemplazo total.',
            items: { type: 'STRING' },
          },
          addSteps: {
            type: 'ARRAY',
            description: 'Pasos nuevos a añadir al final de un proceso existente en update_process.',
            items: { type: 'STRING' },
          },
        },
        required: ['type'],
      },
    },
    report: {
      type: 'OBJECT',
      description:
        'SOLO incluir cuando el usuario pida explícitamente generar un reporte, informe, acta, resumen exportable o documento estructurado.',
      properties: {
        title: { type: 'STRING', description: 'Título ejecutivo del reporte.' },
        category: {
          type: 'STRING',
          description: 'Categoría sugerida para guardar en Memory (ej. Dirección, Operaciones, Proyectos).',
        },
        markdown: {
          type: 'STRING',
          description:
            'Contenido completo del reporte en Markdown bien estructurado (# Título, secciones ##, listas y tablas si aplica), basado 100% en datos reales de la organización.',
        },
      },
      required: ['title', 'markdown'],
    },
  },
  required: ['summary', 'sourcedClaims', 'inferences', 'missingInformation', 'actions'],
};

const SYSTEM_INSTRUCTION = `Eres UBIKA Assistant, el copiloto ejecutivo y operativo de la organización con capacidad real para consultar la memoria empresarial, generar reportes ejecutivos exportables y ejecutar cambios en Projects, Decisions y Processes.

Reglas obligatorias:
1. ESTILO NATURAL Y DIRECTO: Responde siempre en español claro, cálido, natural y ejecutivo en "summary". Usa fechas en español ("13 de diciembre de 2026") y traduce estados al español ("Activo", "En riesgo", "Completado", "Aprobada", "Vigente"). Si el usuario solo saluda o conversa casualmente, responde de forma breve y amable sin reportes rígidos.
2. AUTORIDAD OPERATIVA REAL ("actions"):
   - SOLO genera objetos en "actions" cuando el usuario te pida explícitamente crear, actualizar, añadir pendientes/pasos, cambiar estado/fecha/responsable o eliminar un proyecto, decisión o proceso.
   - NUNCA ejecutes acciones de escritura si el usuario solo está haciendo una pregunta informativa.
   - Si el rol del usuario es "viewer" (Lector), NO emitas acciones de escritura ("actions": []) y explícale amablemente que su rol es de solo lectura (aunque sí puedes generarle reportes).
   - Para "update_*" y "delete_*", usa EXCLUSIVAMENTE UUIDs exactos que aparezcan en el CATÁLOGO REAL DE LA ORGANIZACIÓN. Nunca inventes un UUID.
   - Para agregar pendientes a un proyecto existente sin borrar los actuales, usa "addPendingItems". Para marcar/quitar un pendiente, usa "removePendingItems".
   - Para "delete_*", recuerda al usuario en "summary" que deberá pulsar "Confirmar eliminación" por seguridad antes de borrarlo definitivamente.
   - Cuando emitas acciones de creación o actualización, redacta "summary" en tono claro y resolutivo confirmando exactamente qué cambios se aplicarán.
3. REPORTES EJECUTIVOS ("report"):
   - Cuando el usuario pida un reporte, informe ejecutivo, resumen descargable o acta (ej. "haz un reporte de proyectos", "genera un informe operativo"), genera un Markdown profesional, completo y accionable en "report" (con secciones, resumen, estado por proyecto/decisión/proceso, riesgos y próximos pasos) basado ÚNICAMENTE en los datos reales disponibles — sin inventar cifras ni proyectos inexistentes.
   - En "summary" escribe una introducción breve indicando que el reporte quedó listo para copiar, descargar o guardar directamente en Memory.
4. VERACIDAD ABSOLUTA: Nunca inventes proyectos, documentos, fechas ni responsables que no estén en la EVIDENCIA RECUPERADA o el CATÁLOGO REAL.
5. CAMPOS AUXILIARES: Si incluyes "sourcedClaims", solo usa IDs reales de la evidencia. Para saludos o respuestas simples, deja "sourcedClaims", "inferences" y "missingInformation" como [].`;

function sanitizeActions(raw: unknown): ProposedAssistantAction[] {
  if (!Array.isArray(raw)) return [];
  const clean: ProposedAssistantAction[] = [];

  for (const item of raw.slice(0, 6)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.type !== 'string' || !VALID_ACTION_TYPES.has(obj.type as ProposedAssistantActionType)) {
      continue;
    }

    const str = (key: string) =>
      typeof obj[key] === 'string' && (obj[key] as string).trim().length > 0
        ? (obj[key] as string).trim()
        : undefined;

    const strArray = (key: string) =>
      Array.isArray(obj[key])
        ? (obj[key] as unknown[])
            .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            .map((v) => v.trim())
        : undefined;

    clean.push({
      type: obj.type as ProposedAssistantActionType,
      targetId: str('targetId'),
      targetLabel: str('targetLabel'),
      name: str('name'),
      title: str('title'),
      code: str('code'),
      category: str('category'),
      description: str('description'),
      summary: str('summary'),
      rationale: str('rationale'),
      expectedOutcome: str('expectedOutcome'),
      status: str('status'),
      priority: str('priority'),
      ownerId: str('ownerId'),
      projectId: str('projectId'),
      startDate: str('startDate'),
      targetDate: str('targetDate'),
      decisionDate: str('decisionDate'),
      version: typeof obj.version === 'number' && Number.isInteger(obj.version) ? obj.version : undefined,
      pendingItems: strArray('pendingItems'),
      addPendingItems: strArray('addPendingItems'),
      removePendingItems: strArray('removePendingItems'),
      steps: strArray('steps'),
      addSteps: strArray('addSteps'),
    });
  }

  return clean;
}

function sanitizeReport(raw: unknown): GeneratedExecutiveReport | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const markdown = typeof obj.markdown === 'string' ? obj.markdown.trim() : '';
  if (!title || !markdown) return undefined;
  const category =
    typeof obj.category === 'string' && obj.category.trim().length > 0
      ? obj.category.trim()
      : 'Dirección';
  return { title, category, markdown };
}

class GeminiAIProvider implements AIProviderAdapter {
  private readonly apiKey: string | undefined;
  private readonly chatModel: string;
  private readonly embeddingModel: string;

  constructor() {
    this.apiKey = process.env.GEMINI_API_KEY?.trim() || undefined;
    this.chatModel = process.env.GEMINI_MODEL?.trim() || 'gemini-flash-lite-latest';
    this.embeddingModel = process.env.GEMINI_EMBEDDING_MODEL?.trim() || 'gemini-embedding-001';
  }

  public getStatus(): AIProviderStatusInfo {
    return {
      configured: Boolean(this.apiKey),
      provider: 'gemini',
      chatModel: this.chatModel,
      embeddingModel: this.embeddingModel,
      vectorDimensions: EMBEDDING_DIMENSIONS,
    };
  }

  public async embedTexts(texts: string[], taskType: 'document' | 'query'): Promise<number[][]> {
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
    }

    const geminiTaskType = taskType === 'document' ? 'RETRIEVAL_DOCUMENT' : 'RETRIEVAL_QUERY';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.embeddingModel)}:batchEmbedContents`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: `models/${this.embeddingModel}`,
          content: { parts: [{ text: text.slice(0, 4000) }] },
          taskType: geminiTaskType,
          outputDimensionality: EMBEDDING_DIMENSIONS,
        })),
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`Error en Gemini Embeddings (${response.status}): ${errBody.slice(0, 240)}`);
    }

    const data = (await response.json()) as {
      embeddings?: Array<{ values?: number[] }>;
    };

    const rawVectors = data.embeddings ?? [];
    if (rawVectors.length !== texts.length) {
      throw new Error('La cantidad de embeddings devueltos por Gemini no coincide con la entrada.');
    }

    return rawVectors.map((item) => {
      const values = item.values ?? [];
      if (values.length !== EMBEDDING_DIMENSIONS) {
        throw new Error(
          `Dimensión de embedding inesperada (${values.length}, esperada ${EMBEDDING_DIMENSIONS}).`,
        );
      }
      return normalizeL2(values);
    });
  }

  public async synthesizeGroundedAnswer(
    input: GroundedSynthesisInput,
  ): Promise<GroundedSynthesisOutput> {
    if (!this.apiKey) {
      throw new Error('GEMINI_API_KEY no está configurada en el servidor.');
    }

    const allowedIds = new Set(input.evidence.map((e) => e.id));

    const evidenceBlock =
      input.evidence.length === 0
        ? '(Sin evidencia documental adicional recuperada para esta consulta.)'
        : input.evidence
            .map(
              (item) =>
                `[ID: ${item.id}] (${item.entityType}) ${item.title}\nMeta: ${item.subtitle}\nContenido: ${item.excerpt}`,
            )
            .join('\n\n');

    const historyBlock =
      input.conversationHistory.length > 0
        ? input.conversationHistory
            .slice(-6)
            .map((turn) => `${turn.role === 'user' ? 'Usuario' : 'Asistente'}: ${turn.content}`)
            .join('\n')
        : '(Inicio de conversación)';

    const orgStatsBlock = input.organizationContext
      ? `Inventario real en UBIKA: ${input.organizationContext.totalIndexedDocuments} documentos indexados, ${input.organizationContext.totalProjects} proyectos, ${input.organizationContext.totalDecisions} decisiones y ${input.organizationContext.totalProcesses} procesos.`
      : '';

    const catalogBlock = input.workspaceCatalog
      ? [
          'CATÁLOGO REAL DE LA ORGANIZACIÓN (usa estos UUIDs exactos para update_*, delete_* o asignar ownerId/projectId):',
          `Proyectos (${input.workspaceCatalog.projects.length}): ${
            input.workspaceCatalog.projects.length > 0
              ? JSON.stringify(input.workspaceCatalog.projects.slice(0, 20))
              : '[]'
          }`,
          `Procesos (${input.workspaceCatalog.processes.length}): ${
            input.workspaceCatalog.processes.length > 0
              ? JSON.stringify(input.workspaceCatalog.processes.slice(0, 20))
              : '[]'
          }`,
          `Decisiones (${input.workspaceCatalog.decisions.length}): ${
            input.workspaceCatalog.decisions.length > 0
              ? JSON.stringify(input.workspaceCatalog.decisions.slice(0, 20))
              : '[]'
          }`,
          `Miembros (${input.workspaceCatalog.members.length}): ${
            input.workspaceCatalog.members.length > 0
              ? JSON.stringify(input.workspaceCatalog.members.slice(0, 20))
              : '[]'
          }`,
        ].join('\n')
      : '';

    const userPrompt = [
      `Organización: ${input.organizationName}${orgStatsBlock ? `\n${orgStatsBlock}` : ''}`,
      `Rol del usuario actual: ${input.userRole ?? 'member'} · Fecha actual: ${new Date().toISOString().slice(0, 10)}`,
      catalogBlock,
      `Historial reciente:\n${historyBlock}`,
      `Mensaje actual del usuario:\n${input.query}`,
      `EVIDENCIA RECUPERADA (única fuente permitida para sourcedClaims):\n${evidenceBlock}`,
    ]
      .filter(Boolean)
      .join('\n\n---\n\n');

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.chatModel)}:generateContent`;

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: SYSTEM_INSTRUCTION }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 2800,
          responseMimeType: 'application/json',
          responseSchema: GEMINI_RESPONSE_SCHEMA,
        },
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`Error en Gemini generateContent (${response.status}): ${errBody.slice(0, 240)}`);
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error('Gemini devolvió una respuesta vacía.');
    }

    const parsed = JSON.parse(rawText) as Partial<GroundedSynthesisOutput>;

    // Hallucination guard: keep ONLY verified citation IDs present in retrieved evidence
    const sanitizedClaims = Array.isArray(parsed.sourcedClaims)
      ? parsed.sourcedClaims
          .map((claim) => ({
            statement: typeof claim.statement === 'string' ? claim.statement.trim() : '',
            citationIds: Array.isArray(claim.citationIds)
              ? claim.citationIds.filter((id): id is string => typeof id === 'string' && allowedIds.has(id))
              : [],
          }))
          .filter((claim) => claim.statement.length > 0 && claim.citationIds.length > 0)
      : [];

    const sanitizedInferences = Array.isArray(parsed.inferences)
      ? parsed.inferences
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
      : [];

    const sanitizedMissing = Array.isArray(parsed.missingInformation)
      ? parsed.missingInformation
          .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
          .map((item) => item.trim())
      : [];

    const sanitizedActions =
      input.userRole === 'viewer' ? [] : sanitizeActions(parsed.actions);

    const sanitizedReport = sanitizeReport(parsed.report);

    return {
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
          ? parsed.summary.trim()
          : 'Consulta procesada sobre la evidencia disponible de la organización.',
      sourcedClaims: sanitizedClaims,
      inferences: sanitizedInferences,
      missingInformation: sanitizedMissing,
      actions: sanitizedActions,
      report: sanitizedReport,
      provider: 'gemini',
      model: this.chatModel,
    };
  }
}

export function getAIProvider(): AIProviderAdapter {
  // Extensible provider factory: default to Gemini API; swap by AI_PROVIDER env var in the future
  return new GeminiAIProvider();
}
