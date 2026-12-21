import { DeletionAuditLogRecord } from '../types/deletionAudit';
import {
  PermanentLifecycleAuditRecord,
  TransactionLifecycleAction,
} from '../types/permanentLifecycleAudit';

export type AuditActionFilterCategory =
  | 'ALL'
  | 'Created'
  | 'Updated'
  | 'Approved'
  | 'Payment Receipt'
  | 'Deleted'
  | 'Cascade Reversed';

export type AuditDatePeriod =
  | 'all'
  | 'today'
  | 'last-7-days'
  | 'last-30-days'
  | 'this-month'
  | 'custom';

export interface AuditTrailFilters {
  search: string;
  period: AuditDatePeriod;
  fromDate?: string;
  toDate?: string;
  moduleName: string; // 'ALL' or exact moduleName
  actionCategory: AuditActionFilterCategory;
  actorName: string; // 'ALL' or exact actorName
}

export interface UnifiedAuditTrailEntry extends PermanentLifecycleAuditRecord {
  actionCategory: Exclude<AuditActionFilterCategory, 'ALL'>;
  parsedSnapshot: Record<string, unknown> | null;
  parsedChanges: Record<string, unknown> | null;
}

export const PERMANENT_AUDIT_STORAGE_KEY = 'ssa_permanent_lifecycle_audit';
export const DELETION_AUDIT_STORAGE_KEY = 'ssa_deletion_audit_logs';

export function normalizeAuditActionCategory(
  action: TransactionLifecycleAction | string
): Exclude<AuditActionFilterCategory, 'ALL'> {
  switch (action) {
    case 'CREATED':
      return 'Created';
    case 'MODIFIED':
    case 'UPDATED':
      return 'Updated';
    case 'APPROVED':
      return 'Approved';
    case 'PAYMENT_RECEIPT':
      return 'Payment Receipt';
    case 'CASCADING_REVERSAL':
      return 'Cascade Reversed';
    case 'DELETED':
    default:
      return 'Deleted';
  }
}

/**
 * Strictly append-only immutable merge: combines two lists of permanent audit records
 * without ever dropping or overwriting existing entries. Sorted newest-first by timestamp.
 */
export function mergeImmutableAuditLogs<
  T extends { id: string; timestamp?: string }
>(existing: T[], incoming: T[]): T[] {
  const byId = new Map<string, T>();
  for (const item of existing) {
    if (item && item.id) {
      byId.set(item.id, item);
    }
  }
  for (const item of incoming) {
    if (item && item.id && !byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values()).sort((a, b) => {
    const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
    const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
    return tb - ta;
  });
}

function safeParseJsonObject(raw?: string): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>;
    }
    return { value: parsed };
  } catch {
    return null;
  }
}

/**
 * Builds the unified permanent Audit Trail combining lifecycle logs and any standalone
 * legacy deletion audit records, deduplicated so every event appears once and deleted
 * records retain their full preserved snapshot permanently.
 */
export function buildUnifiedAuditTrail(
  lifecycleLogs: PermanentLifecycleAuditRecord[],
  deletionLogs: DeletionAuditLogRecord[] = []
): UnifiedAuditTrailEntry[] {
  const entries: UnifiedAuditTrailEntry[] = [];
  const coveredDeletionSignatures = new Set<string>();

  for (const log of lifecycleLogs) {
    if (!log || !log.id) continue;
    const actionCategory = normalizeAuditActionCategory(log.action);
    const parsedChanges = safeParseJsonObject(log.changesJson);
    const parsedSnapshot =
      safeParseJsonObject(log.snapshotJson) ||
      (parsedChanges && typeof parsedChanges.deletedSnapshot === 'object'
        ? (parsedChanges.deletedSnapshot as Record<string, unknown>)
        : null);

    if (log.action === 'DELETED') {
      coveredDeletionSignatures.add(
        `${log.moduleName}|${log.recordReference}|${log.date}`
      );
    }

    entries.push({
      ...log,
      actionCategory,
      parsedChanges,
      parsedSnapshot,
    });
  }

  for (const del of deletionLogs) {
    if (!del || !del.id) continue;
    const sig = `${del.moduleName}|${del.recordTitle}|${del.date}`;
    if (coveredDeletionSignatures.has(sig)) continue;

    entries.push({
      id: `del-bridge-${del.id}`,
      timestamp: del.timestamp,
      date: del.date,
      action: 'DELETED',
      actionCategory: 'Deleted',
      moduleKey: del.moduleKey,
      moduleName: del.moduleName,
      recordId: del.recordId,
      recordReference: del.recordTitle,
      actorId: del.userId,
      actorName: del.userName,
      actorRole: del.userRole,
      summary: del.details,
      snapshotJson: undefined,
      parsedChanges: null,
      parsedSnapshot: null,
    });
  }

  return entries.sort((a, b) => {
    const ta = a.timestamp ? new Date(a.timestamp).getTime() : 0;
    const tb = b.timestamp ? new Date(b.timestamp).getTime() : 0;
    return tb - ta;
  });
}

function toIsoDateOnly(input: string): string {
  if (!input) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(input)) return input.slice(0, 10);
  const parsed = new Date(input);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

export function filterAuditTrailRecords(
  records: UnifiedAuditTrailEntry[],
  filters: AuditTrailFilters,
  nowDate: Date = new Date()
): UnifiedAuditTrailEntry[] {
  const q = filters.search.trim().toLowerCase();
  const todayIso = nowDate.toISOString().slice(0, 10);
  const monthPrefix = todayIso.slice(0, 7);

  let minIso = '';
  let maxIso = '';

  if (filters.period === 'today') {
    minIso = todayIso;
    maxIso = todayIso;
  } else if (filters.period === 'last-7-days') {
    const d = new Date(nowDate.getTime() - 6 * 86400000);
    minIso = d.toISOString().slice(0, 10);
  } else if (filters.period === 'last-30-days') {
    const d = new Date(nowDate.getTime() - 29 * 86400000);
    minIso = d.toISOString().slice(0, 10);
  } else if (filters.period === 'custom') {
    minIso = filters.fromDate ? toIsoDateOnly(filters.fromDate) : '';
    maxIso = filters.toDate ? toIsoDateOnly(filters.toDate) : '';
  }

  return records.filter((rec) => {
    const recDate = toIsoDateOnly(rec.date || rec.timestamp);

    if (filters.period === 'this-month') {
      if (!recDate.startsWith(monthPrefix)) return false;
    } else {
      if (minIso && recDate < minIso) return false;
      if (maxIso && recDate > maxIso) return false;
    }

    if (filters.moduleName && filters.moduleName !== 'ALL' && rec.moduleName !== filters.moduleName) {
      return false;
    }

    if (
      filters.actionCategory &&
      filters.actionCategory !== 'ALL' &&
      rec.actionCategory !== filters.actionCategory
    ) {
      return false;
    }

    if (filters.actorName && filters.actorName !== 'ALL' && rec.actorName !== filters.actorName) {
      return false;
    }

    if (q) {
      const haystack = [
        rec.recordReference,
        rec.recordId,
        rec.moduleName,
        rec.actionCategory,
        rec.actorName,
        rec.actorRole,
        rec.summary,
        rec.date,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function generateAuditTrailCsv(records: UnifiedAuditTrailEntry[]): string {
  const headers = [
    'Timestamp',
    'Date',
    'Action Type',
    'Module',
    'Record Reference',
    'Record ID',
    'Performed By',
    'Role',
    'Summary / Details',
    'Preserved Snapshot',
  ];

  const rows = records.map((r) => [
    r.timestamp,
    r.date,
    r.actionCategory,
    r.moduleName,
    r.recordReference,
    r.recordId,
    r.actorName,
    r.actorRole,
    r.summary,
    r.snapshotJson || r.changesJson || '',
  ]);

  return [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\n');
}

export function formatAttributionTimestamp(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, '0');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = months[d.getMonth()];
  const yr = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${mon} ${yr}, ${hh}:${mm}`;
}
