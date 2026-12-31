import {
  handleWebFetchRequest,
  ProxyFetchImpl,
} from './src/server/tallyProxyCore';
import {
  CloudflareSocketConnectFn,
  createCloudflareAwareFetch,
} from './src/server/cloudflareSocketFetch';
import {
  buildWorkerCorsHeaders,
  handleWorkerApiRequest,
} from './src/server/workerApiRoutes';

interface CloudflareAssetsBinding {
  fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
}

interface CloudflareWorkerEnv {
  ASSETS?: CloudflareAssetsBinding;
  [key: string]: unknown;
}

let cachedSocketConnect: CloudflareSocketConnectFn | null | undefined;

async function resolveCloudflareSocketConnect(): Promise<CloudflareSocketConnectFn | null> {
  if (cachedSocketConnect !== undefined) {
    return cachedSocketConnect;
  }
  try {
    const mod = (await import('cloudflare:sockets')) as {
      connect?: CloudflareSocketConnectFn;
    };
    cachedSocketConnect = typeof mod?.connect === 'function' ? mod.connect : null;
  } catch {
    cachedSocketConnect = null;
  }
  return cachedSocketConnect;
}

function extractStringEnv(env: CloudflareWorkerEnv | undefined): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (!env || typeof env !== 'object') return out;
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string') {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Cloudflare Worker entry point.
 * Handles all ERP API routes (/api/tallyProxy, /api/tally/*, /api/sales-order-sync/*,
 * /api/admin-config/*, /api/tally-history/*, /api/audit/login, /api/supabase/ensure-receiving-schema)
 * reading Tally settings strictly from Worker env vars (ALLOWED_TALLY_HOSTS,
 * TALLY_XML_SERVER_URL, ORIGIN_URL, API_BASE_URL) with zero hard-coded addresses.
 */
export default {
  async fetch(
    request: Request,
    env: CloudflareWorkerEnv = {},
    _ctx?: unknown,
    customFetchImpl?: ProxyFetchImpl,
    customSocketConnect?: CloudflareSocketConnectFn
  ): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '').toLowerCase();

    if (path === '/api' || path.startsWith('/api/')) {
      const stringEnv = extractStringEnv(env);
      const requireTcpSocket =
        String(stringEnv.TALLY_REQUIRE_TCP_SOCKET ?? 'true').trim().toLowerCase() !== 'false';
      const connectFn =
        customSocketConnect ||
        (customFetchImpl ? null : await resolveCloudflareSocketConnect());
      const effectiveFetch =
        customFetchImpl ||
        createCloudflareAwareFetch(connectFn, fetch, { requireTcpSocket });

      if (connectFn) {
        stringEnv.__TALLY_PROXY_TRANSPORT = 'cloudflare-sockets';
      }

      // 1. Handle Sales Order Sync, Admin Configuration, Tally History, Master Scan, Audit & Schema routes
      const erpRouteResponse = await handleWorkerApiRequest(request, stringEnv, effectiveFetch);
      if (erpRouteResponse) {
        return erpRouteResponse;
      }

      // 2. Handle core Tally XML Proxy routes
      const isTallyRoute =
        path === '/api/tallyproxy' ||
        path === '/api/tally/health' ||
        path === '/api/tally/test' ||
        path === '/api/tally/sync' ||
        path === '/api/tally/push' ||
        path === '/api/tally/data';

      if (!isTallyRoute) {
        const corsHeaders = buildWorkerCorsHeaders(request, stringEnv);
        if (request.method.toUpperCase() === 'OPTIONS') {
          return new Response(null, { status: 204, headers: corsHeaders });
        }
        return new Response(
          JSON.stringify({
            ok: false,
            code: 'API_ROUTE_NOT_FOUND',
            via: 'server-proxy',
            method: request.method.toUpperCase(),
            path,
            error: `API route "${path}" is not available on this deployment.`,
            summary: `API route "${path}" was not found.`,
            actionHint:
              'Use /api/tallyProxy, /api/tally/*, /api/sales-order-sync/*, /api/admin-config/*, /api/tally-history/*, /api/audit/login, or /api/supabase/ensure-receiving-schema.',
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

      // Require TALLY_XML_SERVER_URL from Worker environment variables (no hard-coded addresses)
      if (!String(stringEnv.TALLY_XML_SERVER_URL || '').trim()) {
        const corsHeaders = buildWorkerCorsHeaders(request, stringEnv, 'GET, POST, OPTIONS');
        if (request.method.toUpperCase() === 'OPTIONS') {
          return new Response(null, { status: 204, headers: corsHeaders });
        }
        return new Response(
          JSON.stringify({
            ok: false,
            code: 'TALLY_NOT_CONFIGURED',
            via: 'server-proxy',
            error:
              'TALLY_XML_SERVER_URL is not configured in Cloudflare Worker environment variables.',
            summary:
              'Tally connection settings are missing from Worker environment variables.',
            actionHint:
              'Set TALLY_XML_SERVER_URL and ALLOWED_TALLY_HOSTS in your Cloudflare Worker environment variables.',
          }),
          {
            status: 503,
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json; charset=utf-8',
            },
          }
        );
      }

      if (!stringEnv.TALLY_PORTAL_URL && stringEnv.TALLY_CLOUD_URL) {
        stringEnv.TALLY_PORTAL_URL = stringEnv.TALLY_CLOUD_URL;
      }
      if (!stringEnv.TALLY_STRICT_XML_TARGET) {
        stringEnv.TALLY_STRICT_XML_TARGET = 'true';
      }
      if (!stringEnv.TALLY_REQUIRE_TCP_SOCKET) {
        stringEnv.TALLY_REQUIRE_TCP_SOCKET = 'true';
      }

      return handleWebFetchRequest(request, stringEnv, effectiveFetch);
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === 'function') {
      const assetResponse = await env.ASSETS.fetch(request);
      if (
        assetResponse.status === 404 &&
        (request.method === 'GET' || request.method === 'HEAD') &&
        !url.pathname.includes('.')
      ) {
        return env.ASSETS.fetch(
          new Request(new URL('/index.html', url.origin).toString(), {
            method: request.method,
            headers: request.headers,
          })
        );
      }
      return assetResponse;
    }

    return new Response('Not Found', { status: 404 });
  },
};
