import {
  buildSafeCorsHeaders,
  handleWebFetchRequest,
} from '../../src/server/tallyProxyCore';

interface CloudflarePagesContext {
  request: Request;
  env?: Record<string, string | undefined>;
}

function headersToRecord(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

/**
 * Cloudflare Pages Functions catch-all for /api/tallyProxy, /api/TallyProxy, and /api/tally/*.
 * Ensures Cloudflare deploys API routes as Worker Functions rather than static assets.
 */
export async function onRequest(context: CloudflarePagesContext): Promise<Response> {
  const env = context.env || {};
  const reqHeaders = headersToRecord(context.request.headers);
  const corsHeaders = buildSafeCorsHeaders(reqHeaders, env);
  const pathname = new URL(context.request.url).pathname.replace(/\/+$/, '').toLowerCase();

  const isTallyRoute =
    pathname === '/api/tallyproxy' ||
    pathname === '/api/tally/health' ||
    pathname === '/api/tally/test' ||
    pathname === '/api/tally/sync' ||
    pathname === '/api/tally/push' ||
    pathname === '/api/tally/data';

  if (!isTallyRoute) {
    if (context.request.method.toUpperCase() === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'API_ROUTE_NOT_FOUND',
        via: 'server-proxy',
        method: context.request.method.toUpperCase(),
        path: pathname,
        summary: `API route "${pathname}" was not found.`,
        actionHint: 'Use /api/tallyProxy, /api/TallyProxy, or /api/tally/{health|test|sync|push|data}.',
      }),
      {
        status: 404,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json; charset=utf-8',
        },
      }
    );
  }

  try {
    return await handleWebFetchRequest(context.request, env);
  } catch {
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'PROXY_INTERNAL_ERROR',
        via: 'server-proxy',
        method: context.request.method.toUpperCase(),
        path: pathname,
        summary: 'An internal error occurred while processing the Tally proxy request.',
        actionHint: 'Retry the request or verify server environment settings.',
      }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json; charset=utf-8',
        },
      }
    );
  }
}
