import { handleTallyProxyRequest } from '../src/server/tallyProxyCore';

interface ServerlessNodeRequest {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

interface ServerlessNodeResponse {
  status: (code: number) => ServerlessNodeResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: unknown) => void;
  end: (chunk?: string) => void;
}

export default async function handler(
  req: ServerlessNodeRequest,
  res: ServerlessNodeResponse
): Promise<void> {
  const rawUrl = req.url || '/api/tallyProxy';
  let pathname = '/api/tallyProxy';
  const mergedQuery: Record<string, string | string[] | undefined> = { ...(req.query || {}) };

  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    pathname = parsed.pathname;
    parsed.searchParams.forEach((value, key) => {
      if (mergedQuery[key] === undefined) {
        mergedQuery[key] = value;
      }
    });
  } catch {
    pathname = rawUrl.split('?')[0] || '/api/tallyProxy';
  }

  const result = await handleTallyProxyRequest(
    {
      method: req.method || 'GET',
      pathname,
      query: mergedQuery,
      body: req.body,
      headers: req.headers,
    },
    process.env
  );

  for (const [key, value] of Object.entries(result.headers)) {
    res.setHeader(key, value);
  }

  if (result.status === 204 || result.body === null) {
    res.status(result.status).end();
    return;
  }

  res.status(result.status).json(result.body);
}
