import { TallyConnectionDiagnostic } from './billingTally';

export type TallyDataTab =
  | 'ledgers'
  | 'outstanding-bills'
  | 'stock-summary'
  | 'cost-centers';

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
  name: string;
  parentGroup: string;
  gstin?: string;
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
  itemName: string;
  itemGroup: string;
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
