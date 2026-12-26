import {
  buildSafeCorsHeaders,
  handleTallyProxyRequest,
  MAX_REQUEST_BODY_BYTES,
} from '../src/server/tallyProxyCore';

interface ServerlessNodeRequest {
  method?: string;
  url?: string;
  query?: Record<string, string | string[] | undefined>;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  [Symbol.asyncIterator]?: () => AsyncIterator<Uint8Array | string>;
}

interface ServerlessNodeResponse {
  status: (code: number) => ServerlessNodeResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: unknown) => void;
  end: (chunk?: string) => void;
}

async function readStreamBodyIfMissing(
  req: ServerlessNodeRequest
): Promise<{ ok: true; body: unknown } | { ok: false; code: 'PAYLOAD_TOO_LARGE' }> {
  if (req.body !== undefined) {
    return { ok: true, body: req.body };
  }
  if (typeof req[Symbol.asyncIterator] !== 'function') {
    return { ok: true, body: undefined };
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req as AsyncIterable<Uint8Array | string>) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : Buffer.from(chunk);
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_REQUEST_BODY_BYTES) {
      return { ok: false, code: 'PAYLOAD_TOO_LARGE' };
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return { ok: true, body: undefined };
  }

  return { ok: true, body: Buffer.concat(chunks).toString('utf8') };
}

export default async function handler(
  req: ServerlessNodeRequest,
  res: ServerlessNodeResponse
): Promise<void> {
  const method = String(req.method || 'GET').toUpperCase();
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

  try {
    let body: unknown = req.body;
    if (method === 'POST') {
      const readResult = await readStreamBodyIfMissing(req);
      if (!readResult.ok) {
        const corsHeaders = buildSafeCorsHeaders(req.headers, process.env);
        for (const [key, value] of Object.entries(corsHeaders)) {
          res.setHeader(key, value);
        }
        res.status(413).json({
          ok: false,
          code: 'PAYLOAD_TOO_LARGE',
          via: 'server-proxy',
          method,
          path: pathname,
          summary: 'Request payload exceeds the 2 MB limit.',
          actionHint: 'Reduce payload size or split voucher XML batches into smaller chunks.',
        });
        return;
      }
      body = readResult.body;
    }

    const result = await handleTallyProxyRequest(
      {
        method,
        pathname,
        query: mergedQuery,
        body,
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
  } catch {
    const corsHeaders = buildSafeCorsHeaders(req.headers, process.env);
    for (const [key, value] of Object.entries(corsHeaders)) {
      res.setHeader(key, value);
    }
    res.status(500).json({
      ok: false,
      code: 'PROXY_INTERNAL_ERROR',
      via: 'server-proxy',
      method,
      path: pathname,
      summary: 'An internal error occurred while processing the Tally proxy request.',
      actionHint: 'Retry the request or verify server environment settings.',
    });
  }
}
