import { handleWebFetchRequest } from './src/server/tallyProxyCore';

/**
 * Cloudflare Worker entry point.
 * Handles /api/tallyProxy, /api/TallyProxy and /api/tally/* directly with the
 * Web Fetch handler (no Express app.listen), so every method (GET, POST, OPTIONS) works.
 */
export default {
  async fetch(request: Request, env: Record<string, string | undefined>): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '').toLowerCase();

    if (path.startsWith('/api/')) {
      return handleWebFetchRequest(request, env);
    }

    return new Response('Not Found', { status: 404 });
  },
};
