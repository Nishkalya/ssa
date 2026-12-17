export interface DeletionAuditLogRecord {
  id: string;
  timestamp: string; // ISO string
  date: string; // YYYY-MM-DD
  userId: string;
  userName: string;
  userRole: string;
  moduleKey: string;
  moduleName: string;
  recordId: string;
  recordTitle: string;
  details: string;
}

export function createDeletionAuditLog(params: {
  currentUser: { id: string; name: string; role: string };
  moduleKey: string;
  moduleName: string;
  recordId: string;
  recordTitle: string;
  details?: string;
}): DeletionAuditLogRecord {
  const now = new Date();
  return {
    id: `del-audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now.toISOString(),
    date: now.toISOString().slice(0, 10),
    userId: params.currentUser.id,
    userName: params.currentUser.name,
    userRole: params.currentUser.role,
    moduleKey: params.moduleKey,
    moduleName: params.moduleName,
    recordId: params.recordId,
    recordTitle: params.recordTitle,
    details: params.details || `Deleted record ${params.recordTitle} from ${params.moduleName}`,
  };
}
