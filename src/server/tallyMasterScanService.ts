import { Request, Response, Router } from 'express';
import { adminConfigService } from './adminConfigService';
import { buildSafeCorsHeaders } from './tallyProxyCore';
import {
  TALLY_OFFLINE_MESSAGE,
  TallyMasterScanResponse,
  buildTallyGroupsExportXml,
  buildTallyPartyLedgersExportXml,
  buildTallyStockItemsExportXml,
  parseTallyGroupsHierarchyXml,
  parseTallyMasterScanPartiesXml,
  parseTallyMasterScanStockItemsXml,
} from '../utils/tallyMasterScanEngine';
import { hasServerRolePermission } from '../utils/permissions';

export type TallyMasterScanScope = 'both' | 'items' | 'parties';

export async function runReadOnlyTallyMasterScan(params: {
  scope: TallyMasterScanScope;
  companyNameOverride?: string;
  actor?: string;
}): Promise<TallyMasterScanResponse> {
  const settings = adminConfigService.getPublicSettings();
  const companyName = (params.companyNameOverride || settings.tally.companyName || '').trim() || 'Shobhit Enterprises';
  const targetUrl = adminConfigService.getTallyBaseUrl();

  // 1. Pre-flight read-only connection check (never writes to Tally; fast 5s check so offline state displays promptly)
  const conn = await adminConfigService.testTallyConnection(params.actor || 'Admin', {
    maxRetries: 0,
    timeoutMs: Math.min(settings.tally.timeoutMs || 5000, 5000),
  });
  if (!conn.online) {
    return {
      ok: false,
      offline: true,
      error: TALLY_OFFLINE_MESSAGE,
      companyName,
      targetUrl,
      stockItems: [],
      parties: [],
    };
  }

  const effectiveCompany = (conn.openCompanyName || companyName).trim();
  const warnings: string[] = [];
  let stockItems: TallyMasterScanResponse['stockItems'] = [];
  let parties: TallyMasterScanResponse['parties'] = [];

  // 2. Read Stock Items from Tally (read-only Export XML)
  if (params.scope === 'both' || params.scope === 'items') {
    const stockRes = await adminConfigService.postXmlToConfiguredTally(
      buildTallyStockItemsExportXml(effectiveCompany)
    );
    if (!stockRes.ok) {
      return {
        ok: false,
        offline: true,
        error: TALLY_OFFLINE_MESSAGE,
        companyName: effectiveCompany,
        targetUrl,
        stockItems: [],
        parties: [],
      };
    }
    stockItems = parseTallyMasterScanStockItemsXml(stockRes.text);
  }

  // 3. Read Groups + Party Ledgers (Sundry Debtors & Sundry Creditors) from Tally (read-only Export XML)
  if (params.scope === 'both' || params.scope === 'parties') {
    const groupsRes = await adminConfigService.postXmlToConfiguredTally(
      buildTallyGroupsExportXml(effectiveCompany)
    );
    const groupParentMap = groupsRes.ok ? parseTallyGroupsHierarchyXml(groupsRes.text) : {};
    if (!groupsRes.ok) {
      warnings.push('Group hierarchy could not be fetched; matching direct Sundry Debtors / Sundry Creditors groups.');
    }

    const ledgersRes = await adminConfigService.postXmlToConfiguredTally(
      buildTallyPartyLedgersExportXml(effectiveCompany)
    );
    if (!ledgersRes.ok) {
      return {
        ok: false,
        offline: true,
        error: TALLY_OFFLINE_MESSAGE,
        companyName: effectiveCompany,
        targetUrl,
        stockItems: [],
        parties: [],
      };
    }
    parties = parseTallyMasterScanPartiesXml(ledgersRes.text, groupParentMap);
  }

  const scannedAt = new Date().toISOString();
  adminConfigService.recordAuditLog({
    actor: params.actor || 'Admin',
    action: 'tally.master_scan',
    entity: `tally:${effectiveCompany}`,
    oldValue: null,
    newValue: `Read-only scan (${params.scope}): ${stockItems.length} stock item(s), ${parties.length} party ledger(s)`,
  });

  return {
    ok: true,
    offline: false,
    companyName: effectiveCompany,
    targetUrl,
    scannedAt,
    stockItems,
    parties,
    warnings: warnings.length > 0 ? warnings : undefined,
  };
}

export function createTallyMasterScanRouter(): Router {
  const router = Router();

  const applyCors = (req: Request, res: Response) => {
    const corsHeaders = buildSafeCorsHeaders(
      req.headers as Record<string, string | string[] | undefined>,
      process.env
    );
    corsHeaders['Access-Control-Allow-Headers'] =
      'Content-Type, Accept, X-Requested-With, Authorization, X-ERP-User-Role, X-ERP-User-Id';
    for (const [k, v] of Object.entries(corsHeaders)) {
      res.setHeader(k, v);
    }
  };

  const getRequestRole = (req: Request): string => {
    const raw = req.headers['x-erp-user-role'];
    return String(Array.isArray(raw) ? raw[0] : raw || '').trim();
  };

  router.options('/scan-masters', (req, res) => {
    applyCors(req, res);
    return res.status(204).end();
  });

  router.post('/scan-masters', async (req: Request, res: Response) => {
    applyCors(req, res);
    const role = getRequestRole(req);
    const canImportMasters =
      hasServerRolePermission(role, 'master_creation.dashboard.import') ||
      hasServerRolePermission(role, 'master_creation.items.import') ||
      hasServerRolePermission(role, 'inventory.stock_ledger.import');
    if (!canImportMasters) {
      return res.status(403).json({
        ok: false,
        offline: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role is not permitted to import Tally masters.',
        stockItems: [],
        parties: [],
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
      scope?: string;
      companyName?: string;
      actor?: string;
    };
    const rawScope = String(body.scope || 'both').toLowerCase();
    const scope: TallyMasterScanScope =
      rawScope === 'items' || rawScope === 'parties' ? rawScope : 'both';

    try {
      const result = await runReadOnlyTallyMasterScan({
        scope,
        companyNameOverride: body.companyName,
        actor: body.actor,
      });
      return res.status(200).json(result);
    } catch {
      return res.status(200).json({
        ok: false,
        offline: true,
        error: TALLY_OFFLINE_MESSAGE,
        stockItems: [],
        parties: [],
      } satisfies TallyMasterScanResponse);
    }
  });

  router.get('/master-counts', async (req: Request, res: Response) => {
    applyCors(req, res);
    const role = getRequestRole(req);
    if (role && !hasServerRolePermission(role, 'master_creation.dashboard.view')) {
      return res.status(403).json({
        ok: false,
        code: 'PERMISSION_DENIED',
        error: 'Permission denied: your role is not permitted to inspect master record counts.',
      });
    }
    const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
      .trim()
      .replace(/\/+$/, '');
    const apiKey = (
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      ''
    ).trim();

    if (!supabaseUrl || !apiKey || !supabaseUrl.startsWith('http')) {
      return res.status(200).json({
        ok: false,
        configured: false,
        error: 'Supabase environment variables are not set on the server.',
      });
    }

    const headers = {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      Prefer: 'count=exact',
    };

    const countTable = async (table: string): Promise<{ count: number | null; error?: string }> => {
      try {
        const r = await fetch(`${supabaseUrl}/rest/v1/${table}?select=id&limit=1`, { headers });
        if (!r.ok) {
          return { count: null, error: `HTTP ${r.status}` };
        }
        const range = r.headers.get('content-range') || '';
        const match = range.match(/\/(\d+)$/);
        if (match) return { count: parseInt(match[1], 10) };
        const rows = (await r.json()) as unknown[];
        return { count: Array.isArray(rows) ? rows.length : 0 };
      } catch (err) {
        return { count: null, error: err instanceof Error ? err.message : 'Fetch error' };
      }
    };

    const inspectStoreKey = async (
      storeKey: string
    ): Promise<{ total: number | null; tallyImportCount: number | null; error?: string }> => {
      try {
        const r = await fetch(
          `${supabaseUrl}/rest/v1/ssa_erp_store?select=payload&store_key=eq.${encodeURIComponent(storeKey)}`,
          {
            headers: {
              apikey: apiKey,
              Authorization: `Bearer ${apiKey}`,
            },
          }
        );
        if (!r.ok) {
          return { total: null, tallyImportCount: null, error: `HTTP ${r.status}` };
        }
        const data = (await r.json()) as Array<{ payload?: unknown }>;
        const payload = data?.[0]?.payload;
        if (!Array.isArray(payload)) {
          return { total: 0, tallyImportCount: 0 };
        }
        const tallyImportCount = payload.filter(
          (row: any) => row && row.source === 'tally_import'
        ).length;
        return { total: payload.length, tallyImportCount };
      } catch (err) {
        return {
          total: null,
          tallyImportCount: null,
          error: err instanceof Error ? err.message : 'Fetch error',
        };
      }
    };

    const [
      ssaItems,
      ssaParties,
      ssaMasterRecords,
      storeItems,
      storeParties,
      tallyPartiesTable,
      tallyStockItemsTable,
    ] = await Promise.all([
      countTable('ssa_items'),
      countTable('ssa_parties'),
      countTable('ssa_master_records'),
      inspectStoreKey('ssa_items_list'),
      inspectStoreKey('ssa_parties_list'),
      countTable('tally_parties'),
      countTable('tally_stock_items'),
    ]);

    return res.status(200).json({
      ok: true,
      configured: true,
      relational: {
        ssa_items: ssaItems,
        ssa_parties: ssaParties,
        ssa_master_records: ssaMasterRecords,
        tally_parties: tallyPartiesTable,
        tally_stock_items: tallyStockItemsTable,
      },
      erpStore: {
        ssa_items_list: storeItems,
        ssa_parties_list: storeParties,
      },
    });
  });

  return router;
}
