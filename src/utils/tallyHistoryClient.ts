import {
  TallyHistorySettingsUpdateInput,
  TallyHistoryStateResponse,
  TallySyncRunLog,
} from '../types/tallyHistory';
import { ERPUser } from '../types/erp';

const BASE = '/api/tally-history';

function buildHeaders(user?: ERPUser | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (user?.role) {
    headers['X-ERP-User-Role'] = user.role;
  }
  if (user?.id) {
    headers['X-ERP-User-Id'] = user.id;
  }
  return headers;
}

export async function fetchTallyHistoryState(
  user?: ERPUser | null
): Promise<TallyHistoryStateResponse> {
  const res = await fetch(`${BASE}/state`, {
    method: 'GET',
    headers: buildHeaders(user),
  });
  const data = (await res.json()) as TallyHistoryStateResponse & { error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || `Failed to load Tally History (${res.status})`);
  }
  return data;
}

export async function triggerTallyHistorySync(user?: ERPUser | null): Promise<{
  ok: boolean;
  log?: TallySyncRunLog;
  state: TallyHistoryStateResponse;
  error?: string;
}> {
  const res = await fetch(`${BASE}/sync`, {
    method: 'POST',
    headers: buildHeaders(user),
    body: '{}',
  });
  return (await res.json()) as {
    ok: boolean;
    log?: TallySyncRunLog;
    state: TallyHistoryStateResponse;
    error?: string;
  };
}

export async function triggerTallyHistoryReconcile(user?: ERPUser | null): Promise<{
  ok: boolean;
  log?: TallySyncRunLog;
  state: TallyHistoryStateResponse;
  error?: string;
}> {
  const res = await fetch(`${BASE}/reconcile`, {
    method: 'POST',
    headers: buildHeaders(user),
    body: '{}',
  });
  return (await res.json()) as {
    ok: boolean;
    log?: TallySyncRunLog;
    state: TallyHistoryStateResponse;
    error?: string;
  };
}

export async function triggerTallyHistoryArchive(user?: ERPUser | null): Promise<{
  ok: boolean;
  archivedMoved?: number;
  state?: TallyHistoryStateResponse;
  error?: string;
}> {
  const res = await fetch(`${BASE}/archive`, {
    method: 'POST',
    headers: buildHeaders(user),
    body: '{}',
  });
  return (await res.json()) as {
    ok: boolean;
    archivedMoved?: number;
    state?: TallyHistoryStateResponse;
    error?: string;
  };
}

export async function saveTallyHistorySettings(
  input: TallyHistorySettingsUpdateInput,
  user?: ERPUser | null
): Promise<{
  ok: boolean;
  error?: string;
  state?: TallyHistoryStateResponse;
}> {
  const res = await fetch(`${BASE}/settings`, {
    method: 'POST',
    headers: buildHeaders(user),
    body: JSON.stringify(input),
  });
  return (await res.json()) as {
    ok: boolean;
    error?: string;
    state?: TallyHistoryStateResponse;
  };
}

export async function sendTallyHistoryTestEmail(
  recipient: string | undefined,
  user?: ERPUser | null
): Promise<{
  ok: boolean;
  message?: string;
  error?: string;
  state?: TallyHistoryStateResponse;
}> {
  const res = await fetch(`${BASE}/test-email`, {
    method: 'POST',
    headers: buildHeaders(user),
    body: JSON.stringify({ recipient: recipient || undefined }),
  });
  return (await res.json()) as {
    ok: boolean;
    message?: string;
    error?: string;
    state?: TallyHistoryStateResponse;
  };
}

export async function retryTallyHistoryFailedEmails(user?: ERPUser | null): Promise<{
  ok: boolean;
  retried?: number;
  sent?: number;
  remaining?: number;
  state?: TallyHistoryStateResponse;
  error?: string;
}> {
  const res = await fetch(`${BASE}/retry-emails`, {
    method: 'POST',
    headers: buildHeaders(user),
    body: '{}',
  });
  return (await res.json()) as {
    ok: boolean;
    retried?: number;
    sent?: number;
    remaining?: number;
    state?: TallyHistoryStateResponse;
    error?: string;
  };
}

export async function flushTallyHistoryDigest(user?: ERPUser | null): Promise<{
  ok: boolean;
  sentCount?: number;
  message?: string;
  state?: TallyHistoryStateResponse;
  error?: string;
}> {
  const res = await fetch(`${BASE}/flush-digest`, {
    method: 'POST',
    headers: buildHeaders(user),
    body: '{}',
  });
  return (await res.json()) as {
    ok: boolean;
    sentCount?: number;
    message?: string;
    state?: TallyHistoryStateResponse;
    error?: string;
  };
}
