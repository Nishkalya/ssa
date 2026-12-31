import {
  BillingReconciliationRow,
  BillingTallyMetrics,
  BillingVoucherLineItem,
  CloudErpConnectionConfig,
  CloudErpVoucherRecord,
  CloudMatchState,
  LocalBillingVoucher,
  ReconciliationDiff,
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
  normalizePartyName,
  normalizeVoucherNo,
  parseTallyPositiveNumber,
  voucherNumbersMatch,
} from './voucherMatching';

export {
  DUPLICATE_TALLY_VOUCHER_MESSAGE,
  findExistingTallyVoucher,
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

    const diffs: ReconciliationDiff[] = [];
    let matchState: CloudMatchState = 'Not Connected';

    if (cloudConnected) {
      if (!cloud) {
        matchState = 'Missing in Cloud';
        diffs.push({
          field: 'Missing in Cloud',
          localValue: local.voucherNo,
          cloudValue: 'Not found in cloud ERP',
        });
      } else {
        const localTotal = parseTallyPositiveNumber(local.totalAmount);
        const cloudTotal = parseTallyPositiveNumber(cloud.totalAmount);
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
        const cloudGst = parseTallyPositiveNumber(cloud.gstAmount);
        const gstDelta = round2(localGst - cloudGst);
        if (Math.abs(gstDelta) > 0.5) {
          diffs.push({
            field: 'GST',
            localValue: `₹${localGst.toFixed(2)}`,
            cloudValue: `₹${cloudGst.toFixed(2)}`,
            delta: gstDelta,
          });
        }
        if (normalizePartyName(local.partyName) !== normalizePartyName(cloud.partyName)) {
          diffs.push({
            field: 'Party',
            localValue: local.partyName,
            cloudValue: cloud.partyName,
          });
        }
        const localNormDate = normalizeTallyDateToIso(local.date) || normalizeIsoDate(local.date);
        const cloudNormDate = normalizeTallyDateToIso(cloud.date) || normalizeIsoDate(cloud.date);
        if (localNormDate !== cloudNormDate) {
          diffs.push({
            field: 'Date',
            localValue: local.date,
            cloudValue: cloudNormDate,
          });
        }
        matchState = diffs.length === 0 ? 'Matched' : 'Mismatch';
      }
    }

    // Derive final syncStatus:
    // - If already Punched to Tally -> 'Punched to Tally'
    // - Else if Cloud connected & has discrepancy/missing -> 'Mismatch'
    // - Else if explicitly verified by user -> 'Verified'
    // - Else -> 'Pending'
    let syncStatus: TallySyncStatus = 'Pending';
    if (punchRecord?.status === 'Punched to Tally') {
      syncStatus = 'Punched to Tally';
    } else if (cloudConnected && (matchState === 'Mismatch' || matchState === 'Missing in Cloud')) {
      syncStatus = 'Mismatch';
    } else if (punchRecord?.status === 'Verified') {
      syncStatus = 'Verified';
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
    });
  }

  return normalized;
}
