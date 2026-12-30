import {
  buildSafeCorsHeaders,
  handleWebFetchRequest,
  ProxyFetchImpl,
} from './src/server/tallyProxyCore';
import {
  CloudflareSocketConnectFn,
  createCloudflareAwareFetch,
} from './src/server/cloudflareSocketFetch';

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
 * Handles /api/tallyProxy, /api/TallyProxy, and /api/tally/* directly with the
 * Web Fetch handler (GET, POST, OPTIONS), routing non-standard HTTP ports like :9472
 * over `cloudflare:sockets` TCP so Cloudflare fetch() never strips port 9472.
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
      const isTallyRoute =
        path === '/api/tallyproxy' ||
        path === '/api/tally/health' ||
        path === '/api/tally/test' ||
        path === '/api/tally/sync' ||
        path === '/api/tally/push' ||
        path === '/api/tally/data';

      if (!isTallyRoute) {
        const reqHeaders: Record<string, string> = {};
        request.headers.forEach((value, key) => {
          reqHeaders[key] = value;
        });
        const corsHeaders = buildSafeCorsHeaders(reqHeaders, stringEnv);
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
              'Use /api/tallyProxy, /api/TallyProxy, or /api/tally/{health|test|sync|push|data}.',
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

      if (!stringEnv.TALLY_XML_SERVER_URL) {
        stringEnv.TALLY_XML_SERVER_URL = 'http://103.49.124.156:9472';
      }
      if (!stringEnv.TALLY_PORTAL_URL) {
        stringEnv.TALLY_PORTAL_URL = stringEnv.TALLY_CLOUD_URL || 'https://shobhit.tallycloud.in';
      }
      if (!stringEnv.TALLY_STRICT_XML_TARGET) {
        stringEnv.TALLY_STRICT_XML_TARGET = 'true';
      }
      if (!stringEnv.TALLY_REQUIRE_TCP_SOCKET) {
        stringEnv.TALLY_REQUIRE_TCP_SOCKET = 'true';
      }

      const requireTcpSocket =
        stringEnv.TALLY_REQUIRE_TCP_SOCKET.trim().toLowerCase() !== 'false';
      const connectFn =
        customSocketConnect ||
        (customFetchImpl ? null : await resolveCloudflareSocketConnect());
      const effectiveFetch =
        customFetchImpl ||
        createCloudflareAwareFetch(connectFn, fetch, { requireTcpSocket });

      if (connectFn) {
        stringEnv.__TALLY_PROXY_TRANSPORT = 'cloudflare-sockets';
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
