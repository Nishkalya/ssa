export type DebitCreditVoucherType = 'PO' | 'Payment' | 'Debit Note' | 'Credit Note';

export type DebitCreditNoteStatus = 'Posted' | 'Pending' | 'Settled' | 'Cancelled';

export interface DebitCreditNoteRecord {
  id: string;
  voucherNo: string;
  noteType: 'Debit Note' | 'Credit Note';
  date: string; // YYYY-MM-DD
  partyId?: string;
  partyName: string;
  linkedPoNumber?: string;
  linkedBillNumber?: string;
  particulars: string;
  amount: number;
  status: DebitCreditNoteStatus;
  remarks?: string;
  createdBy: string;
  createdByRole: string;
  createdAt: string;
}

export interface DebitCreditLedgerRow {
  id: string;
  date: string; // YYYY-MM-DD
  voucherNo: string;
  partyName: string;
  particulars: string;
  voucherType: DebitCreditVoucherType;
  status: string;
  debitAmount: number;
  creditAmount: number;
  runningBalance: number; // positive = Credit (Green), negative = Debit (Red)
  balanceSide: 'Cr' | 'Dr';
  createdBy?: string;
  createdAt?: string;
  sourceNoteId?: string;
}

export interface DebitCreditLedgerSummary {
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  closingBalance: number; // openingBalance + totalCredit - totalDebit
  closingSide: 'Cr' | 'Dr';
  rows: DebitCreditLedgerRow[];
}
