export type PaymentTabMode = 'vendor' | 'sales' | 'debit-notes' | 'both';

export type LedgerEntryType = 'Vendor' | 'Sale Order' | 'Debit Note';

export type PaymentStatus = 'Unpaid' | 'Partial Paid' | 'Paid';

export type PaymentMode = 'UPI' | 'NEFT/RTGS' | 'Bank Transfer' | 'Cash' | 'Cheque';

export type TypeFilterChip = 'All Type' | 'Vendor' | 'Sale Order' | 'Debit Note';

export type StatusFilterChip = 'All' | 'Unpaid' | 'Partial Paid' | 'Paid';

export interface PaymentReferenceTag {
  label: 'PO' | 'GRN' | 'SO' | 'INV' | 'DN' | 'BILL';
  value: string;
}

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
  createdBy?: string;
  createdByRole?: string;
  createdAt: string;
}

export interface PaymentLedgerDocument {
  id: string;
  docNumber: string;
  subLabel: 'Vendor Purchase Bill' | 'Sale Order Invoice' | 'Debit Note Adjustment';
  entryType: LedgerEntryType;
  date: string; // YYYY-MM-DD
  partyName: string;
  sourceRef: string;
  referenceTags?: PaymentReferenceTag[];
  subtotal: number;
  gstPercent: number;
  gstAmount: number;
  totalAmount: number;
  createdBy?: string;
  createdAt?: string;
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
  debitNotes: {
    totalDocs: number;
    pendingCount: number;
    settledCount: number;
    totalAmount: number;
    totalSettled: number;
    balanceDue: number;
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
