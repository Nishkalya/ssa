import { PaymentReferenceTag, PaymentTransaction } from './payment';

export type TallyVoucherCategory = 'Purchase Bill' | 'Sales Invoice' | 'Debit Note';

export type TallySyncStatus = 'Pending' | 'Verified' | 'Punched to Tally' | 'Mismatch';

export type CloudMatchState =
  | 'Matched'
  | 'Mismatch'
  | 'Missing in Cloud'
  | 'Not Connected';

export type CloudSyncRoutingMode = 'server-proxy' | 'direct-browser';

export type CloudSyncSourceMode = 'tally-xml-9000' | 'cloud-json-api';

export type SyncDiagnosticCode =
  | 'OK'
  | 'MIXED_CONTENT'
  | 'CORS_OR_NETWORK'
  | 'TIMEOUT'
  | 'FIREWALL_OR_REFUSED'
  | 'DNS_ERROR'
  | 'HTML_PORTAL_RESPONSE'
  | 'INVALID_XML'
  | 'INVALID_JSON'
  | 'HTTP_ERROR'
  | 'UNREACHABLE_TALLY_SERVER'
  | 'HOST_NOT_ALLOWED'
  | 'PROXY_UNAVAILABLE'
  | 'TALLY_TIMEOUT'
  | 'TALLY_CONN_REFUSED'
  | 'TALLY_UNREACHABLE'
  | 'TALLY_EMPTY_RESPONSE'
  | 'TALLY_HTTP_ERROR'
  | 'TALLY_MODAL_BLOCKED'
  | 'TALLY_COMPANY_NOT_LOADED';

export interface CloudErpConnectionConfig {
  connected: boolean;
  providerName: string;
  endpointUrl: string;
  tallyCompanyName: string;
  tallyEndpointUrl?: string;
  serverName?: string;
  serverIp?: string;
  odbcPort?: number;
  gatewayAddress?: string;
  dataPath?: string;
  routingMode?: CloudSyncRoutingMode;
  syncSource?: CloudSyncSourceMode;
  lastSyncedAt?: string;
  lastError?: string | null;
  lastDiagnosticCode?: SyncDiagnosticCode | null;
}

export interface TallyConnectionDiagnostic {
  ok: boolean;
  code: SyncDiagnosticCode;
  via: CloudSyncRoutingMode;
  targetUrl: string;
  httpStatus?: number;
  contentType?: string;
  summary: string;
  actionHint: string;
  voucherCount?: number;
  elapsedMs?: number;
  listenerAlive?: boolean;
  loadedCompanies?: string[];
  activeCompanyMatched?: boolean;
  transport?: 'cloudflare-sockets' | 'fetch';
}

export interface CloudErpVoucherRecord {
  id: string;
  voucherNo: string;
  category: TallyVoucherCategory;
  date: string; // YYYY-MM-DD
  partyName: string;
  partyGstin?: string;
  sourceRef: string;
  subtotal: number;
  gstAmount: number;
  totalAmount: number;
  syncedAt: string;
  lineItems?: BillingVoucherLineItem[];
}

export interface TallyPunchRecord {
  id: string; // same as voucherId
  voucherId: string;
  voucherNo: string;
  category: TallyVoucherCategory;
  status: 'Verified' | 'Punched to Tally';
  verifiedBy?: string;
  verifiedByRole?: string;
  verifiedAt?: string;
  punchedBy?: string;
  punchedByRole?: string;
  punchedAt?: string;
  tallyRef?: string;
  resolvedMismatch?: boolean;
  resolvedReason?: string;
}

export interface BillingVoucherLineItem {
  id: string;
  itemCode?: string;
  itemName: string;
  itemSize?: string;
  uom: string;
  quantity: number;
  rate: number;
  taxableAmount: number;
  gstPercent: number;
  gstAmount: number;
  lineTotal: number;
  referenceNo?: string;
}

export interface LocalBillingVoucher {
  id: string;
  voucherNo: string;
  category: TallyVoucherCategory;
  tallyVoucherType: 'Purchase' | 'Sales' | 'Debit Note';
  date: string; // YYYY-MM-DD
  partyName: string;
  partyGstin?: string;
  deliveryAddress?: string;
  sourceRef: string;
  referenceTags: PaymentReferenceTag[];
  lineItems?: BillingVoucherLineItem[];
  subtotal: number;
  cgstAmount: number;
  sgstAmount: number;
  gstAmount: number;
  gstPercent: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: 'Unpaid' | 'Partial Paid' | 'Paid';
  linkedPayments: PaymentTransaction[];
  createdBy?: string;
  createdAt?: string;
  remarks?: string;
  narration: string;
}

export interface ReconciliationDiff {
  field:
    | 'Invoice Number'
    | 'Amount'
    | 'GST'
    | 'Party'
    | 'Date'
    | 'Item / Qty / Rate'
    | 'Tally Connection'
    | 'Missing in Cloud';
  localValue: string;
  cloudValue: string;
  delta?: number;
}

export interface ReconciliationReason {
  id: string;
  category:
    | 'connection'
    | 'duplicate'
    | 'number'
    | 'party'
    | 'date'
    | 'amount'
    | 'gst'
    | 'item';
  field: string;
  message: string;
  erpValue?: string;
  tallyValue?: string;
}

export interface BillingReconciliationRow {
  id: string;
  local: LocalBillingVoucher;
  cloud: CloudErpVoucherRecord | null;
  matchState: CloudMatchState;
  diffs: ReconciliationDiff[];
  syncStatus: TallySyncStatus;
  punchRecord?: TallyPunchRecord;
  duplicateInTally?: boolean;
}

export interface BillingTallyMetrics {
  totalBills: number;
  purchaseCount: number;
  salesCount: number;
  debitNoteCount: number;
  pendingCount: number;
  verifiedCount: number;
  mismatchCount: number;
  punchedCount: number;
  totalLocalValue: number;
  totalCloudValue: number;
}
