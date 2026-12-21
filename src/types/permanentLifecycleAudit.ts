export type TransactionLifecycleAction =
  | 'CREATED'
  | 'MODIFIED'
  | 'UPDATED'
  | 'DELETED'
  | 'CASCADING_REVERSAL'
  | 'APPROVED'
  | 'PAYMENT_RECEIPT';

export interface PermanentLifecycleAuditRecord {
  id: string;
  timestamp: string; // ISO string
  date: string; // YYYY-MM-DD
  action: TransactionLifecycleAction;
  moduleKey: string;
  moduleName: string;
  recordId: string;
  recordReference: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  summary: string;
  changesJson?: string;
  snapshotJson?: string;
}

export function createLifecycleAuditRecord(params: {
  action: TransactionLifecycleAction;
  moduleKey: string;
  moduleName: string;
  recordId: string;
  recordReference: string;
  currentUser: { id: string; name: string; role: string };
  summary: string;
  changes?: Record<string, any>;
  snapshot?: unknown;
}): PermanentLifecycleAuditRecord {
  const now = new Date();
  return {
    id: `lifecycle-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now.toISOString(),
    date: now.toISOString().slice(0, 10),
    action: params.action,
    moduleKey: params.moduleKey,
    moduleName: params.moduleName,
    recordId: params.recordId,
    recordReference: params.recordReference,
    actorId: params.currentUser.id,
    actorName: params.currentUser.name,
    actorRole: params.currentUser.role,
    summary: params.summary,
    changesJson: params.changes ? JSON.stringify(params.changes) : undefined,
    snapshotJson:
      params.snapshot !== undefined ? JSON.stringify(params.snapshot) : undefined,
  };
}
