import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';
import { PaymentTransaction } from '../types/payment';
import { PurchaseOrder } from '../types/purchaseOrders';
import { SaleOrder, WarehouseStockMap } from '../types/saleOrders';
import { ManualStockMovement } from '../types/inventory';
import { MarketingStockIssue } from '../types/marketingSales';
import type { GRNRecord, VendorBillRecord } from '../components/PurchaseReceivingView';
import { buildPaymentLedgerRows, normalizeIsoDate } from './paymentLedger';
import {
  AgingBucket,
  ExecutiveSummaryData,
  InventoryValuationRow,
  PaymentAgingRow,
  ProcurementGrnRow,
  ReportDateRange,
  ReportGlobalFilters,
  ReportHubMetrics,
  SalesInvoiceReportRow,
  StockHealth,
  TallyVendorLedgerSummary,
  TallyVendorMonthSummary,
  TallyVoucherEntry,
} from '../types/reports';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export const DEFAULT_REORDER_LEVEL = 10;

export function formatIndianNumber(value: number, decimals = 2): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num);
}

export function formatIndianINR(value: number, showPlusSign = false): string {
  const num = Number.isFinite(value) ? value : 0;
  const absFormatted = formatIndianNumber(Math.abs(num), 2);
  if (num < -0.004) return `-₹${absFormatted}`;
  if (showPlusSign) return `+₹${absFormatted}`;
  return `₹${absFormatted}`;
}

export function formatTallyBalance(balance: number): {
  formatted: string;
  side: 'Cr' | 'Dr';
  absValue: number;
} {
  const num = Number.isFinite(balance) ? Number(balance.toFixed(2)) : 0;
  const side: 'Cr' | 'Dr' = num < -0.004 ? 'Dr' : 'Cr';
  const absValue = Math.abs(num);
  return {
    formatted: `₹${formatIndianNumber(absValue, 2)} ${side}`,
    side,
    absValue,
  };
}

export function getTodayReportIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function formatMonthLabel(monthKey: string): string {
  const match = monthKey.match(/^(\d{4})-(\d{2})$/);
  if (!match) return monthKey;
  const year = match[1];
  const monthIdx = parseInt(match[2], 10) - 1;
  const label = MONTH_NAMES[monthIdx] || match[2];
  return `${label} ${year}`;
}

export function isDateInRange(
  rawDate: string | undefined,
  range: ReportDateRange,
  todayIso: string = getTodayReportIso()
): boolean {
  if (range === 'all') return true;
  if (!rawDate) return true;
  const iso = normalizeIsoDate(rawDate);
  const dateMs = Date.parse(`${iso}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  if (Number.isNaN(dateMs) || Number.isNaN(todayMs)) return true;

  if (range === 'this-month') {
    return iso.slice(0, 7) === todayIso.slice(0, 7);
  }
  if (range === 'last-30-days') {
    const diffDays = (todayMs - dateMs) / 86_400_000;
    return diffDays >= -1 && diffDays <= 30;
  }
  if (range === 'last-90-days') {
    const diffDays = (todayMs - dateMs) / 86_400_000;
    return diffDays >= -1 && diffDays <= 90;
  }
  if (range === 'this-fy') {
    const [yStr, mStr] = todayIso.split('-');
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    // Indian Financial Year: April 1 to March 31
    const fyStartYear = month >= 4 ? year : year - 1;
    const fyStartIso = `${fyStartYear}-04-01`;
    const fyEndIso = `${fyStartYear + 1}-03-31`;
    return iso >= fyStartIso && iso <= fyEndIso;
  }
  return true;
}

export function computeDaysBetween(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${normalizeIsoDate(fromIso)}T00:00:00Z`);
  const toMs = Date.parse(`${normalizeIsoDate(toIso)}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return 0;
  return Math.max(0, Math.floor((toMs - fromMs) / 86_400_000));
}

export function getAgingBucket(balanceDue: number, ageDays: number): AgingBucket {
  if (balanceDue <= 0.01) return 'Settled';
  if (ageDays <= 30) return '0-30 Days';
  if (ageDays <= 60) return '31-60 Days';
  if (ageDays <= 90) return '61-90 Days';
  return '90+ Days';
}

function matchesGlobalParty(partyName: string, filterParty: string): boolean {
  if (!filterParty || filterParty === 'ALL') return true;
  return partyName.trim().toLowerCase() === filterParty.trim().toLowerCase();
}

function matchesSearchText(fields: Array<string | number | undefined | null>, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => String(f ?? '').toLowerCase().includes(q));
}

export interface ReportDatasetInput {
  purchaseOrders: PurchaseOrder[];
  grnRecords: GRNRecord[];
  vendorBills: VendorBillRecord[];
  saleOrders: SaleOrder[];
  itemsList: ItemRecord[];
  partyList: PartyRecord[];
  warehouseStock: WarehouseStockMap;
  paymentTransactions: PaymentTransaction[];
  manualStockMovements?: ManualStockMovement[];
  marketingStockIssues?: MarketingStockIssue[];
  todayIso?: string;
}

/**
 * Collects a sorted, deduplicated list of all party names appearing in masters or transactions.
 */
export function collectAllReportParties(data: ReportDatasetInput): string[] {
  const map = new Map<string, string>();
  const add = (raw?: string) => {
    const clean = (raw || '').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!map.has(key)) map.set(key, clean);
  };
  data.partyList.forEach((p) => add(p.name));
  data.purchaseOrders.forEach((po) => add(po.vendorName));
  data.grnRecords.forEach((g) => add(g.vendorName));
  data.vendorBills.forEach((b) => add(b.vendorName));
  data.saleOrders.forEach((so) => add(so.customerName));
  data.paymentTransactions.forEach((t) => add(t.partyName));

  return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
}

/**
 * 1. Procurement & GRN Report
 */
export function buildProcurementGrnReport(
  data: ReportDatasetInput,
  filters: ReportGlobalFilters
): ProcurementGrnRow[] {
  const todayIso = data.todayIso || getTodayReportIso();
  const rows: ProcurementGrnRow[] = [];

  for (const po of data.purchaseOrders) {
    const poDate = normalizeIsoDate(po.purchaseDate || po.createdAt);
    if (!isDateInRange(poDate, filters.dateRange, todayIso)) continue;
    if (!matchesGlobalParty(po.vendorName, filters.party)) continue;

    const linkedGrns = data.grnRecords.filter(
      (g) =>
        (Array.isArray(g.linkedPoIds) && g.linkedPoIds.includes(po.id)) ||
        (Array.isArray(g.linkedPoNumbers) && g.linkedPoNumbers.includes(po.poNumber)) ||
        (po.reconciledGrnNumber && g.rcvNumber === po.reconciledGrnNumber)
    );

    const orderedUnits = po.items.reduce(
      (sum, item) => sum + Number(item.orderedQty ?? item.qty ?? 0),
      0
    );

    let receivedUnits = 0;
    if (linkedGrns.length > 0) {
      for (const grn of linkedGrns) {
        const matchingItems = grn.items.filter(
          (it) => it.poId === po.id || it.poNumber === po.poNumber
        );
        if (matchingItems.length > 0) {
          receivedUnits += matchingItems.reduce((s, it) => s + Number(it.receivedQuantity || 0), 0);
        } else if (grn.linkedPoIds.length <= 1) {
          receivedUnits += Number(grn.totalUnitsReceived || 0);
        }
      }
    } else if (po.status === 'Complete Receiving' || po.status === 'Closed') {
      receivedUnits = po.items.reduce(
        (sum, item) => sum + Number(item.receivingQty ?? item.qty ?? 0),
        0
      );
    }

    const fulfillmentPct =
      orderedUnits > 0
        ? Math.min(999, Math.round((receivedUnits / orderedUnits) * 100))
        : receivedUnits > 0
          ? 100
          : 0;

    const linkedGrnNumbers = Array.from(
      new Set([
        ...linkedGrns.map((g) => g.rcvNumber),
        ...(po.reconciledGrnNumber ? [po.reconciledGrnNumber] : []),
      ])
    );

    const matchedBill = data.vendorBills.find(
      (b) =>
        b.billNumber === po.generatedBillNumber ||
        (Array.isArray(b.linkedPoNumbers) && b.linkedPoNumbers.includes(po.poNumber))
    );

    const hasDiscrepancy =
      linkedGrns.some((g) => g.hasDiscrepancy) ||
      (receivedUnits > 0 && Math.abs(receivedUnits - orderedUnits) > 0.001);

    const row: ProcurementGrnRow = {
      id: po.id,
      poNumber: po.poNumber,
      purchaseDate: poDate,
      vendorName: po.vendorName,
      status: po.status,
      itemCount: po.items.length,
      orderedUnits: Number(orderedUnits.toFixed(2)),
      receivedUnits: Number(receivedUnits.toFixed(2)),
      fulfillmentPct,
      linkedGrnCount: linkedGrnNumbers.length,
      linkedGrnNumbers,
      billNumber: matchedBill?.billNumber || po.generatedBillNumber || '—',
      subtotal: Number((po.subtotal || 0).toFixed(2)),
      totalGst: Number((po.totalGst || 0).toFixed(2)),
      grandTotal: Number((po.grandTotal || 0).toFixed(2)),
      hasDiscrepancy,
    };

    if (
      matchesSearchText(
        [
          row.poNumber,
          row.vendorName,
          row.status,
          row.linkedGrnNumbers.join(' '),
          row.billNumber,
          row.purchaseDate,
        ],
        filters.search
      )
    ) {
      rows.push(row);
    }
  }

  return rows.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));
}

/**
 * 2. Sales & Invoices Report
 */
export function buildSalesInvoicesReport(
  data: ReportDatasetInput,
  filters: ReportGlobalFilters
): SalesInvoiceReportRow[] {
  const todayIso = data.todayIso || getTodayReportIso();
  const ledgerRows = buildPaymentLedgerRows(
    data.vendorBills,
    data.saleOrders,
    data.paymentTransactions,
    false
  );
  const ledgerBySoId = new Map(
    ledgerRows.filter((r) => r.entryType === 'Sale Order').map((r) => [r.id, r])
  );

  const rows: SalesInvoiceReportRow[] = [];

  for (const so of data.saleOrders) {
    const orderDate = normalizeIsoDate(so.orderDate || so.createdAt);
    if (!isDateInRange(orderDate, filters.dateRange, todayIso)) continue;
    if (!matchesGlobalParty(so.customerName, filters.party)) continue;

    const ledger = ledgerBySoId.get(so.id);
    const grandTotal = Number((so.grandTotal || 0).toFixed(2));
    const receivedAmount = ledger ? ledger.paidAmount : 0;
    const balanceDue = ledger ? ledger.balanceDue : grandTotal;
    const paymentStatus = ledger ? ledger.status : grandTotal > 0 ? 'Unpaid' : 'Paid';

    const row: SalesInvoiceReportRow = {
      id: so.id,
      invoiceNumber: ledger?.docNumber || `INV-${so.soNumber}`,
      soNumber: so.soNumber,
      orderDate,
      customerName: so.customerName,
      orderType: so.orderType,
      dispatchStatus: so.status,
      paymentStatus,
      itemCount: so.items.length,
      subtotal: Number((so.subtotal || 0).toFixed(2)),
      gstAmount: Number((so.totalGst || 0).toFixed(2)),
      grandTotal,
      receivedAmount: Number(receivedAmount.toFixed(2)),
      balanceDue: Number(balanceDue.toFixed(2)),
      linkedGrnNumber: so.linkedGrnNumber || '—',
    };

    if (
      matchesSearchText(
        [
          row.invoiceNumber,
          row.soNumber,
          row.customerName,
          row.orderType,
          row.dispatchStatus,
          row.paymentStatus,
          row.linkedGrnNumber,
          row.orderDate,
        ],
        filters.search
      )
    ) {
      rows.push(row);
    }
  }

  return rows.sort((a, b) => b.orderDate.localeCompare(a.orderDate));
}

/**
 * 3. Inventory & Valuation Report
 * Derives latest unit rate per SKU from Vendor Bills -> GRNs -> POs -> Sale Orders so valuation reflects live pricing.
 */
export function buildInventoryValuationReport(
  data: ReportDatasetInput,
  filters: ReportGlobalFilters
): InventoryValuationRow[] {
  const rateByCode = new Map<string, number>();

  const registerRate = (code: string | undefined, rate: number | undefined) => {
    const clean = (code || '').trim().toUpperCase();
    const numericRate = Number(rate || 0);
    if (clean && Number.isFinite(numericRate) && numericRate > 0 && !rateByCode.has(clean)) {
      rateByCode.set(clean, numericRate);
    }
  };

  // Priority: Vendor Bills (final billed rate) -> GRNs -> POs -> Sale Orders
  for (const bill of data.vendorBills) {
    for (const item of bill.items || []) {
      registerRate(item.itemCode, item.receivedRate || item.orderedRate);
    }
  }
  for (const grn of data.grnRecords) {
    for (const item of grn.items || []) {
      registerRate(item.itemCode, item.receivedRate || item.orderedRate);
    }
  }
  for (const mov of data.manualStockMovements || []) {
    registerRate(mov.itemCode, mov.rate);
  }
  for (const po of data.purchaseOrders) {
    for (const item of po.items || []) {
      registerRate(item.itemCode, item.receivingRate || item.rate);
    }
  }
  for (const so of data.saleOrders) {
    for (const item of so.items || []) {
      registerRate(item.itemCode, item.rate);
    }
  }

  const rows: InventoryValuationRow[] = [];

  for (const item of data.itemsList) {
    const skuKey = item.code.trim().toUpperCase();
    const onHandQty = Number(data.warehouseStock[skuKey] ?? data.warehouseStock[item.code] ?? 0);
    const unitRate = rateByCode.get(skuKey) ?? 0;
    const stockValue = Number((Math.max(0, onHandQty) * unitRate).toFixed(2));
    const health: StockHealth =
      onHandQty <= 0 ? 'Out of Stock' : onHandQty <= DEFAULT_REORDER_LEVEL ? 'Low Stock' : 'Healthy';

    const row: InventoryValuationRow = {
      id: item.id,
      itemCode: item.code,
      itemName: item.name,
      itemSize: item.size || '—',
      category: item.category || 'Uncategorized',
      uom: item.uom || 'PCS',
      status: item.status,
      onHandQty: Number(onHandQty.toFixed(2)),
      reorderLevel: DEFAULT_REORDER_LEVEL,
      health,
      unitRate: Number(unitRate.toFixed(2)),
      stockValue,
      lastUpdated: item.lastUpdated || '—',
    };

    if (
      matchesSearchText(
        [row.itemCode, row.itemName, row.itemSize, row.category, row.uom, row.health, row.status],
        filters.search
      )
    ) {
      rows.push(row);
    }
  }

  return rows.sort((a, b) => b.stockValue - a.stockValue || a.itemName.localeCompare(b.itemName));
}

/**
 * 4. Payments & Aging Report
 */
export function buildPaymentsAgingReport(
  data: ReportDatasetInput,
  filters: ReportGlobalFilters
): PaymentAgingRow[] {
  const todayIso = data.todayIso || getTodayReportIso();
  const ledgerRows = buildPaymentLedgerRows(
    data.vendorBills,
    data.saleOrders,
    data.paymentTransactions,
    false
  );

  const rows: PaymentAgingRow[] = [];

  for (const row of ledgerRows) {
    if (!isDateInRange(row.date, filters.dateRange, todayIso)) continue;
    if (!matchesGlobalParty(row.partyName, filters.party)) continue;

    const ageDays = row.balanceDue > 0.01 ? computeDaysBetween(row.date, todayIso) : 0;
    const agingBucket = getAgingBucket(row.balanceDue, ageDays);

    const mapped: PaymentAgingRow = {
      id: row.id,
      docNumber: row.docNumber,
      date: row.date,
      partyName: row.partyName,
      entryType: row.entryType,
      sourceRef: row.sourceRef,
      totalAmount: row.totalAmount,
      paidAmount: row.paidAmount,
      balanceDue: row.balanceDue,
      status: row.status,
      ageDays,
      agingBucket,
      txCount: row.transactions.length,
    };

    if (
      matchesSearchText(
        [
          mapped.docNumber,
          mapped.partyName,
          mapped.entryType,
          mapped.sourceRef,
          mapped.status,
          mapped.agingBucket,
          mapped.date,
        ],
        filters.search
      )
    ) {
      rows.push(mapped);
    }
  }

  return rows.sort((a, b) => b.balanceDue - a.balanceDue || b.date.localeCompare(a.date));
}

/**
 * 5. Tally-Style Vendor Ledger Report (Vendor Directory -> Month-Wise Summary -> Voucher Register)
 * Credit (Cr) = Vendor Purchase Bills / Liability to Vendor
 * Debit (Dr) = Payments Made to Vendor
 * Running Balance = cumulative (Credit - Debit); positive => Cr, negative => Dr
 */
export function buildVendorLedgerTallyReport(
  data: ReportDatasetInput,
  filters: ReportGlobalFilters
): TallyVendorLedgerSummary[] {
  const todayIso = data.todayIso || getTodayReportIso();
  const partyMetaMap = new Map<string, PartyRecord>();
  for (const party of data.partyList) {
    partyMetaMap.set(party.name.trim().toLowerCase(), party);
  }

  type RawVoucher = Omit<TallyVoucherEntry, 'runningBalance' | 'balanceSide'>;
  const vouchersByVendor = new Map<string, { displayName: string; vouchers: RawVoucher[] }>();

  const ensureVendor = (name: string) => {
    const clean = (name || 'Unknown Vendor').trim();
    const key = clean.toLowerCase();
    let entry = vouchersByVendor.get(key);
    if (!entry) {
      entry = { displayName: clean, vouchers: [] };
      vouchersByVendor.set(key, entry);
    }
    return entry;
  };

  // Collect Purchase Bill vouchers (Credit side)
  for (const bill of data.vendorBills) {
    const billDate = normalizeIsoDate(bill.billDate || bill.createdAt);
    if (!isDateInRange(billDate, filters.dateRange, todayIso)) continue;
    if (!matchesGlobalParty(bill.vendorName, filters.party)) continue;

    const vendor = ensureVendor(bill.vendorName);
    const poList = Array.isArray(bill.linkedPoNumbers) ? bill.linkedPoNumbers : [];
    const refParts = [poList.join(', '), bill.rcvNumber].filter(Boolean);
    const amount = Number(bill.grandTotal || 0);

    vendor.vouchers.push({
      id: `vch-bill-${bill.id}`,
      date: billDate,
      monthKey: billDate.slice(0, 7),
      monthLabel: formatMonthLabel(billDate.slice(0, 7)),
      vendorName: vendor.displayName,
      vchType: 'Purchase',
      vchNumber: bill.billNumber,
      particulars: `Purchase A/c (${bill.items?.length || 0} item${(bill.items?.length || 0) === 1 ? '' : 's'})`,
      reference: refParts.join(' · ') || 'Purchase Bill',
      debit: 0,
      credit: Number(amount.toFixed(2)),
      linkedPoNumbers: poList,
      rcvNumber: bill.rcvNumber,
      subtotal: Number((bill.subtotal || 0).toFixed(2)),
      totalGst: Number((bill.totalGst || 0).toFixed(2)),
      itemCount: bill.items?.length || 0,
      lineItems: (bill.items || []).map((it) => ({
        itemCode: it.itemCode,
        itemName: it.itemName,
        itemSize: it.itemSize || '—',
        uom: it.uom || 'PCS',
        qty: Number(it.receivedQuantity || it.orderedQuantity || 0),
        rate: Number(it.receivedRate || it.orderedRate || 0),
        gstPercent: Number(it.gstPercent || 0),
        amount: Number(it.amount || 0),
      })),
    });
  }

  // Fallback: if a PO has a generatedBillNumber or is Closed/Complete Receiving WITHOUT a matching VendorBillRecord,
  // still include completed GRNs that haven't been billed yet? No — strictly mirror actual Vendor Bills & Vendor Payments
  // just like Tally accounting, plus if there are vendor bills in localStorage they appear directly.
  // Collect Vendor Payment vouchers (Debit side)
  for (const tx of data.paymentTransactions) {
    if (tx.entryType !== 'Vendor') continue;
    const payDate = normalizeIsoDate(tx.paymentDate || tx.createdAt);
    if (!isDateInRange(payDate, filters.dateRange, todayIso)) continue;
    if (!matchesGlobalParty(tx.partyName, filters.party)) continue;

    const vendor = ensureVendor(tx.partyName);
    const amount = Number(tx.amount || 0);
    vendor.vouchers.push({
      id: `vch-pay-${tx.id}`,
      date: payDate,
      monthKey: payDate.slice(0, 7),
      monthLabel: formatMonthLabel(payDate.slice(0, 7)),
      vendorName: vendor.displayName,
      vchType: 'Payment',
      vchNumber: tx.referenceNo || tx.docNumber || tx.id.slice(-8).toUpperCase(),
      particulars: `${tx.paymentMode}${tx.isAdvance ? ' (Advance)' : ''} · Agst ${tx.docNumber}`,
      reference: tx.referenceNo || tx.docNumber,
      debit: Number(amount.toFixed(2)),
      credit: 0,
      paymentMode: tx.paymentMode,
      remarks: tx.remarks,
    });
  }

  const summaries: TallyVendorLedgerSummary[] = [];

  for (const [vendorKey, entry] of vouchersByVendor.entries()) {
    // Chronological ascending order for authentic Tally running balance
    const sortedRaw = [...entry.vouchers].sort(
      (a, b) => a.date.localeCompare(b.date) || (a.vchType === 'Purchase' ? -1 : 1)
    );

    let running = 0;
    const vouchers: TallyVoucherEntry[] = sortedRaw.map((v) => {
      running = Number((running + v.credit - v.debit).toFixed(2));
      return {
        ...v,
        runningBalance: running,
        balanceSide: running < -0.004 ? 'Dr' : 'Cr',
      };
    });

    // Month-wise grouping preserving chronological order with running closing balance per month
    const monthMap = new Map<string, TallyVendorMonthSummary>();
    for (const v of vouchers) {
      const existing = monthMap.get(v.monthKey);
      if (!existing) {
        monthMap.set(v.monthKey, {
          monthKey: v.monthKey,
          monthLabel: v.monthLabel,
          voucherCount: 1,
          debitTotal: v.debit,
          creditTotal: v.credit,
          closingBalance: v.runningBalance,
          balanceSide: v.balanceSide,
        });
      } else {
        existing.voucherCount += 1;
        existing.debitTotal = Number((existing.debitTotal + v.debit).toFixed(2));
        existing.creditTotal = Number((existing.creditTotal + v.credit).toFixed(2));
        existing.closingBalance = v.runningBalance;
        existing.balanceSide = v.balanceSide;
      }
    }

    const totalCredit = Number(vouchers.reduce((s, v) => s + v.credit, 0).toFixed(2));
    const totalDebit = Number(vouchers.reduce((s, v) => s + v.debit, 0).toFixed(2));
    const closingBalance = Number((totalCredit - totalDebit).toFixed(2));
    const partyMeta = partyMetaMap.get(vendorKey);

    const summary: TallyVendorLedgerSummary = {
      vendorKey,
      vendorName: entry.displayName,
      gstNumber: partyMeta?.gstNumber || '—',
      phoneNumber: partyMeta?.phoneNumber || '—',
      billCount: vouchers.filter((v) => v.vchType === 'Purchase').length,
      paymentCount: vouchers.filter((v) => v.vchType === 'Payment').length,
      voucherCount: vouchers.length,
      totalCredit,
      totalDebit,
      closingBalance,
      balanceSide: closingBalance < -0.004 ? 'Dr' : 'Cr',
      lastActivityDate: vouchers.length > 0 ? vouchers[vouchers.length - 1].date : '—',
      months: Array.from(monthMap.values()),
      vouchers,
    };

    if (
      matchesSearchText(
        [
          summary.vendorName,
          summary.gstNumber,
          summary.phoneNumber,
          ...summary.vouchers.map((v) => `${v.vchNumber} ${v.reference} ${v.particulars}`),
        ],
        filters.search
      )
    ) {
      summaries.push(summary);
    }
  }

  return summaries.sort(
    (a, b) => Math.abs(b.closingBalance) - Math.abs(a.closingBalance) || a.vendorName.localeCompare(b.vendorName)
  );
}

/**
 * 6. Executive Summary Report
 */
export function buildExecutiveSummaryReport(
  procurementRows: ProcurementGrnRow[],
  salesRows: SalesInvoiceReportRow[],
  inventoryRows: InventoryValuationRow[],
  paymentRows: PaymentAgingRow[],
  vendorLedgers: TallyVendorLedgerSummary[]
): ExecutiveSummaryData {
  const totalProcurementValue = Number(
    procurementRows.reduce((s, r) => s + r.grandTotal, 0).toFixed(2)
  );
  const totalSalesValue = Number(salesRows.reduce((s, r) => s + r.grandTotal, 0).toFixed(2));
  const totalInventoryValue = Number(
    inventoryRows.reduce((s, r) => s + r.stockValue, 0).toFixed(2)
  );

  const salesPayments = paymentRows.filter((r) => r.entryType === 'Sale Order');
  const vendorPayments = paymentRows.filter((r) => r.entryType === 'Vendor');

  const totalCollected = Number(salesPayments.reduce((s, r) => s + r.paidAmount, 0).toFixed(2));
  const totalPaidOut = Number(vendorPayments.reduce((s, r) => s + r.paidAmount, 0).toFixed(2));
  const totalReceivables = Number(salesPayments.reduce((s, r) => s + r.balanceDue, 0).toFixed(2));
  const totalPayables = Number(vendorPayments.reduce((s, r) => s + r.balanceDue, 0).toFixed(2));
  const netCashflow = Number((totalCollected - totalPaidOut).toFixed(2));

  const lowOrOutCount = inventoryRows.filter((r) => r.health !== 'Healthy').length;
  const openPoCount = procurementRows.filter((r) => r.status !== 'Closed').length;
  const unpaidSalesCount = salesRows.filter((r) => r.balanceDue > 0.01).length;
  const netVendorPayable = Number(
    vendorLedgers.reduce((s, v) => s + v.closingBalance, 0).toFixed(2)
  );

  const areas: ExecutiveSummaryData['areas'] = [
    {
      id: 'area-procurement',
      area: 'Procurement & GRN',
      recordsCount: procurementRows.length,
      primaryMetricLabel: 'Total PO Value',
      primaryMetricValue: totalProcurementValue,
      secondaryDetail: `${openPoCount} open PO(s) · ${procurementRows.reduce((s, r) => s + r.linkedGrnCount, 0)} linked GRN(s)`,
      healthStatus:
        procurementRows.length === 0 ? 'Idle' : openPoCount > 0 ? 'Attention' : 'Healthy',
    },
    {
      id: 'area-sales',
      area: 'Sales & Invoices',
      recordsCount: salesRows.length,
      primaryMetricLabel: 'Invoiced Revenue',
      primaryMetricValue: totalSalesValue,
      secondaryDetail: `${unpaidSalesCount} pending collection · ${formatIndianINR(totalReceivables)} receivable`,
      healthStatus:
        salesRows.length === 0 ? 'Idle' : unpaidSalesCount > 0 ? 'Attention' : 'Healthy',
    },
    {
      id: 'area-inventory',
      area: 'Inventory & Valuation',
      recordsCount: inventoryRows.length,
      primaryMetricLabel: 'Stock Valuation',
      primaryMetricValue: totalInventoryValue,
      secondaryDetail: `${inventoryRows.reduce((s, r) => s + r.onHandQty, 0)} units on hand · ${lowOrOutCount} low/out SKU(s)`,
      healthStatus:
        inventoryRows.length === 0 ? 'Idle' : lowOrOutCount > 0 ? 'Attention' : 'Healthy',
    },
    {
      id: 'area-payments',
      area: 'Payments & Aging',
      recordsCount: paymentRows.length,
      primaryMetricLabel: 'Net Cashflow',
      primaryMetricValue: netCashflow,
      secondaryDetail: `${formatIndianINR(totalCollected)} received · ${formatIndianINR(totalPaidOut)} paid out`,
      healthStatus:
        paymentRows.length === 0 ? 'Idle' : netCashflow < 0 ? 'Attention' : 'Healthy',
    },
    {
      id: 'area-vendor-ledger',
      area: 'Vendor Ledger (Tally)',
      recordsCount: vendorLedgers.length,
      primaryMetricLabel: 'Net Vendor Balance',
      primaryMetricValue: netVendorPayable,
      secondaryDetail: `${vendorLedgers.reduce((s, v) => s + v.voucherCount, 0)} voucher(s) across ${vendorLedgers.length} vendor(s)`,
      healthStatus:
        vendorLedgers.length === 0 ? 'Idle' : netVendorPayable > 0 ? 'Attention' : 'Healthy',
    },
  ];

  return {
    netCashflow,
    totalReceivables,
    totalPayables,
    totalCollected,
    totalPaidOut,
    totalProcurementValue,
    totalSalesValue,
    totalInventoryValue,
    areas,
  };
}

/**
 * Computes the summary metrics displayed on each of the 6 Report Hub cards.
 */
export function buildReportHubMetrics(
  executive: ExecutiveSummaryData,
  procurementRows: ProcurementGrnRow[],
  salesRows: SalesInvoiceReportRow[],
  inventoryRows: InventoryValuationRow[],
  paymentRows: PaymentAgingRow[],
  vendorLedgers: TallyVendorLedgerSummary[]
): ReportHubMetrics {
  const uniqueGrns = new Set<string>();
  procurementRows.forEach((r) => r.linkedGrnNumbers.forEach((g) => uniqueGrns.add(g)));

  const totalPaymentsSettled = Number(
    paymentRows.reduce((s, r) => s + r.paidAmount, 0).toFixed(2)
  );
  const totalPaymentsBalance = Number(
    paymentRows.reduce((s, r) => s + r.balanceDue, 0).toFixed(2)
  );
  const netVendorBalance = Number(
    vendorLedgers.reduce((s, v) => s + v.closingBalance, 0).toFixed(2)
  );

  return {
    executive: {
      netCashflow: executive.netCashflow,
      areasCount: executive.areas.length,
    },
    procurement: {
      poCount: procurementRows.length,
      grnLinkedCount: uniqueGrns.size,
      totalPoValue: executive.totalProcurementValue,
    },
    sales: {
      totalSalesValue: executive.totalSalesValue,
      invoiceCount: salesRows.length,
      balanceDue: executive.totalReceivables,
    },
    inventory: {
      totalStockValue: executive.totalInventoryValue,
      itemCount: inventoryRows.length,
      lowStockCount: inventoryRows.filter((i) => i.health !== 'Healthy').length,
    },
    payments: {
      totalSettledOrOpen: totalPaymentsSettled,
      recordCount: paymentRows.length,
      totalBalanceDue: totalPaymentsBalance,
    },
    vendorLedger: {
      netClosingBalance: netVendorBalance,
      netBalanceSide: netVendorBalance < -0.004 ? 'Dr' : 'Cr',
      vendorCount: vendorLedgers.length,
    },
  };
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateReportCsv(
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\n');
}
