import { Router, Request, Response } from 'express';
import { buildSafeCorsHeaders } from './tallyProxyCore';
import { adminConfigService } from './adminConfigService';
import { tallyHistoryService } from './tallyHistoryService';
import { salesOrderSyncService } from './salesOrderSyncService';
import { AdminSettingsUpdatePayload } from '../types/adminAndSalesSync';

function applyCors(req: Request, res: Response): void {
  const corsHeaders = buildSafeCorsHeaders(
    req.headers as Record<string, string | string[] | undefined>,
    process.env
  );
  corsHeaders['Access-Control-Allow-Headers'] =
    'Content-Type, Accept, X-Requested-With, Authorization, X-ERP-User-Role, X-ERP-User-Id, X-ERP-User-Name';
  for (const [key, val] of Object.entries(corsHeaders)) {
    res.setHeader(key, val);
  }
}

function getHeader(req: Request, name: string): string {
  const raw = req.headers[name.toLowerCase()];
  if (Array.isArray(raw)) return String(raw[0] || '').trim();
  return String(raw || '').trim();
}

function isStrictAdmin(req: Request): boolean {
  const role = getHeader(req, 'x-erp-user-role').toLowerCase();
  return role === 'admin';
}

function getActor(req: Request): string {
  return (
    getHeader(req, 'x-erp-user-name') ||
    getHeader(req, 'x-erp-user-id') ||
    'Admin'
  );
}

async function buildAdminStatePayload() {
  const historyMetrics = tallyHistoryService.getHealthMetrics();
  const health = await adminConfigService.buildSystemHealth({
    tallyOnlineFromSync:
      historyMetrics.tallyOnline || salesOrderSyncService.isTallyOnline(),
    lastSyncAt: historyMetrics.lastSyncAt,
    lastSalesOrderSyncAt: salesOrderSyncService.getLastSyncAt(),
    pendingEmailQueueCount: historyMetrics.pendingEmailQueueCount,
    failedSyncCount:
      historyMetrics.failedSyncCount + salesOrderSyncService.getFailedSyncCount(),
  });

  return {
    ok: true,
    settings: adminConfigService.getPublicSettings(),
    settingRows: adminConfigService.getSettingRowsPublic(),
    users: adminConfigService.getUsers(),
    auditLogs: adminConfigService.getAuditLogs(),
    health,
    lastSyncRunSummary: historyMetrics.lastSyncRunSummary,
  };
}

export function createAdminConfigRouter(): Router {
  const router = Router();

  router.use((req: Request, res: Response, next) => {
    applyCors(req, res);
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    // STRICT server-side Admin-only enforcement on EVERY Admin Configuration route
    if (!isStrictAdmin(req)) {
      return res.status(403).json({
        ok: false,
        code: 'ADMIN_ONLY_FORBIDDEN',
        error: 'Access denied. Admin Configuration is restricted to users with the Admin role.',
      });
    }
    return next();
  });

  // GET /api/admin-config/state
  router.get('/state', async (_req: Request, res: Response) => {
    try {
      const payload = await buildAdminStatePayload();
      return res.status(200).json(payload);
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to load Admin Configuration state.' });
    }
  });

  // POST /api/admin-config/settings
  router.post('/settings', async (req: Request, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object'
        ? req.body
        : {}) as AdminSettingsUpdatePayload;
      const result = adminConfigService.updateSettings(body, getActor(req));
      if (!result.ok) {
        return res.status(400).json({ ok: false, error: result.error });
      }
      const state = await buildAdminStatePayload();
      return res.status(200).json({ ...state, message: 'Settings saved.' });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to save Admin Configuration settings.' });
    }
  });

  // POST /api/admin-config/test-connection
  router.post('/test-connection', async (req: Request, res: Response) => {
    try {
      const testResult = await adminConfigService.testTallyConnection(getActor(req));
      const state = await buildAdminStatePayload();
      return res.status(200).json({
        ok: testResult.ok,
        testResult,
        state,
      });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to test Tally connection.' });
    }
  });

  // POST /api/admin-config/sync-now
  router.post('/sync-now', async (req: Request, res: Response) => {
    try {
      const actor = getActor(req);
      const historyResult = await tallyHistoryService.runAlterIdSync(actor);
      const soResult = await salesOrderSyncService.syncTallyToErp({
        dryRun: false,
        actor,
      });
      const state = await buildAdminStatePayload();
      return res.status(200).json({
        ok: historyResult.ok || soResult.ok,
        historyMessage: historyResult.log.message,
        salesOrderMessage: soResult.message,
        state,
      });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to trigger manual sync.' });
    }
  });

  // POST /api/admin-config/users
  router.post('/users', async (req: Request, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        name?: string;
        userId?: string;
        role?: 'Admin' | 'Operator' | 'Viewer';
      };
      const result = adminConfigService.addUser(
        {
          name: body.name || '',
          userId: body.userId || '',
          role: body.role || 'Operator',
        },
        getActor(req)
      );
      if (!result.ok) {
        return res.status(400).json({ ok: false, error: result.error });
      }
      const state = await buildAdminStatePayload();
      return res.status(201).json({ ...state, user: result.user });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to create user.' });
    }
  });

  // PATCH /api/admin-config/users/:id
  router.patch('/users/:id', async (req: Request, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        role?: 'Admin' | 'Operator' | 'Viewer';
        status?: 'Active' | 'Disabled';
      };
      const result = adminConfigService.updateUser(req.params.id, body, getActor(req));
      if (!result.ok) {
        return res.status(400).json({ ok: false, error: result.error });
      }
      const state = await buildAdminStatePayload();
      return res.status(200).json({ ...state, user: result.user });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to update user.' });
    }
  });

  // POST /api/admin-config/test-email
  router.post('/test-email', async (req: Request, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        recipient?: string;
      };
      const result = await tallyHistoryService.sendTestEmail(body.recipient, getActor(req));
      const state = await buildAdminStatePayload();
      return res.status(200).json({ ok: result.ok, message: result.message, state });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to send test email.' });
    }
  });

  // POST /api/admin-config/retry-emails
  router.post('/retry-emails', async (_req: Request, res: Response) => {
    try {
      const result = await tallyHistoryService.retryFailedEmails();
      const state = await buildAdminStatePayload();
      return res.status(200).json({
        ok: true,
        retried: result.retried,
        sent: result.sent,
        remaining: result.remaining,
        state,
      });
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to retry email queue.' });
    }
  });

  return router;
}
