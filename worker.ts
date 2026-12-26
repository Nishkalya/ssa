import { handleWebFetchRequest } from './src/server/tallyProxyCore';
import { handleConnectorRequest } from './src/server/connectorApi';
import { checkConnectorKey, CONNECTOR_KEY_HEADER, GateEnv } from './src/server/connectorGate';

export type CloudflareWorkerEnv = GateEnv & {
  ASSETS?: { fetch: (input: Request | string) => Promise<Response> };
  [name: string]: unknown;
};

type UpstreamFetch = (input: string, init?: RequestInit) => Promise<Response>;

const PROXY_PATH = /^\/api\/(tallyproxy|tally\/[^/]+)$/;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function handleWorkerFetch(
  request: Request,
  env: CloudflareWorkerEnv,
  fetchImpl?: UpstreamFetch
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '').toLowerCase();

  if (path === '/api' || path.startsWith('/api/')) {
    const isConnector = path === '/api/connector';
    if (!isConnector && !PROXY_PATH.test(path)) {
      return json(404, { ok: false, code: 'API_ROUTE_NOT_FOUND', summary: 'API route not found.' });
    }

    // Health stays open but reveals nothing about the Tally server when a key is required.
    const isHealth =
      request.method === 'GET' && (url.searchParams.get('action') || 'health') === 'health' && !isConnector;
    if (request.method !== 'OPTIONS') {
      const refusal = await checkConnectorKey(env, request.headers.get(CONNECTOR_KEY_HEADER) || '');
      if (refusal) {
        return isHealth ? json(200, { ok: true, proxy: 'active' }) : json(refusal.status, refusal.body);
      }
    }

    if (isConnector) return handleConnectorRequest(request, env);
    return handleWebFetchRequest(request, env as Record<string, string | undefined>, fetchImpl);
  }

  if (!env.ASSETS) return new Response('Not Found', { status: 404 });
  const asset = await env.ASSETS.fetch(request);
  if (asset.status !== 404 || request.method !== 'GET') return asset;
  return env.ASSETS.fetch(new URL('/index.html', url).toString());
}

export default {
  fetch(request: Request, env: CloudflareWorkerEnv): Promise<Response> {
    return handleWorkerFetch(request, env);
  },
};
