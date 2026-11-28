// Supabase Edge Function (Deno) — Authenticated Read-Only Proxy for Mycelium `services/memory-api`
// Deploy with: supabase functions deploy mycelium-proxy
// Required Edge Function Secrets (NEVER expose in VITE_* client env):
//   supabase secrets set MYCELIUM_API_URL=http://<host>:8765
//   supabase secrets set MEMORY_API_TOKEN=<bearer-token>
//
// Whitelisted verified read-only endpoints from `mycelium-hq/ai-brain-starter/services/memory-api`:
//   GET  /healthz
//   GET  /search
//   GET  /node/{node_id}
//   GET  /neighbors/{node_id}
//   GET  /path
//   GET  /community/{node_id}
//   GET  /top-nodes
//   POST /subgraph

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const ALLOWED_GET_PATTERNS: RegExp[] = [
  /^\/healthz$/,
  /^\/search$/,
  /^\/node\/[^/]+$/,
  /^\/neighbors\/[^/]+$/,
  /^\/path$/,
  /^\/community\/[^/]+$/,
  /^\/top-nodes$/,
];

function isAllowedUpstreamRoute(method: string, subPath: string): boolean {
  if (method === 'GET') {
    return ALLOWED_GET_PATTERNS.some((pattern) => pattern.test(subPath));
  }
  if (method === 'POST') {
    return subPath === '/subgraph';
  }
  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authentication required' }), {
        status: 401,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const myceliumBaseUrl = Deno.env.get('MYCELIUM_API_URL')?.replace(/\/+$/, '');
    const myceliumToken = Deno.env.get('MEMORY_API_TOKEN');

    if (!supabaseUrl || !supabaseAnonKey) {
      return new Response(JSON.stringify({ error: 'Supabase runtime env missing' }), {
        status: 500,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    if (!myceliumBaseUrl || !myceliumToken) {
      return new Response(
        JSON.stringify({
          error:
            'Mycelium proxy pending configuration: set MYCELIUM_API_URL and MEMORY_API_TOKEN in Supabase Edge Function Secrets.',
        }),
        {
          status: 503,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        },
      );
    }

    // Verify caller JWT against Supabase Auth
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid or expired user session' }), {
        status: 401,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    const incomingUrl = new URL(req.url);
    const marker = '/mycelium-proxy';
    const markerIndex = incomingUrl.pathname.indexOf(marker);
    const subPath =
      markerIndex >= 0
        ? incomingUrl.pathname.slice(markerIndex + marker.length) || '/healthz'
        : '/healthz';

    if (!isAllowedUpstreamRoute(req.method, subPath)) {
      return new Response(
        JSON.stringify({
          error: `Unsupported Mycelium endpoint (${req.method} ${subPath}). Only verified read-only endpoints are permitted.`,
        }),
        {
          status: 403,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        },
      );
    }

    // Force `team` scope for organizational queries when omitted
    const upstreamParams = new URLSearchParams(incomingUrl.search);
    if (subPath !== '/healthz' && !upstreamParams.has('scope')) {
      upstreamParams.set('scope', 'team');
    }

    const querySuffix = upstreamParams.toString() ? `?${upstreamParams.toString()}` : '';
    const upstreamUrl = `${myceliumBaseUrl}${subPath}${querySuffix}`;

    const upstreamHeaders = new Headers({ Accept: 'application/json' });
    if (subPath !== '/healthz') {
      upstreamHeaders.set('Authorization', `Bearer ${myceliumToken}`);
    }

    let bodyText: string | undefined;
    if (req.method === 'POST') {
      upstreamHeaders.set('Content-Type', 'application/json');
      bodyText = await req.text();
    }

    const upstreamResponse = await fetch(upstreamUrl, {
      method: req.method,
      headers: upstreamHeaders,
      body: bodyText,
    });

    const responseText = await upstreamResponse.text();
    return new Response(responseText, {
      status: upstreamResponse.status,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': upstreamResponse.headers.get('Content-Type') ?? 'application/json',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected proxy error';
    return new Response(JSON.stringify({ error: message }), {
      status: 502,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    });
  }
});
