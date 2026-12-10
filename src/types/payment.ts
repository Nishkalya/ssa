export type PaymentTabMode = 'vendor' | 'sales' | 'both';

export type LedgerEntryType = 'Vendor' | 'Sale Order';

export type PaymentStatus = 'Unpaid' | 'Partial Paid' | 'Paid';

export type PaymentMode = 'UPI' | 'NEFT/RTGS' | 'Bank Transfer' | 'Cash' | 'Cheque';

export type TypeFilterChip = 'All Type' | 'Vendor' | 'Sale Order';

export type StatusFilterChip = 'All' | 'Unpaid' | 'Partial Paid' | 'Paid';

export interface PaymentTransaction {
  id: string;
  docId: string;
  docNumber: string;
  entryType: LedgerEntryType;
  partyName: string;
  paymentDate: string; // YYYY-MM-DD
  amount: number;
  isAdvance: boolean;
  paymentMode: PaymentMode;
  referenceNo: string;
  remarks: string;
  createdAt: string;
}

export interface PaymentLedgerDocument {
  id: string;
  docNumber: string;
  subLabel: 'Vendor Purchase Bill' | 'Sale Order Invoice';
  entryType: LedgerEntryType;
  date: string; // YYYY-MM-DD
  partyName: string;
  sourceRef: string;
  subtotal: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
}

export interface PaymentLedgerRow extends PaymentLedgerDocument {
  paidAmount: number;
  balanceDue: number;
  advanceAmount: number;
  status: PaymentStatus;
  transactions: PaymentTransaction[];
}

export interface PaymentTabSummaries {
  vendor: {
    totalDocs: number;
    pendingCount: number;
    paidCount: number;
    totalBilled: number;
    totalPaid: number;
    balanceDue: number;
  };
  sales: {
    totalDocs: number;
    pendingCount: number;
    collectedCount: number;
    totalInvoiced: number;
    totalReceived: number;
    balanceReceivable: number;
  };
  both: {
    totalEntries: number;
    totalReceivableInvoiced: number;
    totalReceived: number;
    totalPayableBilled: number;
    totalPaid: number;
    netCashflow: number;
  };
}

export interface RecordPaymentFormInput {
  entryType: LedgerEntryType;
  partyName: string;
  docId: string;
  paymentDate: string;
  amount: number;
  isAdvance: boolean;
  paymentMode: PaymentMode;
  referenceNo: string;
  remarks: string;
}
