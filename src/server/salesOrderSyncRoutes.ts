import { Router, Request, Response } from 'express';
import { buildSafeCorsHeaders } from './tallyProxyCore';
import { salesOrderSyncService } from './salesOrderSyncService';
import { CreateSyncedSalesOrderInput } from '../types/adminAndSalesSync';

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

function canMutateOrders(req: Request): boolean {
  const role = getHeader(req, 'x-erp-user-role').toLowerCase();
  // Viewer is strictly read-only; Admin and Operator (and existing operational roles) may create/push/sync
  if (!role || role === 'viewer') return false;
  return true;
}

function getActor(req: Request): string {
  return (
    getHeader(req, 'x-erp-user-name') ||
    getHeader(req, 'x-erp-user-id') ||
    'Operator'
  );
}

export function createSalesOrderSyncRouter(): Router {
  const router = Router();

  router.use((req: Request, res: Response, next) => {
    applyCors(req, res);
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  // GET /api/sales-order-sync/state — Admin, Operator, Viewer
  router.get('/state', (_req: Request, res: Response) => {
    try {
      return res.status(200).json(salesOrderSyncService.getState());
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to load Sales Order Sync state.' });
    }
  });

  // POST /api/sales-order-sync/orders — Create ERP Sales Order (Admin / Operator only)
  router.post('/orders', async (req: Request, res: Response) => {
    if (!canMutateOrders(req)) {
      return res.status(403).json({
        ok: false,
        error: 'Viewer role is read-only. Operator or Admin role is required to create Sales Orders.',
      });
    }
    try {
      const body = (req.body && typeof req.body === 'object'
        ? req.body
        : {}) as CreateSyncedSalesOrderInput;
      const result = await salesOrderSyncService.createOrder(body, getActor(req));
      if (!result.ok) {
        return res.status(400).json(result);
      }
      return res.status(201).json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to create Sales Order.' });
    }
  });

  // POST /api/sales-order-sync/orders/:id/push — Push ERP order to Tally (Admin / Operator only)
  router.post('/orders/:id/push', async (req: Request, res: Response) => {
    if (!canMutateOrders(req)) {
      return res.status(403).json({
        ok: false,
        error: 'Viewer role is read-only. Operator or Admin role is required to push orders to Tally.',
      });
    }
    try {
      const result = await salesOrderSyncService.pushOrderToTally(req.params.id, getActor(req));
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to push Sales Order to Tally.' });
    }
  });

  // POST /api/sales-order-sync/orders/:id/retry — Retry failed ERP->Tally push (Admin / Operator only)
  router.post('/orders/:id/retry', async (req: Request, res: Response) => {
    if (!canMutateOrders(req)) {
      return res.status(403).json({
        ok: false,
        error: 'Viewer role is read-only. Operator or Admin role is required to retry failed pushes.',
      });
    }
    try {
      const result = await salesOrderSyncService.pushOrderToTally(req.params.id, getActor(req));
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to retry Sales Order push.' });
    }
  });

  // POST /api/sales-order-sync/sync — Tally -> ERP poll or Dry Run (Admin / Operator; Viewer may run Dry Run)
  router.post('/sync', async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      dryRun?: boolean;
    };
    const dryRun = Boolean(body.dryRun);
    if (!dryRun && !canMutateOrders(req)) {
      return res.status(403).json({
        ok: false,
        error: 'Viewer role is read-only. Operator or Admin role is required to run live sync.',
      });
    }
    try {
      const result = await salesOrderSyncService.syncTallyToErp({
        dryRun,
        actor: getActor(req),
      });
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to run Sales Order sync.' });
    }
  });

  return router;
}
