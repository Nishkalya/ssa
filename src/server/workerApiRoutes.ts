import {
  AdminConfigStateResponse,
  AdminSystemSettings,
  CreateSyncedSalesOrderInput,
  SalesOrderSyncStateResponse,
  SyncedSalesOrder,
  TallyPartyMasterRef,
  TallyStockItemMasterRef,
  TallyTestConnectionResult,
} from '../types/adminAndSalesSync';
import { TallyHistoryStateResponse } from '../types/tallyHistory';
import {
  buildTallyPingRequestXml,
  isHtmlPortalResponse,
  isTallyRunningBanner,
  parseTallyCompanyListXml,
} from '../utils/tallyConnector';
import {
  buildTallyCreateSalesOrderXml,
  buildTallySalesOrdersAlterIdRequestXml,
  evaluateTallyToErpSalesOrdersBatch,
  formatOrderNumber,
  parseTallyCreateSalesOrderResponseXml,
  parseTallySalesOrdersXml,
  validateErpSalesOrderDraft,
} from '../utils/salesOrderSyncEngine';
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
import { validateProxyTargetUrl } from '../utils/tallyProxySecurity';
import { hasServerRolePermission, PermissionKey } from '../utils/permissions';
import { buildSafeCorsHeaders, ProxyFetchImpl } from './tallyProxyCore';

export type WorkerEnvMap = Record<string, string | undefined>;

interface WorkerTallySettings {
  xmlServerUrl: string;
  host: string;
  port: number;
  companyName: string;
  serverName: string;
  gatewayAddress: string;
  portalUrl: string;
  originUrl: string;
  apiBaseUrl: string;
  timeoutMs: number;
  allowedHosts: string[];
  hasExplicitAllowlist: boolean;
}

interface WorkerTallyConnectionResult extends TallyTestConnectionResult {
  code?: 'TALLY_NOT_CONFIGURED' | 'TALLY_HOST_NOT_ALLOWED' | 'TALLY_UNREACHABLE' | 'TALLY_COMPANY_NOT_LOADED' | 'TALLY_OK';
  listenerAlive?: boolean;
}

function parseTimeoutMs(raw?: string): number {
  const parsed = Number(raw);
  if (Number.isFinite(parsed) && parsed >= 2000 && parsed <= 30000) {
    return Math.round(parsed);
  }
  return 8000;
}

function parseCsvHosts(raw?: string): string[] {
  return String(raw || '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Reads all Tally & ERP settings strictly from Worker environment variables.
 * Never hard-codes any Tally host, IP address, or portal domain.
 */
export function resolveWorkerTallySettings(env: WorkerEnvMap): WorkerTallySettings {
  const xmlServerUrl = String(env.TALLY_XML_SERVER_URL || '').trim().replace(/\/+$/, '');
  const portalUrl = String(env.TALLY_PORTAL_URL || env.TALLY_CLOUD_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const originUrl = String(env.ORIGIN_URL || '').trim().replace(/\/+$/, '');
  const apiBaseUrl = String(env.API_BASE_URL || '').trim().replace(/\/+$/, '');
  const companyName = String(env.TALLY_COMPANY_NAME || '').trim();
  const serverName = String(env.TALLY_SERVER_NAME || '').trim();
  const gatewayAddress = String(env.TALLY_GATEWAY_ADDRESS || '').trim();
  const timeoutMs = parseTimeoutMs(env.TALLY_PROXY_TIMEOUT_MS);
  const envAllowlist = parseCsvHosts(env.ALLOWED_TALLY_HOSTS);

  let host = '';
  let port = 0;
  if (xmlServerUrl) {
    try {
      const parsed = new URL(xmlServerUrl);
      host = parsed.hostname;
      port = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
    } catch {
      host = '';
      port = 0;
    }
  }

  return {
    xmlServerUrl,
    host,
    port,
    companyName,
    serverName,
    gatewayAddress,
    portalUrl,
    originUrl,
    apiBaseUrl,
    timeoutMs,
    allowedHosts: envAllowlist,
    hasExplicitAllowlist: envAllowlist.length > 0,
  };
}

function requestHeadersToRecord(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

export function buildWorkerCorsHeaders(
  request: Request,
  env: WorkerEnvMap,
  allowMethods = 'GET, POST, PATCH, OPTIONS'
): Record<string, string> {
  const reqHeaders = requestHeadersToRecord(request.headers);
  const extraOrigins = [env.ORIGIN_URL, env.API_BASE_URL, env.ALLOWED_CORS_ORIGINS]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(',');
  const mergedEnv: WorkerEnvMap = extraOrigins
    ? { ...env, ALLOWED_CORS_ORIGINS: extraOrigins }
    : env;

  const cors = buildSafeCorsHeaders(reqHeaders, mergedEnv);
  cors['Access-Control-Allow-Methods'] = allowMethods;
  cors['Access-Control-Allow-Headers'] =
    'Content-Type, Accept, X-Requested-With, Authorization, X-ERP-User-Role, X-ERP-User-Id, X-ERP-User-Name';
  return cors;
}

function jsonResponse(
  data: unknown,
  status: number,
  corsHeaders: Record<string, string>,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      ...(extraHeaders || {}),
    },
  });
}

function methodNotAllowed(
  allowedMethods: string,
  corsHeaders: Record<string, string>,
  path: string
): Response {
  return jsonResponse(
    {
      ok: false,
      code: 'METHOD_NOT_ALLOWED',
      path,
      error: `Method not allowed for ${path}. Allowed: ${allowedMethods}.`,
    },
    405,
    {
      ...corsHeaders,
      'Access-Control-Allow-Methods': allowedMethods,
      Allow: allowedMethods,
    }
  );
}

function getHeader(request: Request, name: string): string {
  return String(request.headers.get(name) || '').trim();
}

function getActor(request: Request, fallback = 'Operator'): string {
  return (
    getHeader(request, 'x-erp-user-name') ||
    getHeader(request, 'x-erp-user-id') ||
    fallback
  );
}

function isStrictAdmin(request: Request): boolean {
  return getHeader(request, 'x-erp-user-role').toLowerCase() === 'admin';
}

async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    const raw = await request.text();
    if (!raw.trim()) return {} as T;
    const parsed = JSON.parse(raw);
    return (parsed && typeof parsed === 'object' ? parsed : {}) as T;
  } catch {
    return {} as T;
  }
}

function getValidatedTallyTarget(
  settings: WorkerTallySettings
): { ok: true; url: string } | { ok: false; code: 'TALLY_NOT_CONFIGURED' | 'TALLY_HOST_NOT_ALLOWED'; error: string } {
  if (!settings.xmlServerUrl) {
    return {
      ok: false,
      code: 'TALLY_NOT_CONFIGURED',
      error:
        'TALLY_XML_SERVER_URL is not configured in Cloudflare Worker environment variables.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(settings.xmlServerUrl);
  } catch {
    return {
      ok: false,
      code: 'TALLY_NOT_CONFIGURED',
      error: `TALLY_XML_SERVER_URL ("${settings.xmlServerUrl}") is not a valid http:// or https:// URL.`,
    };
  }

  const allowlist = settings.hasExplicitAllowlist
    ? settings.allowedHosts
    : [parsed.host.toLowerCase()];

  const validation = validateProxyTargetUrl(settings.xmlServerUrl, allowlist);
  if (!validation.valid || !validation.normalizedUrl) {
    return {
      ok: false,
      code: 'TALLY_HOST_NOT_ALLOWED',
      error:
        validation.error ||
        'Configured TALLY_XML_SERVER_URL is not permitted by ALLOWED_TALLY_HOSTS.',
    };
  }

  return { ok: true, url: validation.normalizedUrl.replace(/\/+$/, '') };
}

async function fetchWithTimeout(
  fetchImpl: ProxyFetchImpl,
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function postXmlToTally(
  targetUrl: string,
  xmlBody: string,
  timeoutMs: number,
  fetchImpl: ProxyFetchImpl
): Promise<{ ok: boolean; status: number; text: string; error?: string; code?: string }> {
  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      `${targetUrl}/`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml; charset=utf-8',
          Accept: 'application/xml, text/xml, text/plain',
        },
        body: xmlBody,
      },
      timeoutMs
    );
    const text = await res.text();
    const contentType = res.headers.get('content-type') || '';
    if (isHtmlPortalResponse(text, contentType)) {
      return {
        ok: false,
        status: res.status,
        text: '',
        code: 'TALLY_UNREACHABLE',
        error:
          'Received an HTML portal page instead of Tally XML. Confirm TALLY_XML_SERVER_URL points to the Tally XML Server port.',
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        text,
        code: 'TALLY_UNREACHABLE',
        error: `TallyPrime XML Server returned HTTP ${res.status}.`,
      };
    }
    return { ok: true, status: res.status, text };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      text: '',
      code: 'TALLY_UNREACHABLE',
      error: isAbort
        ? `Connection to TallyPrime XML Server (${targetUrl}) timed out after ${Math.round(
            timeoutMs / 1000
          )}s.`
        : `TallyPrime XML Server (${targetUrl}) is unreachable: ${
            err instanceof Error ? err.message : 'Network error'
          }.`,
    };
  }
}

export async function testWorkerTallyConnection(
  env: WorkerEnvMap,
  fetchImpl: ProxyFetchImpl,
  companyOverride?: string
): Promise<WorkerTallyConnectionResult> {
  const settings = resolveWorkerTallySettings(env);
  const startedAt = Date.now();
  const targetCheck = getValidatedTallyTarget(settings);

  if (!targetCheck.ok) {
    return {
      ok: false,
      online: false,
      statusLabel: 'Offline',
      code: targetCheck.code,
      listenerAlive: false,
      targetUrl: settings.xmlServerUrl || '',
      openCompanyName: null,
      loadedCompanies: [],
      elapsedMs: Date.now() - startedAt,
      message: targetCheck.error,
    };
  }

  const targetUrl = targetCheck.url;
  const expectedCompany = String(companyOverride || settings.companyName || '').trim();
  const timeoutMs = Math.min(settings.timeoutMs, 8000);

  let listenerAlive = false;
  try {
    const pingRes = await fetchWithTimeout(
      fetchImpl,
      `${targetUrl}/`,
      { method: 'GET', headers: { Accept: 'text/xml, application/xml, text/plain' } },
      timeoutMs
    );
    const pingText = await pingRes.text();
    const contentType = pingRes.headers.get('content-type') || '';
    if (isHtmlPortalResponse(pingText, contentType)) {
      return {
        ok: false,
        online: false,
        statusLabel: 'Offline',
        code: 'TALLY_UNREACHABLE',
        listenerAlive: false,
        targetUrl,
        openCompanyName: null,
        loadedCompanies: [],
        elapsedMs: Date.now() - startedAt,
        message: `Endpoint ${targetUrl} returned a web portal HTML page instead of Tally XML.`,
      };
    }
    listenerAlive = pingRes.ok || isTallyRunningBanner(pingText);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      online: false,
      statusLabel: 'Offline',
      code: 'TALLY_UNREACHABLE',
      listenerAlive: false,
      targetUrl,
      openCompanyName: null,
      loadedCompanies: [],
      elapsedMs: Date.now() - startedAt,
      message: isAbort
        ? `TallyPrime XML Server at ${targetUrl} timed out after ${Math.round(
            timeoutMs / 1000
          )}s.`
        : `TallyPrime XML Server at ${targetUrl} is unreachable (${
            err instanceof Error ? err.message : 'Network error'
          }).`,
    };
  }

  const listRes = await postXmlToTally(
    targetUrl,
    buildTallyPingRequestXml(),
    timeoutMs,
    fetchImpl
  );
  if (!listRes.ok) {
    return {
      ok: false,
      online: false,
      statusLabel: 'Offline',
      code: 'TALLY_UNREACHABLE',
      listenerAlive,
      targetUrl,
      openCompanyName: null,
      loadedCompanies: [],
      elapsedMs: Date.now() - startedAt,
      message: listRes.error || `Unable to query open companies from Tally at ${targetUrl}.`,
    };
  }

  const loadedCompanies = parseTallyCompanyListXml(listRes.text);
  if (loadedCompanies.length === 0) {
    return {
      ok: false,
      online: false,
      statusLabel: 'Offline',
      code: 'TALLY_COMPANY_NOT_LOADED',
      listenerAlive: true,
      targetUrl,
      openCompanyName: null,
      loadedCompanies: [],
      elapsedMs: Date.now() - startedAt,
      message: `TallyPrime XML Server is running at ${targetUrl}, but no company is currently open.`,
    };
  }

  if (expectedCompany) {
    const matched = loadedCompanies.find(
      (c) => c.trim().toLowerCase() === expectedCompany.toLowerCase()
    );
    if (!matched) {
      return {
        ok: false,
        online: false,
        statusLabel: 'Offline',
        code: 'TALLY_COMPANY_NOT_LOADED',
        listenerAlive: true,
        targetUrl,
        openCompanyName: loadedCompanies[0] || null,
        loadedCompanies,
        elapsedMs: Date.now() - startedAt,
        message: `TallyPrime XML Server is running at ${targetUrl}, but "${expectedCompany}" is not loaded (open: ${loadedCompanies.join(
          ', '
        )}).`,
      };
    }
  }

  const openCompanyName =
    (expectedCompany &&
      loadedCompanies.find(
        (c) => c.trim().toLowerCase() === expectedCompany.toLowerCase()
      )) ||
    loadedCompanies[0];

  return {
    ok: true,
    online: true,
    statusLabel: 'Online',
    code: 'TALLY_OK',
    listenerAlive: true,
    targetUrl,
    openCompanyName,
    loadedCompanies,
    elapsedMs: Date.now() - startedAt,
    message: `Connected to TallyPrime XML Server at ${targetUrl} (${openCompanyName}).`,
  };
}

function getSupabaseRestConfig(env: WorkerEnvMap): {
  url: string;
  key: string;
  hasServiceRole: boolean;
} {
  const url = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = String(env.VITE_SUPABASE_ANON_KEY || '').trim();
  return {
    url: url.startsWith('http://') || url.startsWith('https://') ? url : '',
    key: serviceKey || anonKey,
    hasServiceRole: Boolean(serviceKey),
  };
}

async function fetchSupabaseRows<T>(
  env: WorkerEnvMap,
  table: string,
  query: string
): Promise<T[]> {
  const sb = getSupabaseRestConfig(env);
  if (!sb.url || !sb.key) return [];
  try {
    const res = await fetch(`${sb.url}/rest/v1/${table}?${query}`, {
      headers: {
        apikey: sb.key,
        Authorization: `Bearer ${sb.key}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? (data as T[]) : [];
  } catch {
    return [];
  }
}

async function loadMasterRefsFromSupabase(env: WorkerEnvMap): Promise<{
  parties: TallyPartyMasterRef[];
  stockItems: TallyStockItemMasterRef[];
}> {
  const [rawParties, rawItems] = await Promise.all([
    fetchSupabaseRows<Record<string, unknown>>(
      env,
      'ssa_parties',
      'select=id,name,tally_guid,gstin,payload&limit=1000'
    ),
    fetchSupabaseRows<Record<string, unknown>>(
      env,
      'ssa_items',
      'select=id,name,tally_guid,unit,rate,payload&limit=1000'
    ),
  ]);

  const parties: TallyPartyMasterRef[] = [];
  for (const row of rawParties) {
    const p = (row.payload && typeof row.payload === 'object'
      ? row.payload
      : {}) as Record<string, unknown>;
    const id = String(row.id || p.id || '').trim();
    const name = String(row.name || p.name || '').trim();
    const tallyGuid = String(row.tally_guid || p.tallyGuid || p.guid || '').trim();
    if (!id || !name) continue;
    const gstin = String(row.gstin || p.gstin || '').trim();
    parties.push({
      id,
      name,
      tallyGuid,
      ...(gstin ? { gstin } : {}),
    });
  }

  const stockItems: TallyStockItemMasterRef[] = [];
  for (const row of rawItems) {
    const p = (row.payload && typeof row.payload === 'object'
      ? row.payload
      : {}) as Record<string, unknown>;
    const id = String(row.id || p.id || '').trim();
    const name = String(row.name || p.name || '').trim();
    const tallyGuid = String(row.tally_guid || p.tallyGuid || p.guid || '').trim();
    const unit = String(row.unit || p.unit || p.uom || 'PCS').trim() || 'PCS';
    const defaultRate = Number(row.rate ?? p.rate ?? p.defaultRate ?? 0);
    if (!id || !name) continue;
    stockItems.push({
      id,
      name,
      tallyGuid,
      unit,
      defaultRate: Number.isFinite(defaultRate) ? defaultRate : 0,
    });
  }

  return { parties, stockItems };
}

function buildPublicAdminSettings(env: WorkerEnvMap): AdminSystemSettings {
  const settings = resolveWorkerTallySettings(env);
  const smtpHost = String(env.SMTP_HOST || '').trim();
  const smtpPort = Number(env.SMTP_PORT) || 587;
  const smtpUser = String(env.SMTP_USER || '').trim();
  const smtpPass = String(env.SMTP_PASS || '').trim();
  const smtpFrom = String(env.SMTP_FROM || '').trim();
  const smtpFromName = String(env.SMTP_FROM_NAME || 'Shobhit Sales Agencies ERP').trim();
  const recipients = String(env.ALERT_EMAIL_RECIPIENTS || '')
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

  return {
    tally: {
      host: settings.host,
      port: settings.port,
      companyName: settings.companyName,
      timeoutMs: settings.timeoutMs,
      retryCount: 2,
      retryDelayMs: 1500,
    },
    sync: {
      intervalMinutes: 3,
      mastersSyncEnabled: true,
      vouchersSyncEnabled: true,
      salesOrderSyncEnabled: true,
      hourlyDeletionReconcileEnabled: true,
      reconcileIntervalMinutes: 60,
    },
    numbering: {
      mode: 'MANUAL',
      prefix: 'SO-',
      nextNumber: 1001,
      padLength: 4,
    },
    history: {
      retentionYears: 2,
      snapshotStorageMode: 'changed-only',
      captureEditLogEnabled: true,
    },
    highRisk: {
      amountThreshold: 100000,
      editAgeThresholdDays: 30,
      alwaysFlagDeletions: true,
    },
    email: {
      enabled: Boolean(smtpHost && recipients.length > 0),
      mode: 'per-change',
      digestIntervalMinutes: 15,
      maxRetries: 5,
      recipients,
      erpBaseUrl: settings.originUrl,
      smtp: {
        host: smtpHost,
        port: smtpPort,
        username: smtpUser,
        hasPassword: Boolean(smtpPass),
        senderName: smtpFromName,
        senderAddress: smtpFrom,
        tls: smtpPort !== 25,
      },
    },
  };
}

function buildAdminStatePayload(
  env: WorkerEnvMap,
  conn: WorkerTallyConnectionResult
): AdminConfigStateResponse {
  const settings = buildPublicAdminSettings(env);
  const sb = getSupabaseRestConfig(env);
  const nowIso = new Date().toISOString();

  return {
    ok: true,
    settings,
    settingRows: [
      {
        key: 'TALLY_XML_SERVER_URL',
        value: String(env.TALLY_XML_SERVER_URL || ''),
        is_secret: false,
        updated_by: 'Environment',
        updated_at: nowIso,
      },
      {
        key: 'ALLOWED_TALLY_HOSTS',
        value: String(env.ALLOWED_TALLY_HOSTS || ''),
        is_secret: false,
        updated_by: 'Environment',
        updated_at: nowIso,
      },
      {
        key: 'TALLY_COMPANY_NAME',
        value: String(env.TALLY_COMPANY_NAME || ''),
        is_secret: false,
        updated_by: 'Environment',
        updated_at: nowIso,
      },
      {
        key: 'ORIGIN_URL',
        value: String(env.ORIGIN_URL || ''),
        is_secret: false,
        updated_by: 'Environment',
        updated_at: nowIso,
      },
      {
        key: 'API_BASE_URL',
        value: String(env.API_BASE_URL || ''),
        is_secret: false,
        updated_by: 'Environment',
        updated_at: nowIso,
      },
    ],
    users: [],
    auditLogs: [],
    health: {
      tallyOnline: conn.online,
      tallyStatusLabel: conn.online ? 'Online' : 'Offline',
      openCompanyName: conn.openCompanyName,
      lastSyncAt: null,
      lastSalesOrderSyncAt: null,
      pendingEmailQueueCount: 0,
      failedSyncCount: conn.online ? 0 : 1,
      supabaseConfigured: Boolean(sb.url && sb.hasServiceRole),
      supabaseStatus:
        sb.url && sb.hasServiceRole
          ? 'Connected'
          : 'Local Fallback (No Service Key)',
      checkedAt: nowIso,
    },
    lastSyncRunSummary: {
      lastRunAt: nowIso,
      status: conn.online ? 'ok' : conn.code || 'offline',
      message: conn.message,
    },
  };
}

function buildWorkerHistoryState(
  conn: WorkerTallyConnectionResult,
  env: WorkerEnvMap
): TallyHistoryStateResponse {
  const settings = buildPublicAdminSettings(env);
  return {
    ok: true,
    changes: [],
    archivedCount: 0,
    syncLogs: [],
    emailLogs: [],
    connection: {
      online: conn.online,
      statusLabel: conn.online ? 'Online' : 'Offline',
      lastSyncAt: null,
      lastReconcileAt: null,
      lastAlterId: 0,
      lastError: conn.online ? null : conn.message,
      consecutiveFailures: conn.online ? 0 : 1,
      editLogDetected: null,
    },
    settings: {
      syncIntervalMinutes: settings.sync.intervalMinutes,
      reconcileIntervalMinutes: settings.sync.reconcileIntervalMinutes,
      highRiskAmountThreshold: settings.highRisk.amountThreshold,
      highRiskOlderThanDays: settings.highRisk.editAgeThresholdDays,
      emailEnabled: settings.email.enabled,
      emailMode: settings.email.mode,
      digestIntervalMinutes: settings.email.digestIntervalMinutes,
      recipients: settings.email.recipients,
      erpBaseUrl: settings.email.erpBaseUrl,
      smtp: settings.email.smtp,
    },
    queuedEmailCount: 0,
    pendingDigestCount: 0,
  };
}

function requireRolePermission(
  request: Request,
  permission: PermissionKey,
  corsHeaders: Record<string, string>,
  message: string,
  requireHeader = true
): Response | null {
  const role = getHeader(request, 'x-erp-user-role');
  if (!role && !requireHeader) return null;
  if (!hasServerRolePermission(role, permission)) {
    return jsonResponse(
      { ok: false, code: 'PERMISSION_DENIED', error: message },
      403,
      corsHeaders
    );
  }
  return null;
}

function requireAdmin(request: Request, corsHeaders: Record<string, string>): Response | null {
  if (!isStrictAdmin(request)) {
    return jsonResponse(
      {
        ok: false,
        code: 'ADMIN_ONLY_FORBIDDEN',
        error: 'Access denied. Admin Configuration is restricted to users with the Admin role.',
      },
      403,
      corsHeaders
    );
  }
  return null;
}

function isHandledWorkerApiPath(path: string): boolean {
  if (
    path === '/api/sales-order-sync/state' ||
    path === '/api/sales-order-sync/orders' ||
    path === '/api/sales-order-sync/sync' ||
    /^\/api\/sales-order-sync\/orders\/[^/]+\/(push|retry)$/.test(path)
  ) {
    return true;
  }
  if (
    path === '/api/admin-config/state' ||
    path === '/api/admin-config/settings' ||
    path === '/api/admin-config/test-connection' ||
    path === '/api/admin-config/sync-now' ||
    path === '/api/admin-config/users' ||
    /^\/api\/admin-config\/users\/[^/]+$/.test(path) ||
    path === '/api/admin-config/test-email' ||
    path === '/api/admin-config/retry-emails'
  ) {
    return true;
  }
  if (
    path === '/api/tally-history/state' ||
    path === '/api/tally-history/sync' ||
    path === '/api/tally-history/reconcile' ||
    path === '/api/tally-history/archive' ||
    path === '/api/tally-history/settings' ||
    path === '/api/tally-history/test-email' ||
    path === '/api/tally-history/retry-emails' ||
    path === '/api/tally-history/flush-digest'
  ) {
    return true;
  }
  if (
    path === '/api/tally/scan-masters' ||
    path === '/api/tally/master-counts' ||
    path === '/api/audit/login' ||
    path === '/api/supabase/ensure-receiving-schema'
  ) {
    return true;
  }
  return false;
}

export async function handleWorkerApiRequest(
  request: Request,
  env: WorkerEnvMap,
  fetchImpl: ProxyFetchImpl
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '').toLowerCase();
  if (!isHandledWorkerApiPath(path)) {
    return null;
  }

  const method = request.method.toUpperCase();
  const isPatchRoute = /^\/api\/admin-config\/users\/[^/]+$/.test(path);
  const allowedMethods = isPatchRoute
    ? 'PATCH, OPTIONS'
    : path.endsWith('/state') || path === '/api/tally/master-counts'
    ? 'GET, OPTIONS'
    : 'POST, OPTIONS';

  const corsHeaders = buildWorkerCorsHeaders(request, env, allowedMethods);

  if (method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  // ============================================================================
  // SALES ORDER SYNC ROUTES
  // ============================================================================
  if (path === '/api/sales-order-sync/state') {
    if (method !== 'GET') return methodNotAllowed('GET, OPTIONS', corsHeaders, path);
    const denied = requireRolePermission(
      request,
      'sales_order_sync.orders.view',
      corsHeaders,
      'Permission denied: your role cannot view Sales Order Sync.',
      false
    );
    if (denied) return denied;

    const [conn, masters] = await Promise.all([
      testWorkerTallyConnection(env, fetchImpl),
      loadMasterRefsFromSupabase(env),
    ]);
    const payload: SalesOrderSyncStateResponse = {
      ok: true,
      orders: [],
      syncLogs: [],
      conflicts: [],
      parties: masters.parties,
      stockItems: masters.stockItems,
      nextOrderNumberPreview: formatOrderNumber('SO-', 1001, 4),
      numberingMode: 'MANUAL',
      salesOrderSyncEnabled: true,
      lastSalesOrderAlterId: 0,
      connection: {
        online: conn.online,
        statusLabel: conn.online ? 'Online' : 'Offline',
        lastSyncAt: null,
        lastError: conn.online ? null : conn.message,
      },
    };
    return jsonResponse(payload, 200, corsHeaders);
  }

  if (path === '/api/sales-order-sync/orders') {
    if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
    const denied = requireRolePermission(
      request,
      'sales_order_sync.orders.add',
      corsHeaders,
      'Permission denied: your role is not permitted to create synced Sales Orders.',
      true
    );
    if (denied) return denied;

    const body = await readJsonBody<CreateSyncedSalesOrderInput>(request);
    const masters = await loadMasterRefsFromSupabase(env);
    const validation = validateErpSalesOrderDraft(body, masters.parties, masters.stockItems);
    if (!validation.valid) {
      return jsonResponse(
        {
          ok: false,
          code: 'VALIDATION_ERROR',
          error: validation.errors.join(' ') || 'Invalid Sales Order payload.',
          errors: validation.errors,
        },
        400,
        corsHeaders
      );
    }

    const nowIso = new Date().toISOString();
    const orderId = `so-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const orderNumber = formatOrderNumber('SO-', 1001, 4);
    const order: SyncedSalesOrder = {
      id: orderId,
      orderNumber,
      origin: 'erp',
      tallyGuid: null,
      partyId: validation.party.id,
      partyName: validation.party.name,
      partyTallyGuid: validation.party.tallyGuid,
      orderDate: String(body.orderDate || nowIso.slice(0, 10)).slice(0, 10),
      status: 'draft',
      narration: String(body.narration || '').trim(),
      totalAmount: validation.totalAmount,
      items: validation.resolvedItems.map((it, idx) => ({
        id: `${orderId}-item-${idx + 1}`,
        salesOrderId: orderId,
        stockItemId: it.stockItem.id,
        stockItemName: it.stockItem.name,
        stockItemTallyGuid: it.stockItem.tallyGuid,
        quantity: it.quantity,
        unit: it.unit,
        rate: it.rate,
        amount: it.amount,
      })),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (body.pushImmediately) {
      const settings = resolveWorkerTallySettings(env);
      const conn = await testWorkerTallyConnection(env, fetchImpl);
      if (!conn.online) {
        order.status = 'failed';
        order.lastError = conn.message;
        return jsonResponse(
          {
            ok: false,
            code: conn.code || 'TALLY_UNREACHABLE',
            order,
            error: conn.message,
          },
          200,
          corsHeaders
        );
      }
      const company = conn.openCompanyName || settings.companyName;
      const xml = buildTallyCreateSalesOrderXml(order, company);
      const pushRes = await postXmlToTally(conn.targetUrl, xml, settings.timeoutMs, fetchImpl);
      if (!pushRes.ok) {
        order.status = 'failed';
        order.lastError = pushRes.error || 'Tally XML Server is unreachable.';
        return jsonResponse(
          { ok: false, code: 'TALLY_UNREACHABLE', order, error: order.lastError },
          200,
          corsHeaders
        );
      }
      const parsed = parseTallyCreateSalesOrderResponseXml(pushRes.text);
      if (!parsed.ok) {
        order.status = 'failed';
        order.lastError = parsed.lineError || 'Tally rejected the Sales Order voucher.';
        return jsonResponse({ ok: false, order, error: order.lastError }, 200, corsHeaders);
      }
      order.status = 'synced';
      order.tallyGuid = parsed.tallyGuid;
    }

    return jsonResponse({ ok: true, order, actor: getActor(request) }, 201, corsHeaders);
  }

  const pushMatch = path.match(/^\/api\/sales-order-sync\/orders\/([^/]+)\/(push|retry)$/);
  if (pushMatch) {
    if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
    const denied = requireRolePermission(
      request,
      'sales_order_sync.orders.punch',
      corsHeaders,
      pushMatch[2] === 'retry'
        ? 'Permission denied: your role is not permitted to retry Sales Order pushes.'
        : 'Permission denied: your role is not permitted to push Sales Orders to Tally.',
      true
    );
    if (denied) return denied;

    const orderId = decodeURIComponent(pushMatch[1]);
    const conn = await testWorkerTallyConnection(env, fetchImpl);
    if (!conn.online) {
      return jsonResponse(
        {
          ok: false,
          code: conn.code || 'TALLY_UNREACHABLE',
          orderId,
          error: conn.message,
        },
        200,
        corsHeaders
      );
    }

    const body = await readJsonBody<{ order?: SyncedSalesOrder }>(request);
    if (!body.order || !Array.isArray(body.order.items)) {
      return jsonResponse(
        {
          ok: false,
          code: 'ORDER_NOT_STORED_IN_WORKER',
          orderId,
          error:
            'Cloudflare Worker is stateless and does not store draft orders locally. Retry push with the order payload or use the Node server store.',
        },
        400,
        corsHeaders
      );
    }

    const settings = resolveWorkerTallySettings(env);
    const company = conn.openCompanyName || settings.companyName;
    const xml = buildTallyCreateSalesOrderXml(body.order, company);
    const pushRes = await postXmlToTally(conn.targetUrl, xml, settings.timeoutMs, fetchImpl);
    if (!pushRes.ok) {
      return jsonResponse(
        {
          ok: false,
          code: 'TALLY_UNREACHABLE',
          orderId,
          error: pushRes.error || 'Tally XML Server is unreachable.',
        },
        200,
        corsHeaders
      );
    }
    const parsed = parseTallyCreateSalesOrderResponseXml(pushRes.text);
    return jsonResponse(
      {
        ok: parsed.ok,
        orderId,
        tallyGuid: parsed.tallyGuid,
        error: parsed.ok ? undefined : parsed.lineError || 'Tally rejected the Sales Order.',
      },
      200,
      corsHeaders
    );
  }

  if (path === '/api/sales-order-sync/sync') {
    if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
    const body = await readJsonBody<{ dryRun?: boolean; lastAlterId?: number }>(request);
    const dryRun = Boolean(body.dryRun);
    const denied = requireRolePermission(
      request,
      'sales_order_sync.orders.import',
      corsHeaders,
      dryRun
        ? 'Permission denied: your role cannot run Sales Order sync preview.'
        : 'Permission denied: your role is not permitted to run live Sales Order sync.',
      true
    );
    if (denied) return denied;

    const settings = resolveWorkerTallySettings(env);
    const conn = await testWorkerTallyConnection(env, fetchImpl);
    if (!conn.online) {
      return jsonResponse(
        {
          ok: false,
          online: false,
          code: conn.code || 'TALLY_UNREACHABLE',
          dryRun,
          message: conn.message,
          error: conn.message,
          dryRunPreview: {
            ranAt: new Date().toISOString(),
            tallyOnline: false,
            message: conn.message,
            items: [],
          },
          createdCount: 0,
          conflictCount: 0,
        },
        200,
        corsHeaders
      );
    }

    const company = conn.openCompanyName || settings.companyName;
    const lastAlterId = Math.max(0, Math.floor(Number(body.lastAlterId) || 0));
    const xmlRes = await postXmlToTally(
      conn.targetUrl,
      buildTallySalesOrdersAlterIdRequestXml(company, lastAlterId),
      settings.timeoutMs,
      fetchImpl
    );
    if (!xmlRes.ok) {
      const msg = xmlRes.error || 'Tally XML Server is unreachable.';
      return jsonResponse(
        {
          ok: false,
          online: false,
          code: 'TALLY_UNREACHABLE',
          dryRun,
          message: msg,
          error: msg,
          dryRunPreview: {
            ranAt: new Date().toISOString(),
            tallyOnline: false,
            message: msg,
            items: [],
          },
          createdCount: 0,
          conflictCount: 0,
        },
        200,
        corsHeaders
      );
    }

    const incoming = parseTallySalesOrdersXml(xmlRes.text);
    const masters = await loadMasterRefsFromSupabase(env);
    const batch = evaluateTallyToErpSalesOrdersBatch({
      incoming,
      existingOrders: [],
      parties: masters.parties,
      stockItems: masters.stockItems,
      numberingMode: 'MANUAL',
      lastAlterId,
      dryRun,
    });

    return jsonResponse(
      {
        ok: true,
        online: true,
        dryRun,
        message: batch.dryRunPreview.message,
        dryRunPreview: batch.dryRunPreview,
        createdCount: batch.createdOrders.length,
        conflictCount: batch.newConflicts.length,
        createdOrders: batch.createdOrders,
        conflicts: batch.newConflicts,
        nextLastAlterId: batch.nextLastAlterId,
        fetchedCount: incoming.length,
      },
      200,
      corsHeaders
    );
  }

  // ============================================================================
  // ADMIN CONFIGURATION ROUTES (STRICT ADMIN-ONLY)
  // ============================================================================
  if (path.startsWith('/api/admin-config/')) {
    const denied = requireAdmin(request, corsHeaders);
    if (denied) return denied;

    if (path === '/api/admin-config/state') {
      if (method !== 'GET') return methodNotAllowed('GET, OPTIONS', corsHeaders, path);
      const conn = await testWorkerTallyConnection(env, fetchImpl);
      return jsonResponse(buildAdminStatePayload(env, conn), 200, corsHeaders);
    }

    if (path === '/api/admin-config/test-connection') {
      if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
      const testResult = await testWorkerTallyConnection(env, fetchImpl);
      const state = buildAdminStatePayload(env, testResult);
      return jsonResponse({ ok: testResult.ok, testResult, state }, 200, corsHeaders);
    }

    if (path === '/api/admin-config/sync-now') {
      if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
      const conn = await testWorkerTallyConnection(env, fetchImpl);
      const state = buildAdminStatePayload(env, conn);
      return jsonResponse(
        {
          ok: conn.online,
          code: conn.online ? 'TALLY_OK' : conn.code || 'TALLY_UNREACHABLE',
          historyMessage: conn.message,
          salesOrderMessage: conn.message,
          state,
        },
        200,
        corsHeaders
      );
    }

    if (path === '/api/admin-config/settings') {
      if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
      const conn = await testWorkerTallyConnection(env, fetchImpl);
      const state = buildAdminStatePayload(env, conn);
      return jsonResponse(
        {
          ...state,
          ok: false,
          code: 'ENV_MANAGED_ON_WORKER',
          error:
            'Settings on the Cloudflare Worker deployment are managed via Cloudflare environment variables (TALLY_XML_SERVER_URL, ALLOWED_TALLY_HOSTS, ORIGIN_URL, API_BASE_URL).',
        },
        200,
        corsHeaders
      );
    }

    if (path === '/api/admin-config/users') {
      if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
      return jsonResponse(
        {
          ok: false,
          code: 'MANAGED_BY_SUPABASE',
          error:
            'On the Cloudflare Worker deployment, manage ERP users directly through User Management (Supabase).',
        },
        200,
        corsHeaders
      );
    }

    if (isPatchRoute) {
      if (method !== 'PATCH') return methodNotAllowed('PATCH, OPTIONS', corsHeaders, path);
      return jsonResponse(
        {
          ok: false,
          code: 'MANAGED_BY_SUPABASE',
          error:
            'On the Cloudflare Worker deployment, update ERP users directly through User Management (Supabase).',
        },
        200,
        corsHeaders
      );
    }

    if (path === '/api/admin-config/test-email' || path === '/api/admin-config/retry-emails') {
      if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
      const conn = await testWorkerTallyConnection(env, fetchImpl);
      return jsonResponse(
        {
          ok: false,
          code: 'SMTP_UNAVAILABLE_ON_WORKER',
          message:
            'Direct SMTP sockets are not supported on Cloudflare Workers. Use the Node server runtime or an HTTP email relay to send alert emails.',
          state: buildAdminStatePayload(env, conn),
        },
        200,
        corsHeaders
      );
    }
  }

  // ============================================================================
  // TALLY HISTORY & CHANGES ROUTES
  // ============================================================================
  if (path.startsWith('/api/tally-history/')) {
    if (path === '/api/tally-history/state') {
      if (method !== 'GET') return methodNotAllowed('GET, OPTIONS', corsHeaders, path);
      const denied = requireRolePermission(
        request,
        'tally_data_view.history_changes.view',
        corsHeaders,
        'Permission denied: your role cannot view Tally History & Changes.',
        false
      );
      if (denied) return denied;
      const conn = await testWorkerTallyConnection(env, fetchImpl);
      return jsonResponse(buildWorkerHistoryState(conn, env), 200, corsHeaders);
    }

    if (path === '/api/tally-history/sync' || path === '/api/tally-history/reconcile') {
      if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
      const denied = requireRolePermission(
        request,
        'tally_data_view.history_changes.sync',
        corsHeaders,
        path.endsWith('/reconcile')
          ? 'Permission denied: your role is not permitted to run GUID reconciliation.'
          : 'Permission denied: your role is not permitted to trigger Tally History sync.',
        true
      );
      if (denied) return denied;
      const conn = await testWorkerTallyConnection(env, fetchImpl);
      return jsonResponse(
        {
          ok: conn.online,
          code: conn.online ? 'TALLY_OK' : conn.code || 'TALLY_UNREACHABLE',
          error: conn.online ? undefined : conn.message,
          log: {
            id: `worker-log-${Date.now()}`,
            type: path.endsWith('/reconcile') ? 'reconcile' : 'alter_id_sync',
            status: conn.online ? 'ok' : 'offline',
            message: conn.message,
            startedAt: new Date().toISOString(),
            finishedAt: new Date().toISOString(),
          },
          state: buildWorkerHistoryState(conn, env),
        },
        200,
        corsHeaders
      );
    }

    if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
    const denied = requireAdmin(request, corsHeaders);
    if (denied) return denied;
    return jsonResponse(
      {
        ok: false,
        code: 'WORKER_STATELESS_ACTION',
        error:
          'This history maintenance/SMTP action requires the persistent Node server runtime.',
      },
      200,
      corsHeaders
    );
  }

  // ============================================================================
  // TALLY MASTER SCAN & COUNTS
  // ============================================================================
  if (path === '/api/tally/scan-masters') {
    if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
    const role = getHeader(request, 'x-erp-user-role');
    const canImportMasters =
      hasServerRolePermission(role, 'master_creation.dashboard.import') ||
      hasServerRolePermission(role, 'master_creation.items.import') ||
      hasServerRolePermission(role, 'inventory.stock_ledger.import');
    if (!canImportMasters) {
      return jsonResponse(
        {
          ok: false,
          offline: false,
          code: 'PERMISSION_DENIED',
          error: 'Permission denied: your role is not permitted to import Tally masters.',
          stockItems: [],
          parties: [],
        },
        403,
        corsHeaders
      );
    }

    const body = await readJsonBody<{ scope?: string; companyName?: string }>(request);
    const rawScope = String(body.scope || 'both').toLowerCase();
    const scope = rawScope === 'items' || rawScope === 'parties' ? rawScope : 'both';

    const settings = resolveWorkerTallySettings(env);
    const conn = await testWorkerTallyConnection(env, fetchImpl, body.companyName);
    if (!conn.online) {
      return jsonResponse(
        {
          ok: false,
          offline: true,
          code: conn.code || 'TALLY_UNREACHABLE',
          error: conn.message || TALLY_OFFLINE_MESSAGE,
          companyName: body.companyName || settings.companyName,
          targetUrl: conn.targetUrl,
          stockItems: [],
          parties: [],
        } satisfies TallyMasterScanResponse & { code?: string },
        200,
        corsHeaders
      );
    }

    const effectiveCompany = (conn.openCompanyName || body.companyName || settings.companyName).trim();
    const warnings: string[] = [];
    let stockItems: TallyMasterScanResponse['stockItems'] = [];
    let parties: TallyMasterScanResponse['parties'] = [];

    if (scope === 'both' || scope === 'items') {
      const stockRes = await postXmlToTally(
        conn.targetUrl,
        buildTallyStockItemsExportXml(effectiveCompany),
        settings.timeoutMs,
        fetchImpl
      );
      if (!stockRes.ok) {
        return jsonResponse(
          {
            ok: false,
            offline: true,
            code: 'TALLY_UNREACHABLE',
            error: stockRes.error || TALLY_OFFLINE_MESSAGE,
            companyName: effectiveCompany,
            targetUrl: conn.targetUrl,
            stockItems: [],
            parties: [],
          },
          200,
          corsHeaders
        );
      }
      stockItems = parseTallyMasterScanStockItemsXml(stockRes.text);
    }

    if (scope === 'both' || scope === 'parties') {
      const groupsRes = await postXmlToTally(
        conn.targetUrl,
        buildTallyGroupsExportXml(effectiveCompany),
        settings.timeoutMs,
        fetchImpl
      );
      const groupParentMap = groupsRes.ok ? parseTallyGroupsHierarchyXml(groupsRes.text) : {};
      if (!groupsRes.ok) {
        warnings.push(
          'Group hierarchy could not be fetched; matching direct Sundry Debtors / Sundry Creditors groups.'
        );
      }
      const ledgersRes = await postXmlToTally(
        conn.targetUrl,
        buildTallyPartyLedgersExportXml(effectiveCompany),
        settings.timeoutMs,
        fetchImpl
      );
      if (!ledgersRes.ok) {
        return jsonResponse(
          {
            ok: false,
            offline: true,
            code: 'TALLY_UNREACHABLE',
            error: ledgersRes.error || TALLY_OFFLINE_MESSAGE,
            companyName: effectiveCompany,
            targetUrl: conn.targetUrl,
            stockItems: [],
            parties: [],
          },
          200,
          corsHeaders
        );
      }
      parties = parseTallyMasterScanPartiesXml(ledgersRes.text, groupParentMap);
    }

    return jsonResponse(
      {
        ok: true,
        offline: false,
        companyName: effectiveCompany,
        targetUrl: conn.targetUrl,
        scannedAt: new Date().toISOString(),
        stockItems,
        parties,
        warnings: warnings.length > 0 ? warnings : undefined,
      } satisfies TallyMasterScanResponse,
      200,
      corsHeaders
    );
  }

  if (path === '/api/tally/master-counts') {
    if (method !== 'GET') return methodNotAllowed('GET, OPTIONS', corsHeaders, path);
    const denied = requireRolePermission(
      request,
      'master_creation.dashboard.view',
      corsHeaders,
      'Permission denied: your role is not permitted to inspect master record counts.',
      false
    );
    if (denied) return denied;

    const sb = getSupabaseRestConfig(env);
    if (!sb.url || !sb.key) {
      return jsonResponse(
        {
          ok: false,
          configured: false,
          error: 'Supabase environment variables are not set on the Worker.',
        },
        200,
        corsHeaders
      );
    }

    const countTable = async (table: string): Promise<{ count: number | null; error?: string }> => {
      try {
        const res = await fetch(`${sb.url}/rest/v1/${table}?select=id&limit=1`, {
          headers: {
            apikey: sb.key,
            Authorization: `Bearer ${sb.key}`,
            Prefer: 'count=exact',
          },
        });
        if (!res.ok) return { count: null, error: `HTTP ${res.status}` };
        const range = res.headers.get('content-range') || '';
        const match = range.match(/\/(\d+)$/);
        if (match) return { count: parseInt(match[1], 10) };
        const rows = (await res.json()) as unknown[];
        return { count: Array.isArray(rows) ? rows.length : 0 };
      } catch (err) {
        return { count: null, error: err instanceof Error ? err.message : 'Fetch error' };
      }
    };

    const [ssaItems, ssaParties, ssaMasterRecords, tallyParties, tallyStockItems] =
      await Promise.all([
        countTable('ssa_items'),
        countTable('ssa_parties'),
        countTable('ssa_master_records'),
        countTable('tally_parties'),
        countTable('tally_stock_items'),
      ]);

    return jsonResponse(
      {
        ok: true,
        configured: true,
        relational: {
          ssa_items: ssaItems,
          ssa_parties: ssaParties,
          ssa_master_records: ssaMasterRecords,
          tally_parties: tallyParties,
          tally_stock_items: tallyStockItems,
        },
      },
      200,
      corsHeaders
    );
  }

  // ============================================================================
  // AUDIT LOGIN & SUPABASE RECEIVING SCHEMA
  // ============================================================================
  if (path === '/api/audit/login') {
    if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  if (path === '/api/supabase/ensure-receiving-schema') {
    if (method !== 'POST') return methodNotAllowed('POST, OPTIONS', corsHeaders, path);
    const denied = requireRolePermission(
      request,
      'purchase_receiving.grn.add',
      corsHeaders,
      'Permission denied: your role cannot bootstrap receiving photo storage.',
      true
    );
    if (denied) return denied;

    const sb = getSupabaseRestConfig(env);
    if (!sb.url || !sb.hasServiceRole) {
      return jsonResponse(
        {
          ok: false,
          configured: false,
          bucketReady: false,
          schemaReady: false,
        },
        200,
        corsHeaders
      );
    }

    const authHeaders = {
      apikey: sb.key,
      Authorization: `Bearer ${sb.key}`,
      'Content-Type': 'application/json',
    };

    let bucketReady = false;
    let schemaReady = false;

    try {
      const bucketRes = await fetch(`${sb.url}/storage/v1/bucket`, {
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
      // non-fatal
    }

    try {
      const rpcRes = await fetch(`${sb.url}/rest/v1/rpc/ensure_receiving_photos_schema`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      if (rpcRes.ok) {
        schemaReady = true;
      }
    } catch {
      // non-fatal
    }

    return jsonResponse(
      {
        ok: bucketReady || schemaReady,
        configured: true,
        bucketReady,
        schemaReady,
      },
      200,
      corsHeaders
    );
  }

  return null;
}
