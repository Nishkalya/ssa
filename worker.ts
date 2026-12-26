import { handleWebFetchRequest } from './src/server/tallyProxyCore';

interface CloudflareAssetsBinding {
  fetch: (request: Request | string, init?: RequestInit) => Promise<Response>;
}

interface CloudflareWorkerEnv {
  ASSETS?: CloudflareAssetsBinding;
  [key: string]: unknown;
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
 * Web Fetch handler (GET, POST, OPTIONS) and serves built frontend assets via env.ASSETS.
 */
export default {
  async fetch(request: Request, env: CloudflareWorkerEnv = {}): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '').toLowerCase();

    if (path === '/api' || path.startsWith('/api/')) {
      return handleWebFetchRequest(request, extractStringEnv(env));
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
