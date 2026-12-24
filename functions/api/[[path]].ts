import { handleWebFetchRequest } from '../../src/server/tallyProxyCore';

interface CloudflarePagesContext {
  request: Request;
  env?: Record<string, string | undefined>;
}

/**
 * Cloudflare Pages Functions catch-all for /api/tallyProxy, /api/TallyProxy, and /api/tally/*.
 * Ensures Cloudflare deploys API routes as Worker Functions rather than static assets.
 */
export async function onRequest(context: CloudflarePagesContext): Promise<Response> {
  const pathname = new URL(context.request.url).pathname.replace(/\/+$/, '').toLowerCase();
  const isTallyRoute =
    pathname === '/api/tallyproxy' ||
    pathname === '/api/tally/health' ||
    pathname === '/api/tally/test' ||
    pathname === '/api/tally/sync' ||
    pathname === '/api/tally/push' ||
    pathname === '/api/tally/data';

  if (!isTallyRoute) {
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'NOT_FOUND',
        summary: `API route "${pathname}" not found.`,
      }),
      {
        status: 404,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }

  return handleWebFetchRequest(context.request, context.env || {});
}
