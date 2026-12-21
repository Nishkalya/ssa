import { PaymentReferenceTag, PaymentTransaction } from './payment';

export type TallyVoucherCategory = 'Purchase Bill' | 'Sales Invoice' | 'Debit Note';

export type TallySyncStatus = 'Pending' | 'Verified' | 'Punched to Tally' | 'Mismatch';

export type CloudMatchState =
  | 'Matched'
  | 'Mismatch'
  | 'Missing in Cloud'
  | 'Not Connected';

export interface CloudErpConnectionConfig {
  connected: boolean;
  providerName: string;
  endpointUrl: string;
  tallyCompanyName: string;
  tallyEndpointUrl?: string;
  lastSyncedAt?: string;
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
}

export interface LocalBillingVoucher {
  id: string;
  voucherNo: string;
  category: TallyVoucherCategory;
  tallyVoucherType: 'Purchase' | 'Sales' | 'Debit Note';
  date: string; // YYYY-MM-DD
  partyName: string;
  partyGstin?: string;
  sourceRef: string;
  referenceTags: PaymentReferenceTag[];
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
  narration: string;
}

export interface ReconciliationDiff {
  field: 'Amount' | 'GST' | 'Party' | 'Date' | 'Missing in Cloud';
  localValue: string;
  cloudValue: string;
  delta?: number;
}

export interface BillingReconciliationRow {
  id: string;
  local: LocalBillingVoucher;
  cloud: CloudErpVoucherRecord | null;
  matchState: CloudMatchState;
  diffs: ReconciliationDiff[];
  syncStatus: TallySyncStatus;
  punchRecord?: TallyPunchRecord;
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
