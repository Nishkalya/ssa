import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import compression from 'compression';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildSafeCorsHeaders,
  handleTallyProxyRequest,
} from './src/server/tallyProxyCore';
import { createTallyHistoryRouter } from './src/server/tallyHistoryRoutes';
import { startTallyHistorySchedulers } from './src/server/tallyHistoryService';
import { createAdminConfigRouter } from './src/server/adminConfigRoutes';
import { createSalesOrderSyncRouter } from './src/server/salesOrderSyncRoutes';
import { startSalesOrderSyncScheduler } from './src/server/salesOrderSyncService';
import { adminConfigService } from './src/server/adminConfigService';
import { createTallyMasterScanRouter } from './src/server/tallyMasterScanService';
import { hasServerRolePermission } from './src/utils/permissions';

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
    const corsHeaders = buildSafeCorsHeaders(
      req.headers as Record<string, string | string[] | undefined>,
      process.env
    );
    for (const [headerName, headerValue] of Object.entries(corsHeaders)) {
      res.setHeader(headerName, headerValue);
    }
    return res.status(500).json({
      ok: false,
      code: 'PROXY_INTERNAL_ERROR',
      via: 'server-proxy',
      method: req.method,
      path: req.originalUrl,
      summary: 'An internal error occurred while processing the Tally proxy request.',
      actionHint: 'Retry the request or verify server environment settings.',
    });
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(compression());

  // Support JSON command payloads, form-urlencoded payloads, and raw TallyPrime XML envelopes (<ENVELOPE>...)
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));
  app.use(
    express.text({
      type: ['application/xml', 'text/xml', 'text/plain'],
      limit: '2mb',
    })
  );

  // Clean JSON responses with CORS headers for malformed JSON or oversized payloads (never leak stack traces)
  app.use((err: { status?: number; type?: string }, req: Request, res: Response, next: NextFunction) => {
    const corsHeaders = buildSafeCorsHeaders(
      req.headers as Record<string, string | string[] | undefined>,
      process.env
    );
    if (err && (err.type === 'entity.too.large' || err.status === 413)) {
      for (const [headerName, headerValue] of Object.entries(corsHeaders)) {
        res.setHeader(headerName, headerValue);
      }
      return res.status(413).json({
        ok: false,
        code: 'PAYLOAD_TOO_LARGE',
        via: 'server-proxy',
        method: req.method,
        path: req.originalUrl,
        summary: 'Request payload exceeds the 2 MB limit.',
        actionHint: 'Reduce payload size or split voucher XML batches into smaller chunks.',
      });
    }
    if (err && (err.type === 'entity.parse.failed' || err.status === 400)) {
      for (const [headerName, headerValue] of Object.entries(corsHeaders)) {
        res.setHeader(headerName, headerValue);
      }
      return res.status(400).json({
        ok: false,
        code: 'INVALID_JSON',
        via: 'server-proxy',
        method: req.method,
        path: req.originalUrl,
        summary: 'Malformed JSON body sent to API endpoint.',
        actionHint: 'Ensure your POST body is valid JSON with Content-Type: application/json or TallyPrime XML.',
      });
    }
    return next(err);
  });

  // Read-only Tally Master Scan (Stock Items + Sundry Debtors/Creditors Parties) & live DB counts
  app.use('/api/tally', createTallyMasterScanRouter());

  // Register unified TallyPrime & Cloud ERP backend routes (case-insensitive paths; core enforces GET/POST/OPTIONS and returns 405 + Allow for other methods)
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

  // Automatic server-side bootstrap for Supabase receiving-photos Storage bucket & schema RPC (when SUPABASE_SERVICE_ROLE_KEY is configured)
  app.post('/api/supabase/ensure-receiving-schema', async (req: Request, res: Response) => {
    const corsHeaders = buildSafeCorsHeaders(
      req.headers as Record<string, string | string[] | undefined>,
      process.env
    );
    for (const [headerName, headerValue] of Object.entries(corsHeaders)) {
      res.setHeader(headerName, headerValue);
    }

    const rawRole = req.headers['x-erp-user-role'];
    const reqRole = String(Array.isArray(rawRole) ? rawRole[0] : rawRole || '').trim();
    if (!hasServerRolePermission(reqRole, 'purchase_receiving.grn.add')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role cannot bootstrap receiving photo storage.',
      });
    }

    const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
      .trim()
      .replace(/\/+$/, '');
    const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

    if (!supabaseUrl || !serviceRoleKey || !supabaseUrl.startsWith('http')) {
      return res.status(200).json({
        ok: false,
        configured: false,
        bucketReady: false,
        schemaReady: false,
      });
    }

    let bucketReady = false;
    let schemaReady = false;

    const authHeaders = {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
      'Content-Type': 'application/json',
    };

    try {
      const bucketRes = await fetch(`${supabaseUrl}/storage/v1/bucket`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          id: 'receiving-photos',
          name: 'receiving-photos',
          public: true,
          file_size_limit: 10485760,
          allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
        }),
      });
      if (bucketRes.ok || bucketRes.status === 409) {
        bucketReady = true;
      }
    } catch {
      // non-fatal; client falls back cleanly
    }

    try {
      const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/ensure_receiving_photos_schema`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      if (rpcRes.ok) {
        schemaReady = true;
      }
    } catch {
      // non-fatal; client falls back cleanly
    }

    return res.status(200).json({
      ok: bucketReady || schemaReady,
      configured: true,
      bucketReady,
      schemaReady,
    });
  });

  // Tally History & Changes sync, archival, and SMTP email alert API
  app.use('/api/tally-history', createTallyHistoryRouter());

  // Admin Configuration (strict server-side Admin-only protection)
  app.use('/api/admin-config', createAdminConfigRouter());

  // Two-Way Sales Order Sync with Tally
  app.use('/api/sales-order-sync', createSalesOrderSyncRouter());

  // Login audit recording endpoint (called on ERP sign-in)
  app.post('/api/audit/login', (req: Request, res: Response) => {
    const corsHeaders = buildSafeCorsHeaders(
      req.headers as Record<string, string | string[] | undefined>,
      process.env
    );
    for (const [headerName, headerValue] of Object.entries(corsHeaders)) {
      res.setHeader(headerName, headerValue);
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      userId?: string;
      name?: string;
      role?: string;
    };
    const actor = String(body.name || body.userId || 'User').trim();
    const role = String(body.role || 'Operator').trim();
    adminConfigService.recordAuditLog({
      actor,
      action: 'auth.login',
      entity: `user:${String(body.userId || actor).trim()}`,
      oldValue: null,
      newValue: `Signed in as ${role}`,
    });
    return res.status(200).json({ ok: true });
  });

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
      via: 'server-proxy',
      method: req.method,
      path: req.originalUrl,
      summary: `API route ${req.originalUrl} was not found.`,
      actionHint:
        'Use /api/tallyProxy, /api/tally-history, /api/admin-config, /api/sales-order-sync, or /api/tally/{health|test|sync|push|data}.',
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
    app.use(
      express.static(distDir, {
        maxAge: '1y',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html') || filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    startTallyHistorySchedulers();
    startSalesOrderSyncScheduler();
    console.log(`[ERP Server] Running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
