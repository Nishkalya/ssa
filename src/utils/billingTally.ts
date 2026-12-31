import {
  BillingReconciliationRow,
  BillingTallyMetrics,
  BillingVoucherLineItem,
  CloudErpConnectionConfig,
  CloudErpVoucherRecord,
  CloudMatchState,
  LocalBillingVoucher,
  ReconciliationDiff,
  ReconciliationReason,
  TallyConnectionDiagnostic,
  TallyPunchRecord,
  TallySyncStatus,
  TallyVoucherCategory,
} from '../types/billingTally';
import { PaymentReferenceTag, PaymentTransaction } from '../types/payment';
import { SaleOrder } from '../types/saleOrders';
import { PartyRecord } from '../types/partyManagement';
import { DebitCreditNoteRecord } from '../types/debitCredit';
import type { VendorBillRecord } from '../components/PurchaseReceivingView';
import { normalizeIsoDate } from './paymentLedger';
import { normalizeTallyDateToIso } from './tallyDataView';
import { SHOBHIT_ENTERPRISES_TALLY_PROFILE } from './tallyConnector';
import {
  DUPLICATE_TALLY_VOUCHER_MESSAGE,
  findExistingTallyVoucher,
  findMatchedTallyVoucher,
  findVouchersByNormalizedNo,
  formatDisplayDateDMY,
  formatDuplicateTallyMessage,
  normalizePartyName,
  normalizeVoucherNo,
  parseTallyPositiveNumber,
  voucherNumbersMatch,
} from './voucherMatching';

export {
  DUPLICATE_TALLY_VOUCHER_MESSAGE,
  findExistingTallyVoucher,
  findVouchersByNormalizedNo,
  formatDisplayDateDMY,
  formatDuplicateTallyMessage,
  normalizeVoucherNo,
  parseTallyPositiveNumber,
  voucherNumbersMatch,
};

export const CLOUD_ERP_CONFIG_STORAGE_KEY = 'ssa_cloud_erp_config';
export const CLOUD_ERP_RECORDS_STORAGE_KEY = 'ssa_cloud_erp_records';
export const TALLY_PUNCH_STORAGE_KEY = 'ssa_tally_punch_records';

export const DEFAULT_CLOUD_ERP_CONFIG: CloudErpConnectionConfig = {
  ...SHOBHIT_ENTERPRISES_TALLY_PROFILE,
};

function round2(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function norm(s?: string | null): string {
  return (s || '').trim().toLowerCase();
}

function deriveGstPercent(subtotal: number, gstAmount: number): number {
  if (subtotal <= 0 || gstAmount <= 0) return 0;
  return Number(((gstAmount / subtotal) * 100).toFixed(1));
}

function findPartyGstin(partyName: string, partyList: PartyRecord[]): string | undefined {
  const target = norm(partyName);
  const found = partyList.find((p) => norm(p.name) === target);
  return found?.gstNumber?.trim() || undefined;
}

function computePaymentMetrics(
  docId: string,
  totalAmount: number,
  paymentTransactions: PaymentTransaction[]
): {
  linkedPayments: PaymentTransaction[];
  paidAmount: number;
  balanceDue: number;
  paymentStatus: 'Unpaid' | 'Partial Paid' | 'Paid';
} {
  const linkedPayments = paymentTransactions
    .filter((tx) => tx.docId === docId)
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  const paidAmount = round2(linkedPayments.reduce((s, t) => s + (Number(t.amount) || 0), 0));
  const rawDiff = round2(totalAmount - paidAmount);
  const balanceDue = rawDiff > 0 ? rawDiff : 0;
  let paymentStatus: 'Unpaid' | 'Partial Paid' | 'Paid' = 'Unpaid';
  if (paidAmount > 0 && balanceDue <= 0.01) {
    paymentStatus = 'Paid';
  } else if (paidAmount > 0) {
    paymentStatus = 'Partial Paid';
  }
  return { linkedPayments, paidAmount, balanceDue, paymentStatus };
}

export interface BuildLocalBillingInput {
  vendorBills: VendorBillRecord[];
  saleOrders: SaleOrder[];
  debitCreditNotes: DebitCreditNoteRecord[];
  partyList: PartyRecord[];
  paymentTransactions: PaymentTransaction[];
}

/**
 * Automatically collects all finalized bills across the ERP:
 *  a) Purchase Bills generated from fully received Purchase Orders (vendorBills)
 *  b) Sales Invoices from fulfilled Sale Orders (status === 'Completed')
 *  c) Finalized Debit Notes (status === 'Posted' | 'Settled')
 */
export function buildLocalBillingVouchers(
  input: BuildLocalBillingInput
): LocalBillingVoucher[] {
  const vouchers: LocalBillingVoucher[] = [];

  // a) Vendor Purchase Bills (from finalized PO receiving / GRN)
  for (const bill of input.vendorBills) {
    const subtotal = round2(bill.subtotal);
    const gstAmount = round2(bill.totalGst);
    const totalAmount = round2(bill.grandTotal || subtotal + gstAmount);
    const cgstAmount = round2(gstAmount / 2);
    const sgstAmount = round2(gstAmount - cgstAmount);
    const poList = (bill.linkedPoNumbers || []).filter((p) => Boolean(p && p.trim()));
    const referenceTags: PaymentReferenceTag[] = poList.map((po) => ({
      label: 'PO',
      value: po,
    }));
    if (bill.rcvNumber) {
      referenceTags.push({ label: 'GRN', value: bill.rcvNumber });
    }
    const sourceRef = [...poList, bill.rcvNumber].filter(Boolean).join(' · ') || 'Direct GRN';
    const pay = computePaymentMetrics(bill.id, totalAmount, input.paymentTransactions);

    const billLineItems: BillingVoucherLineItem[] = (bill.items || []).map((item, idx) => {
      const qty = Number(item.receivedQuantity ?? item.orderedQuantity ?? 0) || 0;
      const rate = Number(item.receivedRate ?? item.orderedRate ?? 0) || 0;
      const taxableAmount = round2(qty * rate);
      const gstPct = Number(item.gstPercent) || 0;
      const lineGst = round2((taxableAmount * gstPct) / 100);
      const lineTotal = round2(Number(item.amount) || taxableAmount + lineGst);
      return {
        id: item.id || `${bill.id}-line-${idx + 1}`,
        itemCode: item.itemCode || undefined,
        itemName: item.itemName,
        itemSize: item.itemSize || undefined,
        uom: item.uom || 'PCS',
        quantity: qty,
        rate,
        taxableAmount,
        gstPercent: gstPct,
        gstAmount: lineGst,
        lineTotal,
        referenceNo: item.poNumber || undefined,
      };
    });

    vouchers.push({
      id: bill.id,
      voucherNo: bill.billNumber,
      category: 'Purchase Bill',
      tallyVoucherType: 'Purchase',
      date: normalizeIsoDate(bill.billDate),
      partyName: bill.vendorName,
      partyGstin: findPartyGstin(bill.vendorName, input.partyList),
      sourceRef,
      referenceTags,
      lineItems: billLineItems,
      subtotal,
      cgstAmount,
      sgstAmount,
      gstAmount,
      gstPercent: deriveGstPercent(subtotal, gstAmount),
      totalAmount,
      ...pay,
      createdBy: bill.createdBy,
      createdAt: bill.createdAt,
      narration: `Vendor Bill ${bill.billNumber} against ${sourceRef}`,
    });
  }

  // b) Fulfilled Sale Order Invoices
  for (const so of input.saleOrders) {
    // Route fulfilled/completed SOs (and invoices that already have receipts)
    const hasPayments = input.paymentTransactions.some((t) => t.docId === so.id);
    if (so.status !== 'Completed' && !hasPayments) continue;

    const subtotal = round2(so.subtotal);
    const gstAmount = round2(so.totalGst);
    const totalAmount = round2(so.grandTotal || subtotal + gstAmount);
    const cgstAmount = round2(gstAmount / 2);
    const sgstAmount = round2(gstAmount - cgstAmount);
    const invoiceNo = `INV-${so.soNumber}`;
    const referenceTags: PaymentReferenceTag[] = [{ label: 'SO', value: so.soNumber }];
    if (so.linkedGrnNumber) {
      referenceTags.push({ label: 'GRN', value: so.linkedGrnNumber });
    }
    const sourceRef = [so.soNumber, so.linkedGrnNumber || so.orderType]
      .filter(Boolean)
      .join(' · ');
    const pay = computePaymentMetrics(so.id, totalAmount, input.paymentTransactions);

    const saleLineItems: BillingVoucherLineItem[] = (so.items || []).map((item, idx) => {
      const qty = Number(item.qty) || 0;
      const rate = Number(item.rate) || 0;
      const taxableAmount = round2(qty * rate);
      const gstPct = Number(item.gstPercent) || 0;
      const lineGst = round2((taxableAmount * gstPct) / 100);
      const lineTotal = round2(Number(item.amount) || taxableAmount + lineGst);
      return {
        id: item.id || `${so.id}-line-${idx + 1}`,
        itemCode: item.itemCode || undefined,
        itemName: item.itemName,
        itemSize: item.itemSize || undefined,
        uom: item.uom || 'PCS',
        quantity: qty,
        rate,
        taxableAmount,
        gstPercent: gstPct,
        gstAmount: lineGst,
        lineTotal,
        referenceNo: so.soNumber,
      };
    });

    vouchers.push({
      id: so.id,
      voucherNo: invoiceNo,
      category: 'Sales Invoice',
      tallyVoucherType: 'Sales',
      date: normalizeIsoDate(so.orderDate),
      partyName: so.customerName,
      partyGstin: findPartyGstin(so.customerName, input.partyList),
      deliveryAddress: so.deliveryAddress || undefined,
      sourceRef,
      referenceTags,
      lineItems: saleLineItems,
      subtotal,
      cgstAmount,
      sgstAmount,
      gstAmount,
      gstPercent: deriveGstPercent(subtotal, gstAmount),
      totalAmount,
      ...pay,
      createdBy: so.createdBy,
      createdAt: so.createdAt,
      remarks: so.remarks || undefined,
      narration: `Sales Invoice ${invoiceNo} for ${so.customerName} (${sourceRef})`,
    });
  }

  // c) Finalized Debit Notes
  for (const note of input.debitCreditNotes) {
    if (note.noteType !== 'Debit Note') continue;
    if (note.status === 'Cancelled' || note.status === 'Pending') continue;

    const totalAmount = round2(note.amount);
    const referenceTags: PaymentReferenceTag[] = [{ label: 'DN', value: note.voucherNo }];
    if (note.linkedPoNumber) {
      referenceTags.push({ label: 'PO', value: note.linkedPoNumber });
    }
    if (note.linkedBillNumber) {
      referenceTags.push({ label: 'BILL', value: note.linkedBillNumber });
    }
    const sourceRef = [note.voucherNo, note.linkedPoNumber, note.linkedBillNumber]
      .filter(Boolean)
      .join(' · ');
    const ledgerDocId = `dn-ledger-${note.id}`;
    const pay = computePaymentMetrics(ledgerDocId, totalAmount, input.paymentTransactions);

    const noteLineItems: BillingVoucherLineItem[] = [
      {
        id: `${ledgerDocId}-line-1`,
        itemName: note.particulars || `Debit Note Adjustment (${note.voucherNo})`,
        uom: 'NOS',
        quantity: 1,
        rate: totalAmount,
        taxableAmount: totalAmount,
        gstPercent: 0,
        gstAmount: 0,
        lineTotal: totalAmount,
        referenceNo: note.linkedBillNumber || note.linkedPoNumber || note.voucherNo,
      },
    ];

    vouchers.push({
      id: ledgerDocId,
      voucherNo: note.voucherNo,
      category: 'Debit Note',
      tallyVoucherType: 'Debit Note',
      date: normalizeIsoDate(note.date),
      partyName: note.partyName,
      partyGstin: findPartyGstin(note.partyName, input.partyList),
      sourceRef,
      referenceTags,
      lineItems: noteLineItems,
      subtotal: totalAmount,
      cgstAmount: 0,
      sgstAmount: 0,
      gstAmount: 0,
      gstPercent: 0,
      totalAmount,
      ...pay,
      createdBy: note.createdBy,
      createdAt: note.createdAt,
      remarks: note.remarks || undefined,
      narration: `Debit Note ${note.voucherNo} · ${note.particulars}`,
    });
  }

  return vouchers.sort(
    (a, b) => b.date.localeCompare(a.date) || a.voucherNo.localeCompare(b.voucherNo)
  );
}

/**
 * Determines whether a billing reconciliation row has cleared verification/mismatch
 * checks and is eligible to be punched to Tally from inside the invoice inspection modal.
 * Blocks duplicate punches when a Tally voucher with the same normalized number and date exists.
 */
export function canPunchBillingRow(
  row: BillingReconciliationRow,
  cloudRecords?: readonly CloudErpVoucherRecord[]
): boolean {
  if (row.duplicateInTally) {
    return false;
  }
  if (cloudRecords && cloudRecords.length > 0 && findExistingTallyVoucher(row.local, cloudRecords)) {
    return false;
  }
  return row.syncStatus === 'Verified' || row.syncStatus === 'Punched to Tally';
}

function normalizeLineItemKey(item: Pick<BillingVoucherLineItem, 'itemCode' | 'itemName'>): string {
  const code = (item.itemCode || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const name = (item.itemName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return name || code;
}

function compareVoucherLineItems(
  localItems: BillingVoucherLineItem[] | undefined,
  cloudItems: BillingVoucherLineItem[] | undefined
): ReconciliationDiff[] {
  if (!localItems?.length || !cloudItems?.length) return [];

  const diffs: ReconciliationDiff[] = [];
  const cloudRemaining = [...cloudItems];

  const findCloudMatchIndex = (localItem: BillingVoucherLineItem): number => {
    const localName = (localItem.itemName || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const localCode = (localItem.itemCode || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return cloudRemaining.findIndex((c) => {
      const cName = (c.itemName || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const cCode = (c.itemCode || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (localCode && cCode && localCode === cCode) return true;
      return Boolean(localName && cName && localName === cName);
    });
  };

  for (const li of localItems) {
    const idx = findCloudMatchIndex(li);
    if (idx < 0) {
      diffs.push({
        field: 'Item / Qty / Rate',
        localValue: `${li.itemName}: ${li.quantity} ${li.uom} @ ₹${li.rate.toFixed(2)}`,
        cloudValue: 'Missing in Tally voucher',
      });
      continue;
    }
    const ci = cloudRemaining.splice(idx, 1)[0];
    const localQty = parseTallyPositiveNumber(li.quantity);
    const cloudQty = parseTallyPositiveNumber(ci.quantity);
    const localRate = parseTallyPositiveNumber(li.rate);
    const cloudRate = parseTallyPositiveNumber(ci.rate);
    const qtyDiffers = Math.abs(localQty - cloudQty) > 0.001;
    const rateDiffers = Math.abs(localRate - cloudRate) > 0.5;
    if (qtyDiffers || rateDiffers) {
      const parts: string[] = [];
      if (qtyDiffers) parts.push(`Qty ${localQty} vs ${cloudQty}`);
      if (rateDiffers) parts.push(`Rate ₹${localRate.toFixed(2)} vs ₹${cloudRate.toFixed(2)}`);
      diffs.push({
        field: 'Item / Qty / Rate',
        localValue: `${li.itemName}: ${localQty} ${li.uom} @ ₹${localRate.toFixed(2)}`,
        cloudValue: `${ci.itemName}: ${cloudQty} ${ci.uom} @ ₹${cloudRate.toFixed(2)} (${parts.join(', ')})`,
        delta: rateDiffers ? round2(localQty * localRate - cloudQty * cloudRate) : undefined,
      });
    }
  }

  for (const extra of cloudRemaining) {
    const key = normalizeLineItemKey(extra);
    if (!key) continue;
    diffs.push({
      field: 'Item / Qty / Rate',
      localValue: 'Not in ERP invoice',
      cloudValue: `${extra.itemName}: ${parseTallyPositiveNumber(extra.quantity)} ${extra.uom} @ ₹${parseTallyPositiveNumber(extra.rate).toFixed(2)}`,
    });
  }

  return diffs;
}

function appendAmountGstPartyDateDiffs(
  local: LocalBillingVoucher,
  candidate: CloudErpVoucherRecord,
  diffs: ReconciliationDiff[]
) {
  if (normalizePartyName(local.partyName) !== normalizePartyName(candidate.partyName)) {
    diffs.push({
      field: 'Party',
      localValue: local.partyName,
      cloudValue: candidate.partyName,
    });
  }
  const localNormDate = normalizeTallyDateToIso(local.date) || normalizeIsoDate(local.date);
  const cloudNormDate = normalizeTallyDateToIso(candidate.date) || normalizeIsoDate(candidate.date);
  if (localNormDate !== cloudNormDate) {
    diffs.push({
      field: 'Date',
      localValue: formatDisplayDateDMY(localNormDate),
      cloudValue: formatDisplayDateDMY(cloudNormDate),
    });
  }
  const localTotal = parseTallyPositiveNumber(local.totalAmount);
  const cloudTotal = parseTallyPositiveNumber(candidate.totalAmount);
  const amountDelta = round2(localTotal - cloudTotal);
  if (Math.abs(amountDelta) > 0.5) {
    diffs.push({
      field: 'Amount',
      localValue: `₹${localTotal.toFixed(2)}`,
      cloudValue: `₹${cloudTotal.toFixed(2)}`,
      delta: amountDelta,
    });
  }
  const localGst = parseTallyPositiveNumber(local.gstAmount);
  const cloudGst = parseTallyPositiveNumber(candidate.gstAmount);
  const gstDelta = round2(localGst - cloudGst);
  if (Math.abs(gstDelta) > 0.5) {
    diffs.push({
      field: 'GST',
      localValue: `₹${localGst.toFixed(2)}`,
      cloudValue: `₹${cloudGst.toFixed(2)}`,
      delta: gstDelta,
    });
  }
  const itemDiffs = compareVoucherLineItems(local.lineItems, candidate.lineItems);
  for (const itemDiff of itemDiffs) {
    diffs.push(itemDiff);
  }
}

function pickClosestPartialCandidate(
  local: LocalBillingVoucher,
  candidates: CloudErpVoucherRecord[]
): CloudErpVoucherRecord | null {
  if (candidates.length === 0) return null;
  const localDate = normalizeTallyDateToIso(local.date) || normalizeIsoDate(local.date);
  const localParty = normalizePartyName(local.partyName);
  const sameDate = candidates.find(
    (c) => (normalizeTallyDateToIso(c.date) || normalizeIsoDate(c.date)) === localDate
  );
  if (sameDate) return sameDate;
  const sameParty = candidates.find((c) => normalizePartyName(c.partyName) === localParty);
  if (sameParty) return sameParty;
  return candidates[0];
}

/**
 * Side-by-side dual-column reconciliation engine comparing Local ERP Data
 * against Cloud-Connected ERP / Tally Data.
 * Matches strictly by normalized voucher number, party name (ignoring case & extra spaces), and date.
 */
export function reconcileLocalWithCloudErp(
  localVouchers: LocalBillingVoucher[],
  cloudRecords: CloudErpVoucherRecord[],
  cloudConnected: boolean,
  punchRecords: TallyPunchRecord[]
): BillingReconciliationRow[] {
  const punchByVoucherId = new Map<string, TallyPunchRecord>();
  for (const pr of punchRecords) {
    punchByVoucherId.set(pr.voucherId, pr);
  }

  return localVouchers.map((local) => {
    const punchRecord = punchByVoucherId.get(local.id);
    const existingDuplicate =
      cloudConnected && cloudRecords.length > 0
        ? findExistingTallyVoucher(local, cloudRecords)
        : null;
    const cloud =
      cloudConnected && cloudRecords.length > 0
        ? findMatchedTallyVoucher(local, cloudRecords)
        : null;
    const duplicateInTally = Boolean(existingDuplicate);
    const normLocalNo = normalizeVoucherNo(local.voucherNo) || local.voucherNo;
    const localDisplayDate = formatDisplayDateDMY(local.date);

    const diffs: ReconciliationDiff[] = [];
    let matchState: CloudMatchState = 'Not Connected';

    if (cloudConnected) {
      if (!cloud) {
        matchState = 'Missing in Cloud';
        const partialMatches = findVouchersByNormalizedNo(local, cloudRecords);
        const partial = pickClosestPartialCandidate(local, partialMatches);
        if (partial) {
          diffs.push({
            field: 'Invoice Number',
            localValue: `${local.voucherNo} (normalized: ${normLocalNo})`,
            cloudValue: `${partial.voucherNo} (found in Tally)`,
          });
          appendAmountGstPartyDateDiffs(local, partial, diffs);
        } else {
          diffs.push({
            field: 'Invoice Number',
            localValue: `${local.voucherNo} (normalized: ${normLocalNo})`,
            cloudValue: `Not in Tally on ${localDisplayDate}`,
          });
        }
      } else {
        appendAmountGstPartyDateDiffs(local, cloud, diffs);
        matchState = diffs.length === 0 ? 'Matched' : 'Mismatch';
      }
    }

    // Derive final syncStatus:
    // - If already Punched to Tally -> 'Punched to Tally'
    // - Else if explicitly verified by user -> 'Verified' (persists across reloads & overrides mismatch;
    //   duplicate vouchers remain strictly blocked from punching by canPunchBillingRow)
    // - Else if Cloud connected & has discrepancy/missing -> 'Mismatch'
    // - Else -> 'Pending'
    let syncStatus: TallySyncStatus = 'Pending';
    if (punchRecord?.status === 'Punched to Tally') {
      syncStatus = 'Punched to Tally';
    } else if (punchRecord?.status === 'Verified') {
      syncStatus = 'Verified';
    } else if (cloudConnected && (matchState === 'Mismatch' || matchState === 'Missing in Cloud')) {
      syncStatus = 'Mismatch';
    } else {
      syncStatus = 'Pending';
    }

    return {
      id: local.id,
      local,
      cloud,
      matchState,
      diffs,
      syncStatus,
      punchRecord,
      duplicateInTally,
    };
  });
}

export interface ReconciliationReasonsOptions {
  cloudConnected: boolean;
  cloudRecords: readonly CloudErpVoucherRecord[];
  diagnostic?: TallyConnectionDiagnostic | null;
  lastError?: string | null;
  tallyCompanyName?: string;
}

function classifyConnectionIssueLabel(
  cloudConnected: boolean,
  diagnostic?: TallyConnectionDiagnostic | null,
  lastError?: string | null
): { label: string; detail: string } | null {
  if (diagnostic && !diagnostic.ok) {
    const code = diagnostic.code;
    if (code === 'TALLY_TIMEOUT' || code === 'TIMEOUT') {
      return {
        label: 'Timeout',
        detail: diagnostic.summary || lastError || 'Tally server did not respond in time.',
      };
    }
    if (code === 'TALLY_COMPANY_NOT_LOADED') {
      return {
        label: 'Company not loaded',
        detail: diagnostic.summary || lastError || 'Required company is not open in TallyPrime.',
      };
    }
    return {
      label: 'Tally not connected',
      detail: diagnostic.summary || lastError || 'Unable to reach TallyPrime server.',
    };
  }
  if (!cloudConnected) {
    const errText = (lastError || '').trim();
    if (/timeout|timed out|aborted/i.test(errText)) {
      return { label: 'Timeout', detail: errText };
    }
    if (/company not loaded|company not open/i.test(errText)) {
      return { label: 'Company not loaded', detail: errText };
    }
    return {
      label: 'Tally not connected',
      detail: errText || 'Tally connection is currently offline or not configured.',
    };
  }
  if (lastError && lastError.trim()) {
    const errText = lastError.trim();
    if (/timeout|timed out|aborted/i.test(errText)) {
      return { label: 'Timeout', detail: errText };
    }
    if (/company not loaded|company not open/i.test(errText)) {
      return { label: 'Company not loaded', detail: errText };
    }
    return { label: 'Tally not connected', detail: errText };
  }
  return null;
}

/**
 * Builds exact, human-readable numbered reasons explaining why an invoice is not ready
 * to punch to Tally, including field names, ERP values, Tally values, and real connection errors.
 */
export function buildReconciliationReasons(
  row: BillingReconciliationRow,
  options: ReconciliationReasonsOptions
): ReconciliationReason[] {
  const reasons: ReconciliationReason[] = [];
  const normNo = normalizeVoucherNo(row.local.voucherNo) || row.local.voucherNo;
  const erpDisplayDate = formatDisplayDateDMY(row.local.date);

  // 1. Duplicate voucher check (same normalized number & date in Tally)
  const existingDup =
    options.cloudRecords.length > 0
      ? findExistingTallyVoucher(row.local, options.cloudRecords)
      : null;
  if (row.duplicateInTally || existingDup) {
    const dupVoucherNo = existingDup?.voucherNo || row.cloud?.voucherNo || row.local.voucherNo;
    const dupDate = existingDup?.date || row.cloud?.date || row.local.date;
    reasons.push({
      id: `${row.id}-reason-duplicate`,
      category: 'duplicate',
      field: 'Duplicate in Tally',
      message: formatDuplicateTallyMessage(dupVoucherNo, dupDate),
      erpValue: `${row.local.voucherNo} (${erpDisplayDate})`,
      tallyValue: `${dupVoucherNo} (${formatDisplayDateDMY(dupDate)})`,
    });
  }

  // 2. Tally connection state reason (when disconnected, company not loaded, or timed out)
  const connIssue = classifyConnectionIssueLabel(
    options.cloudConnected,
    options.diagnostic,
    options.lastError
  );
  if (connIssue) {
    reasons.push({
      id: `${row.id}-reason-connection`,
      category: 'connection',
      field: 'Tally Connection',
      message: `${connIssue.label}: ${connIssue.detail}`,
      erpValue: options.tallyCompanyName || 'Local ERP',
      tallyValue: connIssue.label,
    });
  }

  // 3. Exact field comparison reasons (missing in Tally, partial match, or mismatched fields)
  if (options.cloudConnected) {
    if (!row.cloud) {
      const partialMatches = findVouchersByNormalizedNo(row.local, options.cloudRecords);
      const partial = pickClosestPartialCandidate(row.local, partialMatches);
      if (partial) {
        reasons.push({
          id: `${row.id}-reason-number-partial`,
          category: 'number',
          field: 'Invoice Number',
          message: `Invoice number matched partially: ERP ${row.local.voucherNo} (${normNo}) vs Tally ${partial.voucherNo} on ${formatDisplayDateDMY(partial.date)}`,
          erpValue: `${row.local.voucherNo} → ${normNo}`,
          tallyValue: partial.voucherNo,
        });
        for (let i = 0; i < row.diffs.length; i++) {
          const d = row.diffs[i];
          if (d.field === 'Invoice Number') continue;
          const categoryMap: Record<ReconciliationDiff['field'], ReconciliationReason['category']> = {
            'Invoice Number': 'number',
            Party: 'party',
            Date: 'date',
            Amount: 'amount',
            GST: 'gst',
            'Item / Qty / Rate': 'item',
            'Tally Connection': 'connection',
            'Missing in Cloud': 'number',
          };
          const deltaSuffix =
            d.delta !== undefined
              ? ` (diff ${d.delta > 0 ? '+' : ''}₹${d.delta.toFixed(2)})`
              : '';
          reasons.push({
            id: `${row.id}-reason-diff-${i}`,
            category: categoryMap[d.field],
            field: d.field,
            message: `${d.field} mismatch: ERP ${d.localValue} vs Tally ${d.cloudValue}${deltaSuffix}`,
            erpValue: d.localValue,
            tallyValue: d.cloudValue,
          });
        }
      } else {
        reasons.push({
          id: `${row.id}-reason-missing`,
          category: 'number',
          field: 'Invoice Number',
          message: `Invoice ${normNo} not found in Tally — invoice number ${normNo} not in Tally (ERP: ${row.local.voucherNo} → ${normNo}; Tally day book has no voucher ${normNo} on ${erpDisplayDate})`,
          erpValue: `${row.local.voucherNo} → ${normNo}`,
          tallyValue: `No voucher ${normNo} on ${erpDisplayDate}`,
        });
      }
    } else if (row.diffs.length > 0) {
      for (let i = 0; i < row.diffs.length; i++) {
        const d = row.diffs[i];
        const categoryMap: Record<ReconciliationDiff['field'], ReconciliationReason['category']> = {
          'Invoice Number': 'number',
          Party: 'party',
          Date: 'date',
          Amount: 'amount',
          GST: 'gst',
          'Item / Qty / Rate': 'item',
          'Tally Connection': 'connection',
          'Missing in Cloud': 'number',
        };
        const deltaSuffix =
          d.delta !== undefined
            ? ` (diff ${d.delta > 0 ? '+' : ''}₹${d.delta.toFixed(2)})`
            : '';
        reasons.push({
          id: `${row.id}-reason-diff-${i}`,
          category: categoryMap[d.field],
          field: d.field,
          message: `${d.field} mismatch: ERP ${d.localValue} vs Tally ${d.cloudValue}${deltaSuffix}`,
          erpValue: d.localValue,
          tallyValue: d.cloudValue,
        });
      }
    }
  }

  return reasons;
}

export function calculateBillingTallyMetrics(
  rows: BillingReconciliationRow[]
): BillingTallyMetrics {
  return {
    totalBills: rows.length,
    purchaseCount: rows.filter((r) => r.local.category === 'Purchase Bill').length,
    salesCount: rows.filter((r) => r.local.category === 'Sales Invoice').length,
    debitNoteCount: rows.filter((r) => r.local.category === 'Debit Note').length,
    pendingCount: rows.filter((r) => r.syncStatus === 'Pending').length,
    verifiedCount: rows.filter((r) => r.syncStatus === 'Verified').length,
    mismatchCount: rows.filter((r) => r.syncStatus === 'Mismatch').length,
    punchedCount: rows.filter((r) => r.syncStatus === 'Punched to Tally').length,
    totalLocalValue: round2(rows.reduce((s, r) => s + r.local.totalAmount, 0)),
    totalCloudValue: round2(rows.reduce((s, r) => s + (r.cloud?.totalAmount || 0), 0)),
  };
}

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatTallyDate(isoDate: string): string {
  return normalizeIsoDate(isoDate).replace(/-/g, '');
}

/**
 * Generates TallyPrime-compatible XML packaging Purchase Bills, Sales Invoices,
 * Debit Notes, GST ledgers (CGST/SGST), and linked Payment/Receipt vouchers.
 */
export function generateTallyPrimeXml(
  rows: BillingReconciliationRow[],
  companyName = 'Shobhit Sales Agencies'
): string {
  const safeCompany = escapeXml(companyName || 'Shobhit Sales Agencies');
  const voucherBlocks: string[] = [];

  for (const row of rows) {
    const v = row.local;
    const tallyDate = formatTallyDate(v.date);
    const safeParty = escapeXml(v.partyName);
    const safeVchNo = escapeXml(v.voucherNo);
    const safeNarration = escapeXml(
      `${v.narration}${v.createdBy ? ` | Created by: ${v.createdBy}` : ''}`
    );

    const isPurchase = v.tallyVoucherType === 'Purchase';
    const isSales = v.tallyVoucherType === 'Sales';
    const isDebitNote = v.tallyVoucherType === 'Debit Note';

    const primaryAccount = isPurchase
      ? 'Purchase Account'
      : isSales
      ? 'Sales Account'
      : 'Purchase Return / Debit Note Adjustment';

    // Party sign convention in Tally XML: Credit is positive, Debit is negative
    const partyAmount = isPurchase ? v.totalAmount : -v.totalAmount;
    const baseAmount = isPurchase ? -v.subtotal : v.subtotal;
    const cgstAmount = isPurchase ? -v.cgstAmount : v.cgstAmount;
    const sgstAmount = isPurchase ? -v.sgstAmount : v.sgstAmount;

    const gstEntries =
      v.gstAmount > 0
        ? `
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${isPurchase ? 'Input CGST' : 'Output CGST'}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isPurchase ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${cgstAmount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${isPurchase ? 'Input SGST' : 'Output SGST'}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${isPurchase ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${sgstAmount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>`
        : '';

    voucherBlocks.push(`
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="${escapeXml(v.tallyVoucherType)}" ACTION="Create">
          <DATE>${tallyDate}</DATE>
          <VOUCHERTYPENAME>${escapeXml(v.tallyVoucherType)}</VOUCHERTYPENAME>
          <VOUCHERNUMBER>${safeVchNo}</VOUCHERNUMBER>
          <REFERENCE>${escapeXml(v.sourceRef)}</REFERENCE>
          <PARTYLEDGERNAME>${safeParty}</PARTYLEDGERNAME>
          ${v.partyGstin ? `<PARTYGSTIN>${escapeXml(v.partyGstin)}</PARTYGSTIN>` : ''}
          <NARRATION>${safeNarration}</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${safeParty}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${partyAmount < 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${partyAmount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(primaryAccount)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${baseAmount < 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${baseAmount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>${gstEntries}
        </VOUCHER>
      </TALLYMESSAGE>`);

    // Also include linked Payment / Receipt vouchers so Tally books stay 100% settled
    for (const tx of v.linkedPayments) {
      const txVchType = isPurchase ? 'Payment' : isDebitNote ? 'Receipt' : 'Receipt';
      const txDate = formatTallyDate(tx.paymentDate);
      const bankLedger =
        tx.paymentMode === 'Cash' ? 'Cash' : `Bank - ${tx.paymentMode}`;
      const txPartyAmount = txVchType === 'Payment' ? -tx.amount : tx.amount;
      const txBankAmount = -txPartyAmount;

      voucherBlocks.push(`
      <TALLYMESSAGE xmlns:UDF="TallyUDF">
        <VOUCHER VCHTYPE="${txVchType}" ACTION="Create">
          <DATE>${txDate}</DATE>
          <VOUCHERTYPENAME>${txVchType}</VOUCHERTYPENAME>
          <VOUCHERNUMBER>${escapeXml(tx.referenceNo || tx.id)}</VOUCHERNUMBER>
          <REFERENCE>${safeVchNo}</REFERENCE>
          <PARTYLEDGERNAME>${safeParty}</PARTYLEDGERNAME>
          <NARRATION>${escapeXml(
            `${txVchType} against ${v.voucherNo} (${v.sourceRef}) via ${tx.paymentMode}${
              tx.createdBy ? ` | Recorded by: ${tx.createdBy}` : ''
            }`
          )}</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${safeParty}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${txPartyAmount < 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${txPartyAmount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>${escapeXml(bankLedger)}</LEDGERNAME>
            <ISDEEMEDPOSITIVE>${txBankAmount < 0 ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
            <AMOUNT>${txBankAmount.toFixed(2)}</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE>`);
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
  <HEADER>
    <TALLYREQUEST>Import Data</TALLYREQUEST>
  </HEADER>
  <BODY>
    <IMPORTDATA>
      <REQUESTDESC>
        <REPORTNAME>Vouchers</REPORTNAME>
        <STATICVARIABLES>
          <SVCURRENTCOMPANY>${safeCompany}</SVCURRENTCOMPANY>
        </STATICVARIABLES>
      </REQUESTDESC>
      <REQUESTDATA>${voucherBlocks.join('')}
      </REQUESTDATA>
    </IMPORTDATA>
  </BODY>
</ENVELOPE>`;
}

/**
 * Generates structured TallyPrime / Middleware JSON payload for export & API sync.
 */
export function generateTallyJsonPackage(
  rows: BillingReconciliationRow[],
  companyName = 'Shobhit Sales Agencies',
  punchedBy?: string
): string {
  const payload = {
    schema: 'TallyPrime-ERP-Punch-v1',
    companyName,
    generatedAt: new Date().toISOString(),
    punchedBy: punchedBy || 'System',
    summary: {
      voucherCount: rows.length,
      linkedPaymentsCount: rows.reduce((s, r) => s + r.local.linkedPayments.length, 0),
      totalAmount: round2(rows.reduce((s, r) => s + r.local.totalAmount, 0)),
    },
    vouchers: rows.map((r) => ({
      voucherNo: r.local.voucherNo,
      voucherType: r.local.tallyVoucherType,
      category: r.local.category,
      date: r.local.date,
      partyName: r.local.partyName,
      partyGstin: r.local.partyGstin || '',
      sourceRef: r.local.sourceRef,
      subtotal: r.local.subtotal,
      cgstAmount: r.local.cgstAmount,
      sgstAmount: r.local.sgstAmount,
      gstAmount: r.local.gstAmount,
      totalAmount: r.local.totalAmount,
      paymentStatus: r.local.paymentStatus,
      paidAmount: r.local.paidAmount,
      balanceDue: r.local.balanceDue,
      linkedPayments: r.local.linkedPayments.map((tx) => ({
        date: tx.paymentDate,
        mode: tx.paymentMode,
        referenceNo: tx.referenceNo,
        amount: tx.amount,
        recordedBy: tx.createdBy || '',
      })),
      reconciliationState: r.matchState,
      createdBy: r.local.createdBy || '',
    })),
  };
  return JSON.stringify(payload, null, 2);
}

/**
 * Parses an imported/fetched JSON array of Cloud ERP vouchers into CloudErpVoucherRecord[].
 */
export function normalizeCloudErpPayload(raw: unknown): CloudErpVoucherRecord[] {
  const arr = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { vouchers?: unknown[] }).vouchers)
    ? (raw as { vouchers: unknown[] }).vouchers
    : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown[] }).data)
    ? (raw as { data: unknown[] }).data
    : [];

  const nowIso = new Date().toISOString();
  const normalized: CloudErpVoucherRecord[] = [];

  for (let i = 0; i < arr.length; i++) {
    const item = arr[i] as Record<string, unknown>;
    if (!item || typeof item !== 'object') continue;
    const voucherNo = String(item.voucherNo || item.billNumber || item.invoiceNo || '').trim();
    if (!voucherNo) continue;

    const rawCat = String(item.category || item.voucherType || '').toLowerCase();
    let category: TallyVoucherCategory = 'Purchase Bill';
    if (rawCat.includes('sale') || rawCat.includes('inv')) category = 'Sales Invoice';
    else if (rawCat.includes('debit') || rawCat.includes('dn')) category = 'Debit Note';

    const subtotal = round2(parseTallyPositiveNumber((item.subtotal ?? item.taxableAmount ?? 0) as string | number));
    const gstAmount = round2(parseTallyPositiveNumber((item.gstAmount ?? item.totalGst ?? 0) as string | number));
    const totalAmount = round2(
      parseTallyPositiveNumber((item.totalAmount ?? item.grandTotal ?? subtotal + gstAmount) as string | number)
    );

    const rawLineItems = Array.isArray(item.lineItems) ? item.lineItems : null;
    const lineItems: BillingVoucherLineItem[] | undefined = rawLineItems
      ? rawLineItems
          .map((rawLine, lineIdx) => {
            const li = rawLine as Record<string, unknown>;
            if (!li || typeof li !== 'object') return null;
            const itemName = String(li.itemName || li.stockItemName || li.name || '').trim();
            if (!itemName) return null;
            const quantity = parseTallyPositiveNumber(
              (li.quantity ?? li.qty ?? li.billedQty ?? 0) as string | number
            );
            const rate = parseTallyPositiveNumber((li.rate ?? 0) as string | number);
            const lineTotal = round2(
              parseTallyPositiveNumber(
                (li.lineTotal ?? li.amount ?? quantity * rate) as string | number
              )
            );
            return {
              id: String(li.id || `cloud-vch-${i + 1}-line-${lineIdx + 1}`),
              itemCode: li.itemCode ? String(li.itemCode) : undefined,
              itemName,
              uom: String(li.uom || 'PCS'),
              quantity,
              rate,
              taxableAmount: lineTotal,
              gstPercent: Number(li.gstPercent) || 0,
              gstAmount: round2(parseTallyPositiveNumber((li.gstAmount ?? 0) as string | number)),
              lineTotal,
            } as BillingVoucherLineItem;
          })
          .filter((entry): entry is BillingVoucherLineItem => Boolean(entry))
      : undefined;

    normalized.push({
      id: String(item.id || `cloud-vch-${i + 1}-${voucherNo}`),
      voucherNo,
      category,
      date:
        normalizeTallyDateToIso(String(item.date || item.billDate || nowIso)) ||
        normalizeIsoDate(String(item.date || item.billDate || nowIso)),
      partyName: String(item.partyName || item.vendorName || item.customerName || 'Unknown Party'),
      partyGstin: item.partyGstin ? String(item.partyGstin) : undefined,
      sourceRef: String(item.sourceRef || item.reference || voucherNo),
      subtotal,
      gstAmount,
      totalAmount,
      syncedAt: String(item.syncedAt || nowIso),
      ...(lineItems && lineItems.length > 0 ? { lineItems } : {}),
    });
  }

  return normalized;
}
