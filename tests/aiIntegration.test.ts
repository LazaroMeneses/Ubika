import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EMBEDDING_DIMENSIONS,
  getAIProvider,
  normalizeL2,
} from '../api/_lib/ai-provider';
import {
  verifySupabaseCaller,
  type ApiRequest,
  type ApiResponse,
} from '../api/_lib/http';
import aiHealthHandler from '../api/ai-health';
import { formatPgVectorLiteral } from '@/services/ai.service';

function createMockResponse(): {
  res: ApiResponse;
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
  ended: boolean;
} {
  const state = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    ended: false,
  };

  const res: ApiResponse = {
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    setHeader(name: string, value: string) {
      state.headers[name] = value;
    },
    json(payload: unknown) {
      state.body = payload;
    },
    end() {
      state.ended = true;
    },
  };

  return {
    res,
    get statusCode() {
      return state.statusCode;
    },
    get headers() {
      return state.headers;
    },
    get body() {
      return state.body;
    },
    get ended() {
      return state.ended;
    },
  };
}

describe('Gemini API & Vercel Serverless Routes Integration', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it('L2-normalizes vectors accurately for pgvector cosine similarity and formats literals', () => {
    const normalized = normalizeL2([3, 4]);
    expect(normalized).toEqual([0.6, 0.8]);
    expect(formatPgVectorLiteral(normalized)).toBe('[0.6,0.8]');

    // Zero vector returns safely without NaN
    expect(normalizeL2([0, 0])).toEqual([0, 0]);
  });

  it('rejects unauthenticated requests in verifySupabaseCaller before touching any AI provider', async () => {
    const missingAuth = await verifySupabaseCaller({ headers: {} });
    expect(missingAuth.caller).toBeUndefined();
    expect(missingAuth.status).toBe(401);

    const emptyBearer = await verifySupabaseCaller({
      headers: { authorization: 'Bearer   ' },
    });
    expect(emptyBearer.caller).toBeUndefined();
    expect(emptyBearer.status).toBe(401);
  });

  it('reports non-sensitive configuration status cleanly from /api/ai-health', () => {
    delete process.env.GEMINI_API_KEY;
    const mock1 = createMockResponse();
    aiHealthHandler({ method: 'GET', headers: { origin: 'https://ubika-nine.vercel.app' } }, mock1.res);

    expect(mock1.statusCode).toBe(200);
    expect(mock1.body).toEqual({
      configured: false,
      provider: 'gemini',
      chatModel: 'gemini-flash-lite-latest',
      embeddingModel: 'gemini-embedding-001',
      vectorDimensions: EMBEDDING_DIMENSIONS,
    });
    expect(JSON.stringify(mock1.body)).not.toContain('API_KEY');

    // Method not allowed guard
    const mock2 = createMockResponse();
    aiHealthHandler({ method: 'POST', headers: {} } as ApiRequest, mock2.res);
    expect(mock2.statusCode).toBe(405);

    // CORS preflight (Capacitor iOS & Android WebView origins)
    const mock3 = createMockResponse();
    aiHealthHandler({ method: 'OPTIONS', headers: { origin: 'capacitor://localhost' } }, mock3.res);
    expect(mock3.statusCode).toBe(204);
    expect(mock3.headers['Access-Control-Allow-Origin']).toBe('capacitor://localhost');
    expect(mock3.ended).toBe(true);

    const mock4 = createMockResponse();
    aiHealthHandler({ method: 'OPTIONS', headers: { origin: 'https://localhost' } }, mock4.res);
    expect(mock4.statusCode).toBe(204);
    expect(mock4.headers['Access-Control-Allow-Origin']).toBe('https://localhost');
    expect(mock4.ended).toBe(true);
  });

  it('enforces hallucination guard by stripping fabricated citationIds from Gemini responses', async () => {
    process.env.GEMINI_API_KEY = 'test-server-only-key';

    const fakeGeminiPayload = {
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  summary: 'El manual indica solicitar accesos 48h antes.',
                  sourcedClaims: [
                    {
                      statement: 'Los accesos TI se solicitan 48 horas antes del ingreso.',
                      citationIds: ['chunk:chk-1', 'chunk:INVENTADO-999'],
                    },
                    {
                      statement: 'Afirmación sin respaldo real inventada por el modelo.',
                      citationIds: ['chunk:FABRICADO'],
                    },
                  ],
                  inferences: ['Conviene iniciar la solicitud al firmar la oferta.'],
                  missingInformation: ['No se especifica el responsable suplente en vacaciones.'],
                }),
              },
            ],
          },
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(fakeGeminiPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const provider = getAIProvider();
    const result = await provider.synthesizeGroundedAnswer({
      organizationName: 'Acme Operaciones',
      query: '¿Cómo incorporamos a un empleado?',
      evidence: [
        {
          id: 'chunk:chk-1',
          entityType: 'document',
          title: 'Manual Onboarding',
          subtitle: 'Documento · manual.pdf',
          excerpt: 'Solicitar accesos TI 48 horas antes del ingreso.',
        },
      ],
      conversationHistory: [],
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toContain('gemini-flash-lite-latest:generateContent');
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('test-server-only-key');

    // Only valid citation IDs survive; claims with zero valid IDs are stripped completely
    expect(result.sourcedClaims).toHaveLength(1);
    expect(result.sourcedClaims[0]?.citationIds).toEqual(['chunk:chk-1']);
    expect(result.inferences).toEqual(['Conviene iniciar la solicitud al firmar la oferta.']);
    expect(result.missingInformation).toEqual([
      'No se especifica el responsable suplente en vacaciones.',
    ]);
    expect(result.provider).toBe('gemini');
    expect(result.model).toBe('gemini-flash-lite-latest');
  });

  it('normalizes 1536-dim embeddings returned by Gemini batchEmbedContents', async () => {
    process.env.GEMINI_API_KEY = 'test-server-only-key';
    const rawVector = Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i === 0 ? 3 : i === 1 ? 4 : 0));

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          embeddings: [{ values: rawVector }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const provider = getAIProvider();
    const vectors = await provider.embedTexts(['Manual de incorporación'], 'document');
    expect(vectors).toHaveLength(1);
    expect(vectors[0]).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(vectors[0]?.[0]).toBe(0.6);
    expect(vectors[0]?.[1]).toBe(0.8);
  });
});
