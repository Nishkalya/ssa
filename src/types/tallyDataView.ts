import { TallyConnectionDiagnostic } from './billingTally';

export type TallyDataTab =
  | 'ledgers'
  | 'outstanding-bills'
  | 'stock-summary'
  | 'cost-centers'
  | 'day-book'
  | 'trial-balance'
  | 'godown-stock'
  | 'gst-reports'
  | 'history-changes'
  | 'dashboard';

export interface TallyDataModuleDefinition {
  id: TallyDataTab;
  label: string;
  shortLabel: string;
  description: string;
  shortcutKey: string;
  group: 'core' | 'reports';
}

export type TallyVoucherTypeFilter =
  | 'ALL'
  | 'Purchase'
  | 'Sales'
  | 'Payment'
  | 'Receipt'
  | 'Debit Note'
  | 'Credit Note'
  | 'Journal';

export type TallySyncFrequency = 'manual' | '30s' | '60s' | '300s';

export type TallyConnectivityState = 'online' | 'degraded' | 'offline';

export interface TallyLedgerItem {
  id: string;
  tallyGuid?: string;
  name: string;
  parentGroup: string;
  gstin?: string;
  phone?: string;
  email?: string;
  address?: string;
  openingBalance: number;
  debitTotal: number;
  creditTotal: number;
  closingBalance: number;
  balanceType: 'Dr' | 'Cr';
  lastActivityDate?: string; // YYYY-MM-DD
  voucherType?: string;
}

export interface TallyOutstandingBillItem {
  id: string;
  billRef: string;
  partyName: string;
  billType: 'Receivable' | 'Payable';
  voucherType: string;
  billDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  overdueDays: number;
  openingAmount: number;
  pendingAmount: number;
  status: 'Current' | 'Overdue';
}

export interface TallyStockSummaryItem {
  id: string;
  tallyGuid?: string;
  itemName: string;
  itemGroup: string;
  godown?: string;
  unit: string;
  openingQty: number;
  inwardQty: number;
  outwardQty: number;
  closingQty: number;
  closingRate: number;
  closingValue: number;
  lastUpdatedDate?: string; // YYYY-MM-DD
  voucherType?: string;
}

export interface TallyCostCenterItem {
  id: string;
  name: string;
  category: string;
  parentCenter: string;
  allocatedRevenue: number;
  allocatedExpense: number;
  netMargin: number;
  voucherCount: number;
  lastVoucherDate?: string; // YYYY-MM-DD
  voucherType?: string;
}

export interface TallyVoucherInventoryEntry {
  itemName: string;
  quantity: number;
  unit?: string;
  rate?: number;
  amount?: number;
}

export interface TallyDayBookVoucherItem {
  id: string;
  date: string; // YYYY-MM-DD
  voucherNumber: string;
  voucherType: string;
  partyName: string;
  reference?: string;
  narration?: string;
  amount: number;
  isCancelled?: boolean;
  enteredBy?: string;
  voucherTime?: string;
  inventoryEntries?: TallyVoucherInventoryEntry[];
}

export interface TallyTrialBalanceRow {
  id: string;
  groupName: string;
  ledgerCount: number;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export interface TallyGodownStockRow {
  id: string;
  godownName: string;
  itemName: string;
  itemGroup: string;
  unit: string;
  closingQty: number;
  closingRate: number;
  closingValue: number;
  lastUpdatedDate?: string;
}

export interface TallyGstReportRow {
  id: string;
  name: string;
  category: 'Tax Ledger' | 'GSTIN Party';
  taxHead: string;
  gstin?: string;
  parentGroup: string;
  debitTotal: number;
  creditTotal: number;
  netBalance: number;
  balanceType: 'Dr' | 'Cr';
  lastActivityDate?: string;
}

export interface TallyVoucherBreakdown {
  totalVouchers: number;
  purchase: number;
  sales: number;
  payment: number;
  receipt: number;
  debitNote: number;
  creditNote: number;
  journal: number;
  other: number;
}

export interface TallyDataSnapshot {
  companyName: string;
  serverName: string;
  serverUrl: string;
  fetchedAt: string;
  latencyMs: number;
  connectivity: TallyConnectivityState;
  voucherStats: TallyVoucherBreakdown;
  ledgers: TallyLedgerItem[];
  outstandingBills: TallyOutstandingBillItem[];
  stockSummary: TallyStockSummaryItem[];
  costCenters: TallyCostCenterItem[];
  vouchers?: TallyDayBookVoucherItem[];
  partialWarnings?: string[];
}

export interface TallyDataFilterCriteria {
  searchQuery: string;
  fromDate: string;
  toDate: string;
  voucherType: TallyVoucherTypeFilter;
}

export interface TallyDataFetchResponse {
  diagnostic: TallyConnectionDiagnostic & { latencyMs?: number };
  snapshot?: TallyDataSnapshot;
}
