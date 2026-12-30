import { ERPUser } from '../types/erp';
import {
  AdminConfigStateResponse,
  AdminSettingsUpdatePayload,
  CreateSyncedSalesOrderInput,
  DryRunPreviewResult,
  SalesOrderSyncStateResponse,
  SyncedSalesOrder,
  TallyTestConnectionResult,
} from '../types/adminAndSalesSync';
import { resolveEffectiveErpRole } from './userManagement';

function buildActorHeaders(user: ERPUser | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (user) {
    headers['X-ERP-User-Role'] = resolveEffectiveErpRole(user);
    headers['X-ERP-User-Id'] = user.userId || user.id;
    headers['X-ERP-User-Name'] = user.name || user.userId;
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

// ============================================================================
// AUDIT LOGIN
// ============================================================================

export async function recordLoginAudit(user: ERPUser): Promise<void> {
  try {
    await fetch('/api/audit/login', {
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
  user: ERPUser | null
): Promise<AdminConfigStateResponse> {
  const res = await fetch('/api/admin-config/state', {
    method: 'GET',
    headers: buildActorHeaders(user),
  });
  const data = await parseJsonSafe<AdminConfigStateResponse & { error?: string }>(res);
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Failed to load Admin Configuration (HTTP ${res.status})`);
  }
  return data;
}

export async function saveAdminConfigSettings(
  payload: AdminSettingsUpdatePayload,
  user: ERPUser | null
): Promise<AdminConfigStateResponse & { message?: string }> {
  const res = await fetch('/api/admin-config/settings', {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe<AdminConfigStateResponse & { error?: string; message?: string }>(
    res
  );
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Failed to save settings (HTTP ${res.status})`);
  }
  return data;
}

export async function testAdminTallyConnection(
  user: ERPUser | null
): Promise<{ ok: boolean; testResult: TallyTestConnectionResult; state: AdminConfigStateResponse }> {
  const res = await fetch('/api/admin-config/test-connection', {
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
  return data;
}

export async function triggerAdminSyncNow(
  user: ERPUser | null
): Promise<{
  ok: boolean;
  historyMessage: string;
  salesOrderMessage: string;
  state: AdminConfigStateResponse;
}> {
  const res = await fetch('/api/admin-config/sync-now', {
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
  return data;
}

export async function addAdminManagedUser(
  input: { name: string; userId: string; role: 'Admin' | 'Operator' | 'Viewer' },
  user: ERPUser | null
): Promise<AdminConfigStateResponse> {
  const res = await fetch('/api/admin-config/users', {
    method: 'POST',
    headers: buildActorHeaders(user),
    body: JSON.stringify(input),
  });
  const data = await parseJsonSafe<AdminConfigStateResponse & { error?: string }>(res);
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Failed to add user (HTTP ${res.status})`);
  }
  return data;
}

export async function updateAdminManagedUser(
  id: string,
  patch: { role?: 'Admin' | 'Operator' | 'Viewer'; status?: 'Active' | 'Disabled' },
  user: ERPUser | null
): Promise<AdminConfigStateResponse> {
  const res = await fetch(`/api/admin-config/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: buildActorHeaders(user),
    body: JSON.stringify(patch),
  });
  const data = await parseJsonSafe<AdminConfigStateResponse & { error?: string }>(res);
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Failed to update user (HTTP ${res.status})`);
  }
  return data;
}

export async function sendAdminTestEmail(
  recipient: string | undefined,
  user: ERPUser | null
): Promise<{ ok: boolean; message: string; state: AdminConfigStateResponse }> {
  const res = await fetch('/api/admin-config/test-email', {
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
  return data;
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
  const res = await fetch('/api/admin-config/retry-emails', {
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
  return data;
}

// ============================================================================
// TWO-WAY SALES ORDER SYNC API
// ============================================================================

export async function fetchSalesOrderSyncState(
  user: ERPUser | null
): Promise<SalesOrderSyncStateResponse> {
  const res = await fetch('/api/sales-order-sync/state', {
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
  const res = await fetch('/api/sales-order-sync/orders', {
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
  const res = await fetch(endpoint, {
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
  const res = await fetch('/api/sales-order-sync/sync', {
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
