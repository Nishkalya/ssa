import { Router, Request, Response } from 'express';
import { buildSafeCorsHeaders } from './tallyProxyCore';
import { salesOrderSyncService } from './salesOrderSyncService';
import { CreateSyncedSalesOrderInput } from '../types/adminAndSalesSync';
import { hasServerRolePermission } from '../utils/permissions';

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

  // GET /api/sales-order-sync/state — requires sales_order_sync.orders.view
  router.get('/state', (req: Request, res: Response) => {
    const role = getHeader(req, 'x-erp-user-role');
    if (role && !hasServerRolePermission(role, 'sales_order_sync.orders.view')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role cannot view Sales Order Sync.',
      });
    }
    try {
      return res.status(200).json(salesOrderSyncService.getState());
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to load Sales Order Sync state.' });
    }
  });

  // POST /api/sales-order-sync/orders — requires sales_order_sync.orders.add
  router.post('/orders', async (req: Request, res: Response) => {
    const role = getHeader(req, 'x-erp-user-role');
    if (!hasServerRolePermission(role, 'sales_order_sync.orders.add')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role is not permitted to create synced Sales Orders.',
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

  // POST /api/sales-order-sync/orders/:id/push — requires sales_order_sync.orders.punch
  router.post('/orders/:id/push', async (req: Request, res: Response) => {
    const role = getHeader(req, 'x-erp-user-role');
    if (!hasServerRolePermission(role, 'sales_order_sync.orders.punch')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role is not permitted to push Sales Orders to Tally.',
      });
    }
    try {
      const result = await salesOrderSyncService.pushOrderToTally(req.params.id, getActor(req));
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to push Sales Order to Tally.' });
    }
  });

  // POST /api/sales-order-sync/orders/:id/retry — requires sales_order_sync.orders.punch
  router.post('/orders/:id/retry', async (req: Request, res: Response) => {
    const role = getHeader(req, 'x-erp-user-role');
    if (!hasServerRolePermission(role, 'sales_order_sync.orders.punch')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role is not permitted to retry Sales Order pushes.',
      });
    }
    try {
      const result = await salesOrderSyncService.pushOrderToTally(req.params.id, getActor(req));
      return res.status(200).json(result);
    } catch {
      return res.status(500).json({ ok: false, error: 'Failed to retry Sales Order push.' });
    }
  });

  // POST /api/sales-order-sync/sync — Tally -> ERP poll or Dry Run (both require .import)
  router.post('/sync', async (req: Request, res: Response) => {
    const role = getHeader(req, 'x-erp-user-role');
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      dryRun?: boolean;
    };
    const dryRun = Boolean(body.dryRun);
    if (!hasServerRolePermission(role, 'sales_order_sync.orders.import')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: dryRun
          ? 'Permission denied: your role cannot run Sales Order sync preview.'
          : 'Permission denied: your role is not permitted to run live Sales Order sync.',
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
