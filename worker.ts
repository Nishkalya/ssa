import { handleWebFetchRequest, ProxyFetchImpl } from './src/server/tallyProxyCore';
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
    customFetchImpl?: ProxyFetchImpl
  ): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '').toLowerCase();

    if (path === '/api' || path.startsWith('/api/')) {
      const stringEnv = extractStringEnv(env);
      const connectFn = customFetchImpl ? null : await resolveCloudflareSocketConnect();
      const effectiveFetch = customFetchImpl || createCloudflareAwareFetch(connectFn, fetch);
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
