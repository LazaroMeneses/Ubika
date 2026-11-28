import { getAIProvider } from './_lib/ai-provider.js';
import {
  applyCorsHeaders,
  readJsonBody,
  verifySupabaseCaller,
  type ApiRequest,
  type ApiResponse,
} from './_lib/http.js';

interface EmbeddingsRequestBody {
  texts?: unknown;
  taskType?: 'document' | 'query';
}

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

  const provider = getAIProvider();
  const status = provider.getStatus();
  if (!status.configured) {
    res.status(503).json({
      code: 'AI_NOT_CONFIGURED',
      error: 'GEMINI_API_KEY no está configurada en las variables de servidor de Vercel.',
    });
    return;
  }

  const body = readJsonBody<EmbeddingsRequestBody>(req);
  if (
    !body ||
    !Array.isArray(body.texts) ||
    body.texts.length === 0 ||
    body.texts.length > 40
  ) {
    res.status(400).json({ error: 'Envía entre 1 y 40 textos válidos para generar embeddings.' });
    return;
  }

  const cleanTexts = body.texts
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim());

  if (cleanTexts.length === 0) {
    res.status(400).json({ error: 'Todos los textos enviados están vacíos.' });
    return;
  }

  const taskType = body.taskType === 'document' ? 'document' : 'query';

  try {
    const embeddings = await provider.embedTexts(cleanTexts, taskType);
    res.status(200).json({
      embeddings,
      provider: status.provider,
      model: status.embeddingModel,
      dimensions: status.vectorDimensions,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error generando embeddings.';
    res.status(502).json({ error: message });
  }
}
