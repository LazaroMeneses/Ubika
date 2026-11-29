import {
  applyCorsHeaders,
  readJsonBody,
  verifySupabaseCaller,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

interface MeetingExtractRequestBody {
  organizationId?: string;
  organizationName?: string;
  rawNotes?: string;
  meetingTitle?: string;
}

const MEETING_EXTRACTION_SCHEMA = {
  type: 'OBJECT',
  properties: {
    documentTitle: {
      type: 'STRING',
      description: 'Título ejecutivo claro para el acta o nota operativa.',
    },
    category: {
      type: 'STRING',
      enum: [
        'Decisiones y Actas',
        'Operaciones',
        'Proyectos',
        'Tecnología',
        'Finanzas y Legal',
        'RRHH y Talento',
        'General',
      ],
      description: 'Categoría oficial de UBIKA Memory.',
    },
    tags: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'De 2 a 5 etiquetas cortas en minúscula.',
    },
    executiveSummary: {
      type: 'STRING',
      description: 'Resumen ejecutivo de 2 a 3 oraciones sobre lo acordado.',
    },
    structuredMarkdown: {
      type: 'STRING',
      description:
        'Documento completo en Markdown bien estructurado con contexto, puntos clave, decisiones, riesgos y próximos pasos.',
    },
    decisions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          description: { type: 'STRING' },
          rationale: { type: 'STRING' },
          expectedOutcome: { type: 'STRING' },
          status: { type: 'STRING', enum: ['approved', 'proposed'] },
        },
        required: ['title', 'description', 'rationale', 'status'],
      },
    },
    projects: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          code: { type: 'STRING' },
          description: { type: 'STRING' },
          status: { type: 'STRING', enum: ['planning', 'active', 'at_risk'] },
          priority: { type: 'STRING', enum: ['low', 'medium', 'high', 'critical'] },
          pendingItems: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['name', 'description', 'status', 'priority', 'pendingItems'],
      },
    },
    processes: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          category: { type: 'STRING' },
          summary: { type: 'STRING' },
          steps: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: ['title', 'category', 'summary', 'steps'],
      },
    },
  },
  required: [
    'documentTitle',
    'category',
    'tags',
    'executiveSummary',
    'structuredMarkdown',
    'decisions',
    'projects',
    'processes',
  ],
};

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  applyCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const authCheck = await verifySupabaseCaller(req);
  if (!authCheck.caller) {
    res.status(authCheck.status ?? 401).json({ error: authCheck.error ?? 'Unauthorized' });
    return;
  }

  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  const chatModel = (process.env.GEMINI_CHAT_MODEL ?? 'gemini-flash-lite-latest').trim();
  if (!apiKey) {
    res.status(503).json({
      code: 'AI_NOT_CONFIGURED',
      error: 'GEMINI_API_KEY no está configurada en el servidor.',
    });
    return;
  }

  const body = readJsonBody<MeetingExtractRequestBody>(req);
  const organizationId = body?.organizationId?.trim();
  const rawNotes = body?.rawNotes?.trim();

  if (!organizationId || !rawNotes || rawNotes.length < 15) {
    res.status(400).json({
      error: 'Debes proporcionar organizationId y al menos una nota o transcripción válida.',
    });
    return;
  }

  const { data: membershipRow, error: memberErr } = await authCheck.caller.supabase
    .from('organization_members')
    .select('role')
    .eq('organization_id', organizationId)
    .eq('user_id', authCheck.caller.userId)
    .maybeSingle();

  if (memberErr || !membershipRow) {
    res.status(403).json({ error: 'No tienes acceso a esta organización.' });
    return;
  }

  if (membershipRow.role === 'viewer') {
    res.status(403).json({ error: 'El rol Lector no puede ingerir actas ni crear registros.' });
    return;
  }

  const systemPrompt = [
    'Eres el motor de captura de Memoria Empresarial de UBIKA.',
    'Transforma transcripciones de voz o notas desordenadas de reunión en conocimiento estructurado en español neutro profesional.',
    'REGLAS ESTRICTAS:',
    '1. NO inventes cifras ni acuerdos que no estén sustentados en la nota del usuario.',
    '2. Genera un documento Markdown limpio y completo (`structuredMarkdown`) listo para indexarse en la memoria vectorial.',
    '3. Extrae únicamente las decisiones, proyectos y procesos operativos que realmente se desprendan del texto.',
    '4. Si un proyecto presenta bloqueos o urgencia explícita, usa status="at_risk" y priority="high" o "critical".',
  ].join('\n');

  const userPrompt = [
    `Organización: ${body?.organizationName?.trim() || 'Organización'}`,
    body?.meetingTitle?.trim() ? `Título sugerido: ${body.meetingTitle.trim()}` : '',
    `Fecha de captura: ${new Date().toISOString().slice(0, 10)}`,
    `Notas / transcripción en bruto:\n${rawNotes.slice(0, 12000)}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chatModel)}:generateContent`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 2600,
          responseMimeType: 'application/json',
          responseSchema: MEETING_EXTRACTION_SCHEMA,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      res.status(502).json({
        error: `Error al estructurar acta con Gemini (${response.status}): ${errText.slice(0, 180)}`,
      });
      return;
    }

    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawJson = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) {
      res.status(502).json({ error: 'Gemini devolvió una extracción vacía.' });
      return;
    }

    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    res.status(200).json({
      ...parsed,
      provider: 'gemini',
      model: chatModel,
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Error inesperado extrayendo memoria de reunión.',
    });
  }
}
