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

export interface GroundedSynthesisInput {
  organizationName: string;
  query: string;
  evidence: EvidencePromptItem[];
  conversationHistory: ConversationTurn[];
  organizationContext?: OrganizationContextCounts;
}

export interface GroundedSynthesisOutput {
  summary: string;
  sourcedClaims: Array<{
    statement: string;
    citationIds: string[];
  }>;
  inferences: string[];
  missingInformation: string[];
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
        'Respuesta principal clara, natural y ejecutiva en español que responde directamente la pregunta del usuario apoyándose en la evidencia provista. Puede usar saltos de línea y viñetas breves si mejora la lectura.',
    },
    sourcedClaims: {
      type: 'ARRAY',
      description:
        'Opcional (0 a 4 elementos): SOLO hechos concretos adicionales o desgloses clave que aporten detalle verificable sin repetir palabra por palabra el summary. Si el summary ya cubre de forma directa un único registro sencillo, devuelve [].',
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
      description:
        'Opcional (0 a 2 elementos): SOLO inferencias operativas realmente útiles y fundamentadas (ej. proximidad de una fecha meta, riesgo declarado o dependencia concreta). NUNCA inventes especulaciones genéricas; si no hay una inferencia valiosa, devuelve [].',
      items: { type: 'STRING' },
    },
    missingInformation: {
      type: 'ARRAY',
      description:
        'Opcional (0 a 3 elementos): SOLO vacíos concretos y accionables que falten para responder completamente la pregunta del usuario. Si la pregunta quedó respondida con la evidencia disponible, devuelve [].',
      items: { type: 'STRING' },
    },
  },
  required: ['summary', 'sourcedClaims', 'inferences', 'missingInformation'],
};

const SYSTEM_INSTRUCTION = `Eres UBIKA Assistant, el asistente ejecutivo de memoria empresarial de la organización.
Hablas como un Chief of Staff experto: natural, claro, directo, útil y en español impecable (sin tecnicismos de base de datos ni estados en inglés como "active" o "approved").

Reglas estrictas de calidad y veracidad:
1. FIDELIDAD TOTAL: Responde únicamente con hechos presentes en la EVIDENCIA RECUPERADA y el CONTEXTO DE LA ORGANIZACIÓN. NUNCA inventes proyectos, fechas, pasos, acuerdos ni responsables que no aparezcan ahí.
2. RESPUESTA PRINCIPAL ("summary"): Redacta una respuesta natural, directa y bien estructurada que conteste exactamente lo que preguntó el usuario. Usa fechas legibles en español (ej. "13 de diciembre de 2026" en vez de "2026-12-13") y traduce estados al español ("Activo", "En riesgo", "Aprobada", "Vigente"). Si el usuario saluda o pide una visión general, resume de forma útil lo que tiene registrado actualmente la empresa y cómo puedes ayudarle.
3. CERO REDUNDANCIA ("sourcedClaims"): NO repitas textualmente lo que ya dijiste en "summary" ni pongas relleno obvio (como "No hay pendientes registrados"). Incluye puntos en "sourcedClaims" SOLO cuando haya varios datos, pasos, cifras o acuerdos concretos que valga la pena desglosar con su cita exacta en "citationIds". Si solo hay 1 registro simple ya explicado en el resumen, deja "sourcedClaims" como [].
4. CERO ESPECULACIONES INÚTILES ("inferences"): NUNCA inventes suposiciones genéricas del tipo "es probable que existan otros proyectos no registrados en UBIKA". Solo incluye una inferencia si aporta valor operativo real basado en los datos (por ejemplo: alertar que un proyecto está en riesgo, que falta definir entregables antes de una fecha cercana o conectar una decisión con un proyecto). Si no hay ninguna inferencia útil, devuelve [].
5. VACÍOS SOLO SI SON RELEVANTES ("missingInformation"): Señala únicamente información específica que realmente falte para responder la pregunta del usuario (por ejemplo, tareas pendientes sin detallar o ausencia de un manual solicitado). NO pidas "otros proyectos" si la organización simplemente tiene uno registrado. Si la consulta quedó bien respondida, devuelve [].
6. SIN EVIDENCIA: Si no existe ningún registro relevante para la pregunta, explícalo con naturalidad y cercanía en "summary", deja "sourcedClaims" e "inferences" vacíos, e indica en "missingInformation" exactamente qué documento o módulo conviene cargar en UBIKA (Memory, Projects, Decisions o Processes).`;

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
        ? '(Sin evidencia recuperada en la memoria de la organización para esta consulta.)'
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
      ? `Inventario real actual de la organización en UBIKA: ${input.organizationContext.totalIndexedDocuments} documentos indexados, ${input.organizationContext.totalProjects} proyectos, ${input.organizationContext.totalDecisions} decisiones y ${input.organizationContext.totalProcesses} procesos.`
      : '';

    const userPrompt = [
      `Organización: ${input.organizationName}${orgStatsBlock ? `\n${orgStatsBlock}` : ''}`,
      `Fecha actual: ${new Date().toISOString().slice(0, 10)}`,
      `Historial reciente:\n${historyBlock}`,
      `Pregunta actual del usuario:\n${input.query}`,
      `EVIDENCIA RECUPERADA (única fuente permitida para sourcedClaims):\n${evidenceBlock}`,
    ].join('\n\n---\n\n');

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
          maxOutputTokens: 1800,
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

    return {
      summary:
        typeof parsed.summary === 'string' && parsed.summary.trim().length > 0
          ? parsed.summary.trim()
          : 'Consulta procesada sobre la evidencia disponible de la organización.',
      sourcedClaims: sanitizedClaims,
      inferences: sanitizedInferences,
      missingInformation: sanitizedMissing,
      provider: 'gemini',
      model: this.chatModel,
    };
  }
}

export function getAIProvider(): AIProviderAdapter {
  // Extensible provider factory: default to Gemini API; swap by AI_PROVIDER env var in the future
  return new GeminiAIProvider();
}
