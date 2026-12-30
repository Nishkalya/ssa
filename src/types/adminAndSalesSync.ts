import { EmailAlertMode, TallySmtpConfigPublic } from './tallyHistory';

export type OrderNumberingMode = 'AUTO' | 'MANUAL';

export interface AdminSettingRow {
  key: string;
  value: string;
  is_secret: boolean;
  updated_by: string;
  updated_at: string;
}

export interface AdminSystemSettings {
  // A) Tally connection
  tally: {
    host: string;
    port: number; // default 9000 (configurable e.g. 9000 or 9472)
    companyName: string;
    timeoutMs: number;
    retryCount: number;
    retryDelayMs: number;
  };
  // B) Sync
  sync: {
    intervalMinutes: number; // default 3, range 2 to 5
    mastersSyncEnabled: boolean;
    vouchersSyncEnabled: boolean;
    salesOrderSyncEnabled: boolean;
    hourlyDeletionReconcileEnabled: boolean;
    reconcileIntervalMinutes: number;
  };
  // C) Order numbering
  numbering: {
    mode: OrderNumberingMode; // default 'MANUAL'
    prefix: string; // e.g. 'SO-'
    nextNumber: number; // managed by ERP single-source generator
    padLength: number; // e.g. 4 -> SO-0001
  };
  // D) History and archive
  history: {
    retentionYears: number; // default 2
    snapshotStorageMode: 'changed-only';
    captureEditLogEnabled: boolean; // default true
  };
  // E) High-risk rules
  highRisk: {
    amountThreshold: number; // default 100000 (1,00,000)
    editAgeThresholdDays: number; // default 30
    alwaysFlagDeletions: boolean; // default true
  };
  // F) Email (SMTP)
  email: {
    enabled: boolean;
    mode: EmailAlertMode; // 'per-change' | 'digest-15m'
    digestIntervalMinutes: number; // default 15
    maxRetries: number; // default 5
    recipients: string[];
    erpBaseUrl: string;
    smtp: TallySmtpConfigPublic;
  };
}

export interface AdminSettingsUpdatePayload {
  tally?: Partial<AdminSystemSettings['tally']>;
  sync?: Partial<AdminSystemSettings['sync']>;
  numbering?: Partial<AdminSystemSettings['numbering']> & {
    confirmModeChange?: boolean;
  };
  history?: Partial<Omit<AdminSystemSettings['history'], 'snapshotStorageMode'>>;
  highRisk?: Partial<AdminSystemSettings['highRisk']>;
  email?: {
    enabled?: boolean;
    mode?: EmailAlertMode;
    digestIntervalMinutes?: number;
    maxRetries?: number;
    recipients?: string[];
    erpBaseUrl?: string;
    smtp?: {
      host?: string;
      port?: number;
      username?: string;
      password?: string;
      clearPassword?: boolean;
      senderName?: string;
      senderAddress?: string;
      tls?: boolean;
    };
  };
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  entity: string;
  oldValue: string | null;
  newValue: string | null;
  createdAt: string;
}

export interface AdminManagedUser {
  id: string;
  name: string;
  userId: string;
  role: 'Admin' | 'Operator' | 'Viewer';
  status: 'Active' | 'Disabled';
  createdAt: string;
  updatedAt: string;
}

export interface SystemHealthSnapshot {
  tallyOnline: boolean;
  tallyStatusLabel: 'Online' | 'Offline';
  openCompanyName: string | null;
  lastSyncAt: string | null;
  lastSalesOrderSyncAt: string | null;
  pendingEmailQueueCount: number;
  failedSyncCount: number;
  supabaseConfigured: boolean;
  supabaseStatus: 'Connected' | 'Local Fallback (No Service Key)' | 'Unreachable';
  checkedAt: string;
}

export interface TallyTestConnectionResult {
  ok: boolean;
  online: boolean;
  statusLabel: 'Online' | 'Offline';
  targetUrl: string;
  openCompanyName: string | null;
  loadedCompanies: string[];
  elapsedMs: number;
  message: string;
}

export interface AdminConfigStateResponse {
  ok: boolean;
  settings: AdminSystemSettings;
  settingRows: AdminSettingRow[];
  users: AdminManagedUser[];
  auditLogs: AuditLogEntry[];
  health: SystemHealthSnapshot;
  lastSyncRunSummary: {
    lastRunAt: string | null;
    status: string;
    message: string;
  };
}

// ============================================================================
// TWO-WAY SALES ORDER SYNC TYPES
// ============================================================================

export type SalesOrderOrigin = 'erp' | 'tally';
export type SalesOrderSyncStatus = 'draft' | 'pushed' | 'synced' | 'failed';

export interface TallyPartyMasterRef {
  id: string;
  name: string;
  tallyGuid: string;
  gstin?: string;
}

export interface TallyStockItemMasterRef {
  id: string;
  name: string;
  tallyGuid: string;
  unit: string;
  defaultRate?: number;
}

export interface SyncedSalesOrderItem {
  id: string;
  salesOrderId: string;
  stockItemId: string;
  stockItemName: string;
  stockItemTallyGuid: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
}

export interface SyncedSalesOrder {
  id: string;
  orderNumber: string;
  origin: SalesOrderOrigin;
  tallyGuid: string | null;
  partyId: string;
  partyName: string;
  partyTallyGuid: string;
  orderDate: string; // YYYY-MM-DD
  status: SalesOrderSyncStatus;
  narration: string;
  totalAmount: number;
  items: SyncedSalesOrderItem[];
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SalesOrderSyncLogRow {
  id: string;
  direction: 'erp_to_tally' | 'tally_to_erp';
  orderNumber: string;
  tallyGuid: string | null;
  status: 'synced' | 'skipped' | 'conflict' | 'failed' | 'dry_run';
  errorMessage: string | null;
  createdAt: string;
}

export type SalesOrderConflictType =
  | 'numbering_conflict'
  | 'missing_party_guid'
  | 'missing_item_guid';

export interface SalesOrderConflict {
  id: string;
  type: SalesOrderConflictType;
  direction: 'erp_to_tally' | 'tally_to_erp';
  orderNumber: string;
  tallyGuid: string | null;
  missingName?: string;
  details: string;
  createdAt: string;
  resolved?: boolean;
}

export interface TallySalesOrderXmlItem {
  stockItemName: string;
  stockItemGuid?: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
}

export interface TallySalesOrderXmlRecord {
  guid: string;
  alterId: number;
  orderNumber: string;
  orderDate: string; // YYYY-MM-DD
  partyName: string;
  partyGuid?: string;
  narration: string;
  items: TallySalesOrderXmlItem[];
}

export interface DryRunPreviewItem {
  action: 'would_create' | 'would_skip_echo' | 'conflict_numbering' | 'conflict_missing_master';
  orderNumber: string;
  tallyGuid: string;
  partyName: string;
  orderDate: string;
  totalAmount: number;
  reason: string;
}

export interface DryRunPreviewResult {
  ranAt: string;
  tallyOnline: boolean;
  message: string;
  items: DryRunPreviewItem[];
}

export interface CreateSyncedSalesOrderInput {
  partyId: string;
  orderDate: string;
  narration?: string;
  pushImmediately?: boolean;
  items: Array<{
    stockItemId: string;
    quantity: number;
    rate: number;
    unit?: string;
  }>;
}

export interface SalesOrderSyncStateResponse {
  ok: boolean;
  orders: SyncedSalesOrder[];
  syncLogs: SalesOrderSyncLogRow[];
  conflicts: SalesOrderConflict[];
  parties: TallyPartyMasterRef[];
  stockItems: TallyStockItemMasterRef[];
  nextOrderNumberPreview: string;
  numberingMode: OrderNumberingMode;
  salesOrderSyncEnabled: boolean;
  lastSalesOrderAlterId: number;
  connection: {
    online: boolean;
    statusLabel: 'Online' | 'Offline';
    lastSyncAt: string | null;
    lastError: string | null;
  };
}
