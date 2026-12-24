import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildSafeCorsHeaders,
  handleTallyProxyRequest,
} from './src/server/tallyProxyCore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function expressTallyProxyHandler(req: Request, res: Response) {
  try {
    const query: Record<string, string | string[] | undefined> = {};
    for (const [key, value] of Object.entries(req.query || {})) {
      if (typeof value === 'string') {
        query[key] = value;
      } else if (Array.isArray(value)) {
        query[key] = value.map((item) => String(item));
      }
    }

    const headers: Record<string, string | string[] | undefined> = {};
    for (const [key, value] of Object.entries(req.headers || {})) {
      headers[key] = value;
    }

    const result = await handleTallyProxyRequest(
      {
        method: req.method,
        pathname: req.path || req.originalUrl || '/api/tallyProxy',
        query,
        body: req.body,
        headers,
      },
      process.env
    );

    for (const [headerName, headerValue] of Object.entries(result.headers)) {
      res.setHeader(headerName, headerValue);
    }

    if (result.status === 204 || result.body === null) {
      return res.status(result.status).end();
    }

    return res.status(result.status).json(result.body);
  } catch {
    return res.status(500).json({
      ok: false,
      code: 'PROXY_INTERNAL_ERROR',
      via: 'server-proxy',
      summary: 'An internal error occurred while processing the Tally proxy request.',
      actionHint: 'Retry the request or verify server environment settings.',
    });
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Support both JSON command payloads and raw TallyPrime XML envelopes (<ENVELOPE>...)
  app.use(express.json({ limit: '2mb' }));
  app.use(
    express.text({
      type: ['application/xml', 'text/xml', 'text/plain'],
      limit: '2mb',
    })
  );

  // Clean JSON responses for malformed JSON or oversized payloads (never leak stack traces)
  app.use((err: { status?: number; type?: string }, req: Request, res: Response, next: NextFunction) => {
    if (err && (err.type === 'entity.too.large' || err.status === 413)) {
      return res.status(413).json({
        ok: false,
        code: 'PAYLOAD_TOO_LARGE',
        summary: 'Request payload exceeds the 2 MB limit.',
      });
    }
    if (err && (err.type === 'entity.parse.failed' || err.status === 400)) {
      return res.status(400).json({
        ok: false,
        code: 'INVALID_JSON',
        summary: 'Malformed JSON body sent to API endpoint.',
      });
    }
    return next(err);
  });

  // Register unified TallyPrime & Cloud ERP backend routes (case-insensitive paths, all methods)
  const tallyRoutePaths = [
    '/api/tallyProxy',
    '/api/TallyProxy',
    '/api/tallyproxy',
    '/api/tally/health',
    '/api/tally/test',
    '/api/tally/sync',
    '/api/tally/push',
    '/api/tally/data',
    '/api/tally/:action',
  ];

  app.all(tallyRoutePaths, expressTallyProxyHandler);

  // Catch-all for any unmatched /api/* route so it never falls through to static HTML or returns HTTP 405
  app.use('/api', (req: Request, res: Response) => {
    const corsHeaders = buildSafeCorsHeaders(
      req.headers as Record<string, string | string[] | undefined>,
      process.env
    );
    for (const [headerName, headerValue] of Object.entries(corsHeaders)) {
      res.setHeader(headerName, headerValue);
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return res.status(404).json({
      ok: false,
      code: 'API_ROUTE_NOT_FOUND',
      path: req.originalUrl,
      summary: `API route ${req.originalUrl} was not found.`,
      actionHint: 'Use /api/tallyProxy, /api/TallyProxy, or /api/tally/{health|test|sync|push|data}.',
    });
  });

  // Mount Vite middleware in development (lazy-loaded so production never requires vite), or serve built dist/ in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[ERP Server] Running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
