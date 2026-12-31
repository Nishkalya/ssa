import { Router, Request, Response } from 'express';
import { buildSafeCorsHeaders } from './tallyProxyCore';
import { tallyHistoryService } from './tallyHistoryService';
import { TallyHistorySettingsUpdateInput } from '../types/tallyHistory';
import { hasServerRolePermission } from '../utils/permissions';

function applyCors(req: Request, res: Response): void {
  const corsHeaders = buildSafeCorsHeaders(
    req.headers as Record<string, string | string[] | undefined>,
    process.env
  );
  // Allow custom ERP role header on same-origin / allowed-origin requests
  corsHeaders['Access-Control-Allow-Headers'] =
    'Content-Type, Accept, X-Requested-With, Authorization, X-ERP-User-Role, X-ERP-User-Id';
  for (const [key, val] of Object.entries(corsHeaders)) {
    res.setHeader(key, val);
  }
}

function getRequestRole(req: Request): string {
  const rawRole = req.headers['x-erp-user-role'];
  return String(Array.isArray(rawRole) ? rawRole[0] : rawRole || '').trim();
}

function isAdminRequest(req: Request): boolean {
  return getRequestRole(req).toLowerCase() === 'admin';
}

export function createTallyHistoryRouter(): Router {
  const router = Router();

  router.use((req: Request, res: Response, next) => {
    applyCors(req, res);
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  // GET /api/tally-history/state — returns recent changes, connection status, public settings, sync & email logs
  router.get('/state', (req: Request, res: Response) => {
    const role = getRequestRole(req);
    if (role && !hasServerRolePermission(role, 'tally_data_view.history_changes.view')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role cannot view Tally History & Changes.',
      });
    }
    try {
      return res.status(200).json(tallyHistoryService.getState());
    } catch {
      return res.status(500).json({
        ok: false,
        error: 'Failed to load Tally History state.',
      });
    }
  });

  // POST /api/tally-history/sync — triggers an immediate Alter ID incremental sync poll
  router.post('/sync', async (req: Request, res: Response) => {
    const role = getRequestRole(req);
    if (!hasServerRolePermission(role, 'tally_data_view.history_changes.sync')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role is not permitted to trigger Tally History sync.',
      });
    }
    try {
      const result = await tallyHistoryService.runAlterIdSync();
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({
        ok: false,
        error: 'Failed to execute Tally Alter ID sync.',
      });
    }
  });

  // POST /api/tally-history/reconcile — triggers immediate GUID reconciliation to detect deletions
  router.post('/reconcile', async (req: Request, res: Response) => {
    const role = getRequestRole(req);
    if (!hasServerRolePermission(role, 'tally_data_view.history_changes.sync')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role is not permitted to run GUID reconciliation.',
      });
    }
    try {
      const result = await tallyHistoryService.runGuidReconciliation();
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({
        ok: false,
        error: 'Failed to execute GUID reconciliation.',
      });
    }
  });

  // POST /api/tally-history/archive — archives records older than 2 years to archive table
  router.post('/archive', (req: Request, res: Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({
        ok: false,
        error: 'Admin role required to run history archival.',
      });
    }
    try {
      const result = tallyHistoryService.runArchiveSweep();
      return res.status(200).json({ ok: true, ...result });
    } catch {
      return res.status(500).json({
        ok: false,
        error: 'Failed to archive old history records.',
      });
    }
  });

  // POST /api/tally-history/settings — Admin only: update sync interval, risk threshold, recipients, SMTP settings
  router.post('/settings', (req: Request, res: Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({
        ok: false,
        error: 'Admin role required to update Tally History and SMTP settings.',
      });
    }
    try {
      const payload = (req.body && typeof req.body === 'object'
        ? req.body
        : {}) as TallyHistorySettingsUpdateInput;
      const result = tallyHistoryService.updateSettings(payload);
      if (!result.ok) {
        return res.status(400).json(result);
      }
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({
        ok: false,
        error: 'Failed to update Tally History settings.',
      });
    }
  });

  // POST /api/tally-history/test-email — Admin only: sends a live SMTP test alert email
  router.post('/test-email', async (req: Request, res: Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({
        ok: false,
        error: 'Admin role required to send test emails.',
      });
    }
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
        recipient?: string;
      };
      const result = await tallyHistoryService.sendTestEmail(body.recipient);
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({
        ok: false,
        error: 'Failed to send test email.',
      });
    }
  });

  // POST /api/tally-history/retry-emails — Admin only: retries failed/queued emails
  router.post('/retry-emails', async (req: Request, res: Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({
        ok: false,
        error: 'Admin role required to retry queued emails.',
      });
    }
    try {
      const result = await tallyHistoryService.retryFailedEmails();
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({
        ok: false,
        error: 'Failed to retry queued emails.',
      });
    }
  });

  // POST /api/tally-history/flush-digest — Admin only: flushes pending 15-min digest immediately
  router.post('/flush-digest', async (req: Request, res: Response) => {
    if (!isAdminRequest(req)) {
      return res.status(403).json({
        ok: false,
        error: 'Admin role required to flush email digest.',
      });
    }
    try {
      const result = await tallyHistoryService.flushDigestQueue();
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({
        ok: false,
        error: 'Failed to flush digest queue.',
      });
    }
  });

  return router;
}
