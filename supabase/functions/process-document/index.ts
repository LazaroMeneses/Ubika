// Supabase Edge Function (Deno) — Server-side Document Processing Pipeline
// Deploy with: supabase functions deploy process-document
// Validates caller JWT, enforces organization membership, reads the file from
// private Storage bucket `organization-documents`, and indexes text chunks.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

interface ProcessRequestBody {
  documentId?: string;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function chunkPlainText(rawText: string, maxChars = 900, overlap = 120) {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!normalized) return [];

  const chunks: Array<{ chunk_index: number; content: string; token_count: number; metadata: Record<string, unknown> }> = [];
  let cursor = 0;
  let index = 0;

  while (cursor < normalized.length) {
    let end = Math.min(cursor + maxChars, normalized.length);
    if (end < normalized.length) {
      const breakPoint = Math.max(
        normalized.lastIndexOf('\n\n', end),
        normalized.lastIndexOf('. ', end),
      );
      if (breakPoint > cursor + Math.floor(maxChars * 0.5)) {
        end = breakPoint + 1;
      }
    }
    const slice = normalized.slice(cursor, end).trim();
    if (slice) {
      chunks.push({
        chunk_index: index++,
        content: slice,
        token_count: Math.max(1, Math.ceil(slice.split(/\s+/).length * 1.3)),
        metadata: { extractor: 'edge_text_v1' },
      });
    }
    if (end >= normalized.length) break;
    cursor = Math.max(end - overlap, cursor + 1);
  }

  return chunks;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authorization header required' }), {
        status: 401,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response(JSON.stringify({ error: 'Supabase environment not configured' }), {
        status: 500,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    // Use user-scoped client so RLS & RPC permissions remain strictly enforced
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const body = (await req.json()) as ProcessRequestBody;
    if (!body.documentId) {
      return new Response(JSON.stringify({ error: 'documentId is required' }), {
        status: 400,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const { data: doc, error: docError } = await supabase
      .from('documents')
      .select('id, organization_id, storage_path, mime_type, file_name')
      .eq('id', body.documentId)
      .is('deleted_at', null)
      .single();

    if (docError || !doc) {
      return new Response(JSON.stringify({ error: 'Document not found or access denied' }), {
        status: 404,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    if (doc.mime_type !== 'text/plain' && doc.mime_type !== 'text/markdown') {
      return new Response(
        JSON.stringify({
          error:
            'Edge worker currently extracts text/plain and text/markdown directly; PDF/DOCX extraction runs via verified parser before calling save_document_chunks.',
        }),
        { status: 422, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } },
      );
    }

    const { data: blob, error: downloadError } = await supabase.storage
      .from('organization-documents')
      .download(doc.storage_path);

    if (downloadError || !blob) {
      return new Response(JSON.stringify({ error: 'Unable to download document from Storage' }), {
        status: 500,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const text = await blob.text();
    const chunks = chunkPlainText(text);

    if (chunks.length === 0) {
      await supabase.rpc('mark_document_processing_failed', {
        p_document_id: doc.id,
        p_error_message: 'El documento no contiene texto legible para indexar.',
      });
      return new Response(JSON.stringify({ status: 'failed', reason: 'Empty text' }), {
        status: 422,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const { data: count, error: saveError } = await supabase.rpc('save_document_chunks', {
      p_document_id: doc.id,
      p_chunks: chunks,
    });

    if (saveError) {
      return new Response(JSON.stringify({ error: saveError.message }), {
        status: 400,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ status: 'indexed', chunkCount: count }), {
      status: 200,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected processing error';
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }
});
