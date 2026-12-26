import {
  buildSafeCorsHeaders,
  handleWebFetchRequest,
} from '../../src/server/tallyProxyCore';

/**
 * Netlify Functions v2 entrypoint handling /api/tallyProxy, /api/TallyProxy, and /api/tally/*.
 */
export default async function handler(request: Request): Promise<Response> {
  try {
    return await handleWebFetchRequest(request, process.env);
  } catch {
    const reqHeaders: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      reqHeaders[key] = value;
    });
    const pathname = new URL(request.url).pathname;
    return new Response(
      JSON.stringify({
        ok: false,
        code: 'PROXY_INTERNAL_ERROR',
        via: 'server-proxy',
        method: request.method.toUpperCase(),
        path: pathname,
        summary: 'An internal error occurred while processing the Tally proxy request.',
        actionHint: 'Retry the request or verify server environment settings.',
      }),
      {
        status: 500,
        headers: {
          ...buildSafeCorsHeaders(reqHeaders, process.env),
          'Content-Type': 'application/json; charset=utf-8',
        },
      }
    );
  }
}
