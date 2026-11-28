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

export interface GroundedSynthesisInput {
  organizationName: string;
  query: string;
  evidence: EvidencePromptItem[];
  conversationHistory: ConversationTurn[];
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
      description: 'Resumen ejecutivo claro en español basado únicamente en la evidencia provista.',
    },
    sourcedClaims: {
      type: 'ARRAY',
      description: 'Afirmaciones concretas respaldadas directamente por las evidencias provistas.',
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
      description: 'Inferencias prudentes claramente separadas de los hechos directos.',
      items: { type: 'STRING' },
    },
    missingInformation: {
      type: 'ARRAY',
      description: 'Información relevante que no se encuentra en las evidencias provistas.',
      items: { type: 'STRING' },
    },
  },
  required: ['summary', 'sourcedClaims', 'inferences', 'missingInformation'],
};

const SYSTEM_INSTRUCTION = `Eres UBIKA Assistant, el motor de memoria empresarial de la organización.
Reglas obligatorias e inquebrantables:
1. Responde siempre en español claro, ejecutivo, preciso y sobrio.
2. NUNCA inventes hechos, fechas, responsables, pasos ni documentos que no estén explícitamente presentes en la EVIDENCIA RECUPERADA.
3. Cada elemento en "sourcedClaims" DEBE apoyarse estrictamente en uno o más IDs reales de la EVIDENCIA RECUPERADA en "citationIds".
4. Si deduces algo razonable a partir de la evidencia (por ejemplo, prioridad de riesgo o dependencia implícita), colócalo únicamente en "inferences".
5. Todo dato que falte para responder por completo (fechas ausentes, responsables sin asignar, manuales no cargados o preguntas fuera de la evidencia) DEBE listarse explícitamente en "missingInformation".
6. Si la EVIDENCIA RECUPERADA está vacía o no responde la pregunta, deja "sourcedClaims" vacío y explica honestamente qué falta documentar.`;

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

    const userPrompt = [
      `Organización: ${input.organizationName}`,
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
          temperature: 0.15,
          maxOutputTokens: 1400,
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
