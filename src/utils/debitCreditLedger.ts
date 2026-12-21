import { PurchaseOrder } from '../types/purchaseOrders';
import { PaymentTransaction } from '../types/payment';
import type { VendorBillRecord } from '../components/PurchaseReceivingView';
import {
  DebitCreditLedgerRow,
  DebitCreditLedgerSummary,
  DebitCreditNoteRecord,
  DebitCreditVoucherType,
} from '../types/debitCredit';

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function norm(s?: string): string {
  return (s || '').trim().toLowerCase();
}

export function normalizeLedgerDate(raw?: string): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const slashMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (slashMatch) {
    return `${slashMatch[3]}-${slashMatch[2]}-${slashMatch[1]}`;
  }
  const d = new Date(trimmed);
  if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

export interface BuildDebitCreditLedgerInput {
  purchaseOrders: PurchaseOrder[];
  vendorBills: VendorBillRecord[];
  paymentTransactions: PaymentTransaction[];
  debitCreditNotes: DebitCreditNoteRecord[];
  vendorName?: string; // optional filter to a single vendor (e.g. inside PO View)
  poNumber?: string; // optional highlight/filter by PO
  openingBalance?: number;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  voucherType?: 'ALL' | DebitCreditVoucherType;
  statusFilter?: string; // 'ALL' or status
}

/**
 * Builds a unified chronological Debit-Credit Accounting Statement combining:
 *  - Purchase Orders / Vendor Bills (Credit to Vendor Liability / Payable)
 *  - Vendor Payments (Debit reducing Payable)
 *  - Debit Notes (Debit reducing Payable / vendor return or claim)
 *  - Credit Notes (Credit increasing Payable / supplementary vendor credit)
 * Running Balance convention: positive = Cr (Green), negative = Dr (Red).
 */
export function buildDebitCreditLedger(
  input: BuildDebitCreditLedgerInput
): DebitCreditLedgerSummary {
  const vendorFilterNorm = norm(input.vendorName);
  const poFilterNorm = norm(input.poNumber);
  const rawEntries: Omit<DebitCreditLedgerRow, 'runningBalance' | 'balanceSide'>[] = [];

  // Map PO numbers covered by vendor bills so we show authoritative bill voucher or PO voucher without double-counting
  const poCoveredByBill = new Set<string>();
  for (const bill of input.vendorBills) {
    for (const poNum of bill.linkedPoNumbers || []) {
      poCoveredByBill.add(norm(poNum));
    }
  }

  // 1. Purchase Orders (include POs not yet superseded by a Vendor Bill, plus Vendor Bills as PO/Bill liability entries)
  for (const po of input.purchaseOrders) {
    if (vendorFilterNorm && norm(po.vendorName) !== vendorFilterNorm) continue;
    if (poFilterNorm && norm(po.poNumber) !== poFilterNorm) continue;
    if (poCoveredByBill.has(norm(po.poNumber))) continue;

    rawEntries.push({
      id: `ledger-po-${po.id}`,
      date: normalizeLedgerDate(po.purchaseDate),
      voucherNo: po.poNumber,
      partyName: po.vendorName,
      particulars: `Purchase Order ${po.poNumber} · ${po.items.length} line item(s)`,
      voucherType: 'PO',
      status: po.status,
      debitAmount: 0,
      creditAmount: round2(po.grandTotal),
      createdBy: po.createdBy,
      createdAt: po.createdAt,
    });
  }

  for (const bill of input.vendorBills) {
    if (vendorFilterNorm && norm(bill.vendorName) !== vendorFilterNorm) continue;
    if (
      poFilterNorm &&
      !(bill.linkedPoNumbers || []).some((p) => norm(p) === poFilterNorm) &&
      norm(bill.billNumber) !== poFilterNorm
    ) {
      continue;
    }

    const poRef =
      bill.linkedPoNumbers && bill.linkedPoNumbers.length > 0
        ? `PO ${bill.linkedPoNumbers.join(', ')} · GRN ${bill.rcvNumber}`
        : `GRN ${bill.rcvNumber}`;

    rawEntries.push({
      id: `ledger-bill-${bill.id}`,
      date: normalizeLedgerDate(bill.billDate),
      voucherNo: bill.billNumber,
      partyName: bill.vendorName,
      particulars: `Vendor Purchase Bill (${poRef})`,
      voucherType: 'PO',
      status: bill.status === 'Sent to Payment' ? 'Completed' : 'Posted',
      debitAmount: 0,
      creditAmount: round2(bill.grandTotal),
      createdBy: bill.createdBy,
      createdAt: bill.createdAt,
    });
  }

  // 2. Vendor Payment Transactions (Debit against vendor payable)
  for (const tx of input.paymentTransactions) {
    if (tx.entryType !== 'Vendor') continue;
    if (vendorFilterNorm && norm(tx.partyName) !== vendorFilterNorm) continue;
    if (
      poFilterNorm &&
      norm(tx.docNumber) !== poFilterNorm &&
      norm(tx.referenceNo) !== poFilterNorm
    ) {
      // Also check if tx belongs to a bill linked to this PO
      const matchedBill = input.vendorBills.find(
        (b) => b.id === tx.docId || norm(b.billNumber) === norm(tx.docNumber)
      );
      const billLinkedToPo = matchedBill?.linkedPoNumbers?.some((p) => norm(p) === poFilterNorm);
      if (!billLinkedToPo) continue;
    }

    rawEntries.push({
      id: `ledger-pay-${tx.id}`,
      date: normalizeLedgerDate(tx.paymentDate),
      voucherNo: tx.referenceNo || tx.docNumber,
      partyName: tx.partyName,
      particulars: `Payment via ${tx.paymentMode} against ${tx.docNumber}${
        tx.remarks ? ` · ${tx.remarks}` : ''
      }`,
      voucherType: 'Payment',
      status: 'Settled',
      debitAmount: round2(tx.amount),
      creditAmount: 0,
      createdBy: tx.createdBy,
      createdAt: tx.createdAt,
    });
  }

  // 3. Debit Notes & Credit Notes
  for (const note of input.debitCreditNotes) {
    if (vendorFilterNorm && norm(note.partyName) !== vendorFilterNorm) continue;
    if (
      poFilterNorm &&
      norm(note.linkedPoNumber) !== poFilterNorm &&
      norm(note.voucherNo) !== poFilterNorm
    ) {
      continue;
    }
    if (note.status === 'Cancelled') continue;

    const isDebit = note.noteType === 'Debit Note';
    rawEntries.push({
      id: `ledger-note-${note.id}`,
      date: normalizeLedgerDate(note.date),
      voucherNo: note.voucherNo,
      partyName: note.partyName,
      particulars: `${note.particulars}${
        note.linkedPoNumber ? ` (Ref: ${note.linkedPoNumber})` : ''
      }`,
      voucherType: note.noteType,
      status: note.status,
      debitAmount: isDebit ? round2(note.amount) : 0,
      creditAmount: !isDebit ? round2(note.amount) : 0,
      createdBy: note.createdBy,
      createdAt: note.createdAt,
      sourceNoteId: note.id,
    });
  }

  // Sort chronologically (oldest first) for accurate running balance calculation
  rawEntries.sort((a, b) => {
    const cmp = a.date.localeCompare(b.date);
    if (cmp !== 0) return cmp;
    return (a.createdAt || a.id).localeCompare(b.createdAt || b.id);
  });

  const baseOpening = round2(input.openingBalance || 0);
  const dateFrom = input.dateFrom ? normalizeLedgerDate(input.dateFrom) : '';
  const dateTo = input.dateTo ? normalizeLedgerDate(input.dateTo) : '';
  const searchNorm = norm(input.search);
  const vchTypeFilter = input.voucherType || 'ALL';
  const statusFilterNorm = norm(input.statusFilter);

  // Compute opening balance carried forward from entries strictly before dateFrom
  let openingBalance = baseOpening;
  const periodEntries: typeof rawEntries = [];

  for (const entry of rawEntries) {
    if (dateFrom && entry.date < dateFrom) {
      openingBalance = round2(openingBalance + entry.creditAmount - entry.debitAmount);
      continue;
    }
    if (dateTo && entry.date > dateTo) continue;
    periodEntries.push(entry);
  }

  let running = openingBalance;
  let totalDebit = 0;
  let totalCredit = 0;
  const rows: DebitCreditLedgerRow[] = [];

  for (const entry of periodEntries) {
    if (vchTypeFilter !== 'ALL' && entry.voucherType !== vchTypeFilter) continue;
    if (statusFilterNorm && statusFilterNorm !== 'all' && norm(entry.status) !== statusFilterNorm) {
      continue;
    }
    if (searchNorm) {
      const hay = `${entry.voucherNo} ${entry.partyName} ${entry.particulars} ${entry.voucherType} ${entry.status}`.toLowerCase();
      if (!hay.includes(searchNorm)) continue;
    }

    totalDebit = round2(totalDebit + entry.debitAmount);
    totalCredit = round2(totalCredit + entry.creditAmount);
    running = round2(running + entry.creditAmount - entry.debitAmount);

    rows.push({
      ...entry,
      runningBalance: running,
      balanceSide: running >= 0 ? 'Cr' : 'Dr',
    });
  }

  return {
    openingBalance,
    totalDebit,
    totalCredit,
    closingBalance: running,
    closingSide: running >= 0 ? 'Cr' : 'Dr',
    rows,
  };
}
