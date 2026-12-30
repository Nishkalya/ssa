export type TallyChangeType = 'NEW' | 'EDIT' | 'DELETE';

export type TallyHistoryRecordType =
  | 'Sales'
  | 'Purchase'
  | 'Debit Note'
  | 'Credit Note'
  | 'Receipt'
  | 'Payment'
  | 'Journal'
  | 'Stock Journal'
  | 'Party Master'
  | 'Stock Item Master';

export const TALLY_HISTORY_RECORD_TYPES: TallyHistoryRecordType[] = [
  'Sales',
  'Purchase',
  'Debit Note',
  'Credit Note',
  'Receipt',
  'Payment',
  'Journal',
  'Stock Journal',
  'Party Master',
  'Stock Item Master',
];

export const TALLY_CHANGE_TYPES: TallyChangeType[] = ['NEW', 'EDIT', 'DELETE'];

export type TallyChangeTag =
  | 'Amount changed'
  | 'Party changed'
  | 'Stock item changed'
  | 'Date changed'
  | 'Narration changed';

export const EDIT_LOG_OFF_LABEL = 'Not available (Edit Log off)';

export interface TallyStockLineSnapshot {
  itemName: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
}

export interface TallyRecordSnapshot {
  guid: string;
  masterId?: string;
  alterId: number;
  recordKind: 'voucher' | 'party_master' | 'stock_item_master';
  voucherType: TallyHistoryRecordType;
  voucherNumber: string;
  date: string; // YYYY-MM-DD
  partyName: string;
  amount: number;
  narration?: string;
  reference?: string;
  gstin?: string;
  parentGroup?: string;
  partyClosingBalance?: number; // outstanding balance of party at time of snapshot
  stockItems?: TallyStockLineSnapshot[];
  openingQty?: number;
  closingQty?: number;
  unit?: string;
  closingRate?: number;
  changedBy?: string; // blank/undefined when Tally Edit Log is off
  editLogTimestamp?: string;
}

export interface TallyFieldDiff {
  field: string;
  fieldKey: string;
  before: string;
  after: string;
  changed: boolean;
}

export interface TallyStockImpactItem {
  itemName: string;
  unit: string;
  qtyBefore: number;
  qtyAfter: number;
  stockChange: number; // positive = stock increased, negative = stock decreased
}

export interface TallyPartyImpact {
  partyName: string;
  outstandingBefore: number;
  outstandingAfter: number;
  difference: number;
}

export interface TallyChangeRecord {
  id: string;
  guid: string;
  timestamp: string; // ISO datetime when change was detected/recorded
  changeType: TallyChangeType;
  voucherType: TallyHistoryRecordType;
  voucherNumber: string;
  voucherDate: string; // YYYY-MM-DD
  partyName: string;
  alterId: number;
  changedBy: string; // '' when Tally Edit Log is off
  amountBefore: number;
  amountAfter: number;
  amountChanged: number; // absolute delta or voucher amount for NEW/DELETE
  shortSummary: string;
  isHighRisk: boolean;
  highRiskReasons: string[];
  tags: TallyChangeTag[];
  diffs: TallyFieldDiff[];
  stockImpact: TallyStockImpactItem[];
  partyImpact: TallyPartyImpact | null;
  oldSnapshot: TallyRecordSnapshot | null;
  newSnapshot: TallyRecordSnapshot | null;
  archived?: boolean;
  source?: 'live' | 'seed';
}

export interface TallyHistoryFilterCriteria {
  fromDate: string; // YYYY-MM-DD (defaults to today)
  toDate: string; // YYYY-MM-DD (defaults to today)
  voucherTypes: TallyHistoryRecordType[]; // empty = all
  changeTypes: TallyChangeType[]; // empty = all
  changedBy: string; // '' = all, '__EDIT_LOG_OFF__' = blank changedBy
  partySearch: string;
  minAmount: string;
  maxAmount: string;
}

export interface TallyHistorySummaryStats {
  newCount: number;
  editedCount: number;
  deletedCount: number;
  totalAmountChanged: number;
  highRiskCount: number;
}

export interface TallyUserChangeReportRow {
  userLabel: string;
  isEditLogOff: boolean;
  newCount: number;
  editedCount: number;
  deletedCount: number;
  totalCount: number;
  highRiskCount: number;
}

export type EmailAlertMode = 'per-change' | 'digest-15m';

export interface TallySmtpConfigPublic {
  host: string;
  port: number;
  username: string;
  hasPassword: boolean;
  senderName: string;
  senderAddress: string;
  tls: boolean;
}

export interface TallySmtpConfigStored extends TallySmtpConfigPublic {
  encryptedPassword?: string;
}

export interface TallyHistorySettings {
  syncIntervalMinutes: number; // 2 to 5 minutes configurable (default 3)
  reconcileIntervalMinutes: number; // default 60 minutes (1 hour)
  highRiskAmountThreshold: number; // default 100000 (1,00,000)
  highRiskOlderThanDays: number; // default 30
  emailEnabled: boolean;
  emailMode: EmailAlertMode; // default 'per-change'
  digestIntervalMinutes: number; // default 15
  recipients: string[];
  erpBaseUrl: string;
  smtp: TallySmtpConfigPublic;
}

export interface TallyHistorySettingsUpdateInput {
  syncIntervalMinutes?: number;
  reconcileIntervalMinutes?: number;
  highRiskAmountThreshold?: number;
  highRiskOlderThanDays?: number;
  emailEnabled?: boolean;
  emailMode?: EmailAlertMode;
  digestIntervalMinutes?: number;
  recipients?: string[];
  erpBaseUrl?: string;
  smtp?: {
    host?: string;
    port?: number;
    username?: string;
    password?: string; // optional; if omitted/empty, preserves existing encrypted password
    clearPassword?: boolean;
    senderName?: string;
    senderAddress?: string;
    tls?: boolean;
  };
}

export interface TallySyncRunLog {
  id: string;
  startedAt: string;
  finishedAt: string;
  runType: 'alter-id-poll' | 'guid-reconcile' | 'archive';
  status: 'success' | 'offline' | 'error';
  lastAlterIdBefore: number;
  lastAlterIdAfter: number;
  changesDetected: number;
  newCount: number;
  editCount: number;
  deleteCount: number;
  message: string;
  error?: string;
}

export interface TallyEmailLog {
  id: string;
  changeIds: string[];
  mode: EmailAlertMode | 'test';
  recipients: string[];
  subject: string;
  status: 'sent' | 'queued' | 'failed';
  attempts: number;
  createdAt: string;
  sentAt?: string;
  lastError?: string;
}

export interface TallyHistoryConnectionStatus {
  online: boolean;
  statusLabel: 'Online' | 'Offline';
  lastSyncAt: string | null;
  lastReconcileAt: string | null;
  lastAlterId: number;
  lastError: string | null;
  consecutiveFailures: number;
  editLogDetected: boolean | null;
}

export interface TallyHistoryStateResponse {
  ok: boolean;
  changes: TallyChangeRecord[];
  archivedCount: number;
  connection: TallyHistoryConnectionStatus;
  settings: TallyHistorySettings;
  syncLogs: TallySyncRunLog[];
  emailLogs: TallyEmailLog[];
  queuedEmailCount: number;
  pendingDigestCount: number;
}
