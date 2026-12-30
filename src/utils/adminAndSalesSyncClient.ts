import { ERPUser } from '../types/erp';
import {
  AdminConfigStateResponse,
  AdminSettingsUpdatePayload,
  AdminSystemSettings,
  CreateSyncedSalesOrderInput,
  DryRunPreviewResult,
  SalesOrderSyncStateResponse,
  SyncedSalesOrder,
  TallyTestConnectionResult,
} from '../types/adminAndSalesSync';
import { resolveEffectiveErpRole } from './userManagement';

export const ADMIN_CONFIG_TIMEOUT_MS = 8000;

/**
 * Resolves an API path against VITE_API_BASE_URL (when configured).
 * Strips any trailing slash from the base URL to prevent double-slash paths.
 * Falls back to the same-origin relative path (e.g. "/api/...") when empty.
 */
export function resolveApiUrl(path: string, explicitBaseUrl?: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  let rawBase = explicitBaseUrl;
  if (rawBase === undefined) {
    try {
      const env = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
      rawBase = env?.VITE_API_BASE_URL || env?.API_BASE_URL || '';
    } catch {
      rawBase = '';
    }
  }
  const cleanBase = String(rawBase || '').trim().replace(/\/+$/, '');
  if (!cleanBase) return normalizedPath;
  return `${cleanBase}${normalizedPath}`;
}

/**
 * Normalizes an AdminConfigStateResponse defensively without altering any saved values.
 * Ensures nested sections (especially settings.email and settings.email.smtp) are safe objects
 * and never expose secret passwords.
 */
export function normalizeAdminConfigState(
  raw: Partial<AdminConfigStateResponse> | null | undefined
): AdminConfigStateResponse {
  const s = (raw?.settings && typeof raw.settings === 'object'
    ? raw.settings
    : {}) as Partial<AdminSystemSettings>;
  const rawEmail = (s?.email && typeof s.email === 'object'
    ? s.email
    : {}) as Partial<AdminSystemSettings['email']>;
  const rawSmtp = (rawEmail?.smtp && typeof rawEmail.smtp === 'object'
    ? rawEmail.smtp
    : {}) as Partial<AdminSystemSettings['email']['smtp']>;
  const rawTally = (s?.tally && typeof s.tally === 'object'
    ? s.tally
    : {}) as Partial<AdminSystemSettings['tally']>;
  const rawSync = (s?.sync && typeof s.sync === 'object'
    ? s.sync
    : {}) as Partial<AdminSystemSettings['sync']>;
  const rawNumbering = (s?.numbering && typeof s.numbering === 'object'
    ? s.numbering
    : {}) as Partial<AdminSystemSettings['numbering']>;
  const rawHistory = (s?.history && typeof s.history === 'object'
    ? s.history
    : {}) as Partial<AdminSystemSettings['history']>;
  const rawHighRisk = (s?.highRisk && typeof s.highRisk === 'object'
    ? s.highRisk
    : {}) as Partial<AdminSystemSettings['highRisk']>;
  const rawHealth = (raw?.health && typeof raw.health === 'object'
    ? raw.health
    : {}) as Partial<AdminConfigStateResponse['health']>;
  const rawSummary = (raw?.lastSyncRunSummary && typeof raw.lastSyncRunSummary === 'object'
    ? raw.lastSyncRunSummary
    : {}) as Partial<AdminConfigStateResponse['lastSyncRunSummary']>;

  return {
    ok: Boolean(raw?.ok),
    settings: {
      tally: {
        host: rawTally.host ?? '',
        port: Number.isFinite(Number(rawTally.port)) ? Number(rawTally.port) : 9000,
        companyName: rawTally.companyName ?? '',
        timeoutMs: Number.isFinite(Number(rawTally.timeoutMs)) ? Number(rawTally.timeoutMs) : 8000,
        retryCount: Number.isFinite(Number(rawTally.retryCount)) ? Number(rawTally.retryCount) : 2,
        retryDelayMs: Number.isFinite(Number(rawTally.retryDelayMs))
          ? Number(rawTally.retryDelayMs)
          : 1500,
      },
      sync: {
        intervalMinutes: Number.isFinite(Number(rawSync.intervalMinutes))
          ? Number(rawSync.intervalMinutes)
          : 3,
        mastersSyncEnabled: rawSync.mastersSyncEnabled ?? true,
        vouchersSyncEnabled: rawSync.vouchersSyncEnabled ?? true,
        salesOrderSyncEnabled: rawSync.salesOrderSyncEnabled ?? true,
        hourlyDeletionReconcileEnabled: rawSync.hourlyDeletionReconcileEnabled ?? true,
        reconcileIntervalMinutes: Number.isFinite(Number(rawSync.reconcileIntervalMinutes))
          ? Number(rawSync.reconcileIntervalMinutes)
          : 60,
      },
      numbering: {
        mode: rawNumbering.mode === 'AUTO' ? 'AUTO' : 'MANUAL',
        prefix: rawNumbering.prefix ?? 'SO-',
        nextNumber: Number.isFinite(Number(rawNumbering.nextNumber))
          ? Number(rawNumbering.nextNumber)
          : 1001,
        padLength: Number.isFinite(Number(rawNumbering.padLength))
          ? Number(rawNumbering.padLength)
          : 4,
      },
      history: {
        retentionYears: Number.isFinite(Number(rawHistory.retentionYears))
          ? Number(rawHistory.retentionYears)
          : 2,
        snapshotStorageMode: 'changed-only',
        captureEditLogEnabled: rawHistory.captureEditLogEnabled ?? true,
      },
      highRisk: {
        amountThreshold: Number.isFinite(Number(rawHighRisk.amountThreshold))
          ? Number(rawHighRisk.amountThreshold)
          : 100000,
        editAgeThresholdDays: Number.isFinite(Number(rawHighRisk.editAgeThresholdDays))
          ? Number(rawHighRisk.editAgeThresholdDays)
          : 30,
        alwaysFlagDeletions: rawHighRisk.alwaysFlagDeletions ?? true,
      },
      email: {
        enabled: rawEmail.enabled ?? false,
        mode: rawEmail.mode === 'digest-15m' ? 'digest-15m' : 'per-change',
        digestIntervalMinutes: Number.isFinite(Number(rawEmail.digestIntervalMinutes))
          ? Number(rawEmail.digestIntervalMinutes)
          : 15,
        maxRetries: Number.isFinite(Number(rawEmail.maxRetries))
          ? Number(rawEmail.maxRetries)
          : 5,
        recipients: Array.isArray(rawEmail.recipients)
          ? rawEmail.recipients.map((r) => String(r ?? '').trim()).filter(Boolean)
          : [],
        erpBaseUrl: rawEmail.erpBaseUrl ?? '',
        smtp: {
          host: rawSmtp.host ?? '',
          port: Number.isFinite(Number(rawSmtp.port)) ? Number(rawSmtp.port) : 587,
          username: rawSmtp.username ?? '',
          hasPassword: Boolean(rawSmtp.hasPassword),
          senderName: rawSmtp.senderName ?? '',
          senderAddress: rawSmtp.senderAddress ?? '',
          tls: rawSmtp.tls !== false,
        },
      },
    },
    settingRows: Array.isArray(raw?.settingRows) ? raw.settingRows : [],
    users: Array.isArray(raw?.users) ? raw.users : [],
    auditLogs: Array.isArray(raw?.auditLogs) ? raw.auditLogs : [],
    health: {
      tallyOnline: Boolean(rawHealth.tallyOnline),
      tallyStatusLabel: rawHealth.tallyStatusLabel === 'Online' ? 'Online' : 'Offline',
      openCompanyName: rawHealth.openCompanyName ?? null,
      lastSyncAt: rawHealth.lastSyncAt ?? null,
      lastSalesOrderSyncAt: rawHealth.lastSalesOrderSyncAt ?? null,
      pendingEmailQueueCount: Number(rawHealth.pendingEmailQueueCount) || 0,
      failedSyncCount: Number(rawHealth.failedSyncCount) || 0,
      supabaseConfigured: Boolean(rawHealth.supabaseConfigured),
      supabaseStatus: rawHealth.supabaseStatus ?? 'Local Fallback (No Service Key)',
      checkedAt: rawHealth.checkedAt ?? '',
    },
    lastSyncRunSummary: {
      lastRunAt: rawSummary.lastRunAt ?? null,
      status: rawSummary.status ?? 'unknown',
      message: rawSummary.message ?? '',
    },
  };
}

/**
 * Validates that an HTTP response actually returned an AdminConfigStateResponse
 * (rejecting e.g. a Cloudflare Worker /api/tallyProxy health payload that also has { ok: true }).
 */
export function validateAdminConfigStateResponse(
  data: unknown,
  httpStatus: number,
  fallbackMessage = 'Failed to load Admin Configuration'
): AdminConfigStateResponse {
  const obj = data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  if (!obj || obj.ok !== true) {
    const errMsg = typeof obj?.error === 'string' && obj.error.trim()
      ? obj.error.trim()
      : `${fallbackMessage} (HTTP ${httpStatus})`;
    throw new Error(errMsg);
  }
  if (!obj.settings || typeof obj.settings !== 'object') {
    throw new Error(
      obj.proxy === 'active'
        ? 'Admin Configuration API is not served by this endpoint (received Tally proxy health response). Please verify the backend API URL.'
        : 'Admin Configuration response was missing settings data. Please retry or sign in again.'
    );
  }
  return normalizeAdminConfigState(obj as Partial<AdminConfigStateResponse>);
}

function buildActorHeaders(user: ERPUser | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (user) {
    headers['X-ERP-User-Role'] = resolveEffectiveErpRole(user);
    headers['X-ERP-User-Id'] = user.userId || user.id || '';
    headers['X-ERP-User-Name'] = user.name || user.userId || '';
  }
  return headers;
}

async function parseJsonSafe<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Server returned HTTP ${res.status}`);
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = ADMIN_CONFIG_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(
        `Request timed out after ${Math.round(timeoutMs / 1000)} seconds. Please check your connection and retry.`
      );
    }
    throw err;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

// ============================================================================
// AUDIT LOGIN
// ============================================================================

export async function recordLoginAudit(user: ERPUser): Promise<void> {
  try {
    await fetch(resolveApiUrl('/api/audit/login'), {
      method: 'POST',
      headers: buildActorHeaders(user),
      body: JSON.stringify({
        userId: user.userId,
        name: user.name,
        role: resolveEffectiveErpRole(user),
      }),
    });
  } catch {
    // non-fatal
  }
}

// ============================================================================
// ADMIN CONFIGURATION API (STRICT ADMIN ONLY)
// ============================================================================

export async function fetchAdminConfigState(
  user: ERPUser | null,
  timeoutMs = ADMIN_CONFIG_TIMEOUT_MS
): Promise<AdminConfigStateResponse> {
  if (!user || (!user.id && !user.userId)) {
    throw new Error('Could not load user details. Please sign in again.');
  }
  const res = await fetchWithTimeout(
    resolveApiUrl('/api/admin-config/state'),
    {
      method: 'GET',
      headers: buildActorHeaders(user),
    },
    timeoutMs
  );
  const data = await parseJsonSafe<unknown>(res);
  if (!res.ok) {
    const errObj = data && typeof data === 'object' ? (data as { error?: string }) : null;
    throw new Error(errObj?.error || `Failed to load Admin Configuration (HTTP ${res.status})`);
  }
  return validateAdminConfigStateResponse(data, res.status, 'Failed to load Admin Configuration');
}

export async function saveAdminConfigSettings(
  payload: AdminSettingsUpdatePayload,
  user: ERPUser | null
): Promise<AdminConfigStateResponse & { message?: string }> {
  if (!user || (!user.id && !user.userId)) {
    throw new Error('Could not load user details. Please sign in again.');
  }
  const res = await fetchWithTimeout(resolveApiUrl('/api/admin-config/settings'), {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe<Record<string, unknown>>(res);
  if (!res.ok) {
    const errMsg = typeof data?.error === 'string' ? data.error : undefined;
    throw new Error(errMsg || `Failed to save settings (HTTP ${res.status})`);
  }
  const normalized = validateAdminConfigStateResponse(data, res.status, 'Failed to save settings');
  return {
    ...normalized,
    ...(typeof data?.message === 'string' ? { message: data.message } : {}),
  };
}

export async function testAdminTallyConnection(
  user: ERPUser | null
): Promise<{ ok: boolean; testResult: TallyTestConnectionResult; state: AdminConfigStateResponse }> {
  if (!user || (!user.id && !user.userId)) {
    throw new Error('Could not load user details. Please sign in again.');
  }
  const res = await fetchWithTimeout(resolveApiUrl('/api/admin-config/test-connection'), {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: '{}',
  });
  const data = await parseJsonSafe<{
    ok: boolean;
    testResult: TallyTestConnectionResult;
    state: AdminConfigStateResponse;
    error?: string;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || `Connection test failed (HTTP ${res.status})`);
  }
  return {
    ...data,
    state: validateAdminConfigStateResponse(data.state, res.status, 'Connection test failed'),
  };
}

export async function triggerAdminSyncNow(
  user: ERPUser | null
): Promise<{
  ok: boolean;
  historyMessage: string;
  salesOrderMessage: string;
  state: AdminConfigStateResponse;
}> {
  if (!user || (!user.id && !user.userId)) {
    throw new Error('Could not load user details. Please sign in again.');
  }
  const res = await fetchWithTimeout(resolveApiUrl('/api/admin-config/sync-now'), {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: '{}',
  });
  const data = await parseJsonSafe<{
    ok: boolean;
    historyMessage: string;
    salesOrderMessage: string;
    state: AdminConfigStateResponse;
    error?: string;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || `Manual sync failed (HTTP ${res.status})`);
  }
  return {
    ...data,
    state: validateAdminConfigStateResponse(data.state, res.status, 'Manual sync failed'),
  };
}

export async function addAdminManagedUser(
  input: { name: string; userId: string; role: 'Admin' | 'Operator' | 'Viewer' },
  user: ERPUser | null
): Promise<AdminConfigStateResponse> {
  if (!user || (!user.id && !user.userId)) {
    throw new Error('Could not load user details. Please sign in again.');
  }
  const res = await fetchWithTimeout(resolveApiUrl('/api/admin-config/users'), {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: JSON.stringify(input),
  });
  const data = await parseJsonSafe<unknown>(res);
  if (!res.ok) {
    const errObj = data && typeof data === 'object' ? (data as { error?: string }) : null;
    throw new Error(errObj?.error || `Failed to add user (HTTP ${res.status})`);
  }
  return validateAdminConfigStateResponse(data, res.status, 'Failed to add user');
}

export async function updateAdminManagedUser(
  id: string,
  patch: { role?: 'Admin' | 'Operator' | 'Viewer'; status?: 'Active' | 'Disabled' },
  user: ERPUser | null
): Promise<AdminConfigStateResponse> {
  if (!user || (!user.id && !user.userId)) {
    throw new Error('Could not load user details. Please sign in again.');
  }
  const res = await fetchWithTimeout(
    resolveApiUrl(`/api/admin-config/users/${encodeURIComponent(id)}`),
    {
      method: 'PATCH',
      headers: buildActorHeaders(user),
      body: JSON.stringify(patch),
    }
  );
  const data = await parseJsonSafe<unknown>(res);
  if (!res.ok) {
    const errObj = data && typeof data === 'object' ? (data as { error?: string }) : null;
    throw new Error(errObj?.error || `Failed to update user (HTTP ${res.status})`);
  }
  return validateAdminConfigStateResponse(data, res.status, 'Failed to update user');
}

export async function sendAdminTestEmail(
  recipient: string | undefined,
  user: ERPUser | null
): Promise<{ ok: boolean; message: string; state: AdminConfigStateResponse }> {
  if (!user || (!user.id && !user.userId)) {
    throw new Error('Could not load user details. Please sign in again.');
  }
  const res = await fetchWithTimeout(resolveApiUrl('/api/admin-config/test-email'), {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: JSON.stringify({ recipient }),
  });
  const data = await parseJsonSafe<{
    ok: boolean;
    message: string;
    state: AdminConfigStateResponse;
    error?: string;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || `Failed to send test email (HTTP ${res.status})`);
  }
  return {
    ...data,
    state: validateAdminConfigStateResponse(data.state, res.status, 'Failed to send test email'),
  };
}

export async function retryAdminQueuedEmails(
  user: ERPUser | null
): Promise<{
  ok: boolean;
  retried: number;
  sent: number;
  remaining: number;
  state: AdminConfigStateResponse;
}> {
  if (!user || (!user.id && !user.userId)) {
    throw new Error('Could not load user details. Please sign in again.');
  }
  const res = await fetchWithTimeout(resolveApiUrl('/api/admin-config/retry-emails'), {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: '{}',
  });
  const data = await parseJsonSafe<{
    ok: boolean;
    retried: number;
    sent: number;
    remaining: number;
    state: AdminConfigStateResponse;
    error?: string;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || `Failed to retry email queue (HTTP ${res.status})`);
  }
  return {
    ...data,
    state: validateAdminConfigStateResponse(data.state, res.status, 'Failed to retry email queue'),
  };
}

// ============================================================================
// TWO-WAY SALES ORDER SYNC API
// ============================================================================

export async function fetchSalesOrderSyncState(
  user: ERPUser | null
): Promise<SalesOrderSyncStateResponse> {
  const res = await fetchWithTimeout(resolveApiUrl('/api/sales-order-sync/state'), {
    method: 'GET',
    headers: buildActorHeaders(user),
  });
  const data = await parseJsonSafe<SalesOrderSyncStateResponse & { error?: string }>(res);
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Failed to load Sales Order Sync state (HTTP ${res.status})`);
  }
  return data;
}

export async function createSyncedSalesOrder(
  input: CreateSyncedSalesOrderInput,
  user: ERPUser | null
): Promise<{
  ok: boolean;
  order?: SyncedSalesOrder;
  pushMessage?: string;
  state: SalesOrderSyncStateResponse;
}> {
  const res = await fetchWithTimeout(resolveApiUrl('/api/sales-order-sync/orders'), {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: JSON.stringify(input),
  });
  const data = await parseJsonSafe<{
    ok: boolean;
    order?: SyncedSalesOrder;
    pushMessage?: string;
    error?: string;
    validationErrors?: string[];
    state: SalesOrderSyncStateResponse;
  }>(res);
  if (!res.ok || !data.ok) {
    throw new Error(
      (data.validationErrors && data.validationErrors.join(' ')) ||
        data.error ||
        `Failed to create Sales Order (HTTP ${res.status})`
    );
  }
  return data;
}

export async function pushSyncedSalesOrderToTally(
  orderId: string,
  user: ERPUser | null,
  isRetry = false
): Promise<{
  ok: boolean;
  message: string;
  order?: SyncedSalesOrder;
  state: SalesOrderSyncStateResponse;
}> {
  const endpoint = isRetry
    ? `/api/sales-order-sync/orders/${encodeURIComponent(orderId)}/retry`
    : `/api/sales-order-sync/orders/${encodeURIComponent(orderId)}/push`;
  const res = await fetchWithTimeout(resolveApiUrl(endpoint), {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: '{}',
  });
  const data = await parseJsonSafe<{
    ok: boolean;
    message: string;
    order?: SyncedSalesOrder;
    error?: string;
    state: SalesOrderSyncStateResponse;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || data.message || `Push failed (HTTP ${res.status})`);
  }
  return data;
}

export async function runSalesOrderTallySync(
  dryRun: boolean,
  user: ERPUser | null
): Promise<{
  ok: boolean;
  dryRun: boolean;
  message: string;
  createdCount: number;
  conflictCount: number;
  dryRunPreview: DryRunPreviewResult;
  state: SalesOrderSyncStateResponse;
}> {
  const res = await fetchWithTimeout(resolveApiUrl('/api/sales-order-sync/sync'), {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: JSON.stringify({ dryRun }),
  });
  const data = await parseJsonSafe<{
    ok: boolean;
    dryRun: boolean;
    message: string;
    createdCount: number;
    conflictCount: number;
    dryRunPreview: DryRunPreviewResult;
    error?: string;
    state: SalesOrderSyncStateResponse;
  }>(res);
  if (!res.ok) {
    throw new Error(data.error || `Sales Order sync failed (HTTP ${res.status})`);
  }
  return data;
}
