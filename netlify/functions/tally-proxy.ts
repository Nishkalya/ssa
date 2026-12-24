import { handleWebFetchRequest } from '../../src/server/tallyProxyCore';

/**
 * Netlify Functions v2 entrypoint handling /api/tallyProxy, /api/TallyProxy, and /api/tally/*.
 */
export default async function handler(request: Request): Promise<Response> {
  return handleWebFetchRequest(request, process.env);
}
