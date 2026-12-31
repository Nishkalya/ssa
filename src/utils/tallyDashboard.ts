import { TallyDayBookVoucherItem } from '../types/tallyDataView';
import { normalizeTallyDateToIso } from './tallyDataView';
import { normalizePartyName, voucherNumbersMatch } from './voucherMatching';

export { normalizeTallyDateToIso };

export type TallyDashboardPreset = 'today' | 'yesterday' | 'last3' | 'last7' | 'custom';

/**
 * Returns today's date (or given instant) formatted as YYYY-MM-DD in Asia/Kolkata (UTC+05:30).
 */
export function getKolkataDateOnly(d: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    const ist = new Date(d.getTime() + 330 * 60 * 1000);
    return ist.toISOString().slice(0, 10);
  }
}

/**
 * Pure UTC calendar math for adding/subtracting days on a YYYY-MM-DD string.
 * Immune to the browser's local timezone or DST transitions.
 */
export function addDaysToIsoDate(dateStr: string, days: number): string {
  const norm = normalizeTallyDateToIso(dateStr);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(norm)) return dateStr;
  const [y, m, d] = norm.split('-').map((n) => parseInt(n, 10));
  const next = new Date(Date.UTC(y, m - 1, d + days));
  const yy = String(next.getUTCFullYear()).padStart(4, '0');
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(next.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getPresetDateRange(
  preset: Exclude<TallyDashboardPreset, 'custom'>,
  now: Date = new Date()
): { fromDate: string; toDate: string } {
  const today = getKolkataDateOnly(now);
  if (preset === 'today') return { fromDate: today, toDate: today };
  if (preset === 'yesterday') {
    const yest = addDaysToIsoDate(today, -1);
    return { fromDate: yest, toDate: yest };
  }
  if (preset === 'last3') return { fromDate: addDaysToIsoDate(today, -2), toDate: today };
  return { fromDate: addDaysToIsoDate(today, -6), toDate: today };
}

function normalizeName(str?: string | null): string {
  return String(str || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function isSalesVoucherType(voucherType?: string): boolean {
  const t = normalizeName(voucherType);
  return t.includes('sale') && !t.includes('order') && !t.includes('quot');
}

export function isPurchaseVoucherType(voucherType?: string): boolean {
  const t = normalizeName(voucherType);
  return t.includes('purchase') && !t.includes('order') && !t.includes('req');
}

export function isReceiptVoucherType(voucherType?: string): boolean {
  const t = normalizeName(voucherType);
  return t.includes('receipt') && !t.includes('note');
}

export function isPaymentVoucherType(voucherType?: string): boolean {
  const t = normalizeName(voucherType);
  return t.includes('payment');
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export interface TallyDashboardItemRow {
  name: string;
  tallyQty: number;
  tallyVal: number;
  erpQty: number;
  erpVal: number;
  diffVal: number;
  absDiff: number;
}

export interface TallyDashboardPartyRow {
  name: string;
  tallyCount: number;
  tallyVal: number;
  erpCount: number;
  erpVal: number;
}

export interface TallyDashboardMetrics {
  loadedVoucherCount: number;
  loadedMinDate: string;
  loadedMaxDate: string;
  matchedVouchers: TallyDayBookVoucherItem[];
  matchedVoucherCount: number;
  cancelledExcludedCount: number;
  invalidDateCount: number;
  hasInventoryEntriesInPeriod: boolean;

  salesVouchers: TallyDayBookVoucherItem[];
  tallySalesTotal: number;
  erpSalesTotal: number;
  filteredSaleOrders: any[];

  purchaseVouchers: TallyDayBookVoucherItem[];
  tallyPurchaseTotal: number;
  erpPurchaseTotal: number;
  filteredVendorBills: any[];

  tallyItemsSoldQty: number;
  tallyItemsSoldDistinct: number;
  erpItemsSoldQty: number;
  erpItemsSoldDistinct: number;

  tallyItemsPurchasedQty: number;
  tallyItemsPurchasedDistinct: number;
  erpItemsPurchasedQty: number;
  erpItemsPurchasedDistinct: number;

  tallyReceiptsTotal: number;
  tallyPaymentsTotal: number;
  erpReceiptsTotal: number;
  erpPaymentsTotal: number;

  tallyNetMovement: number;
  erpNetMovement: number;

  salesByItemRows: TallyDashboardItemRow[];
  salesByPartyRows: TallyDashboardPartyRow[];

  todayStr: string;
  punchingSummary: {
    created: number;
    punched: number;
    pending: number;
    pendingBills: any[];
  };
}

/**
 * Pure Dashboard calculation using the exact same Tally Day Book voucher list
 * (`snapshot.vouchers`) rendered by the Vouchers / Day Book tab.
 */
export function computeTallyDashboardMetrics(params: {
  vouchers: TallyDayBookVoucherItem[];
  fromDate: string;
  toDate: string;
  saleOrders?: any[];
  vendorBills?: any[];
  paymentTransactions?: any[];
  now?: Date;
}): TallyDashboardMetrics {
  const {
    vouchers = [],
    fromDate,
    toDate,
    saleOrders = [],
    vendorBills = [],
    paymentTransactions = [],
    now = new Date(),
  } = params;

  const normFrom = normalizeTallyDateToIso(fromDate);
  const normTo = normalizeTallyDateToIso(toDate);
  const todayStr = getKolkataDateOnly(now);

  let loadedMinDate = '';
  let loadedMaxDate = '';
  let invalidDateCount = 0;
  let cancelledExcludedCount = 0;

  // Deduplicate ONLY exact duplicates so distinct vouchers sharing a number or blank number are never dropped.
  const seenKeys = new Set<string>();
  const matchedVouchers: TallyDayBookVoucherItem[] = [];
  const todayTallyVouchers: TallyDayBookVoucherItem[] = [];

  for (const v of vouchers) {
    const normDate = normalizeTallyDateToIso(v.date);
    if (!normDate) {
      invalidDateCount += 1;
    } else {
      if (!loadedMinDate || normDate < loadedMinDate) loadedMinDate = normDate;
      if (!loadedMaxDate || normDate > loadedMaxDate) loadedMaxDate = normDate;
    }

    if (normDate && normDate === todayStr && !v.isCancelled) {
      todayTallyVouchers.push({ ...v, date: normDate });
    }

    if (!normDate) continue;
    if (normFrom && normDate < normFrom) continue;
    if (normTo && normDate > normTo) continue;

    if (v.isCancelled) {
      cancelledExcludedCount += 1;
      continue;
    }

    const dedupeKey = [
      normDate,
      normalizeName(v.voucherType),
      normalizeName(v.voucherNumber || v.reference || ''),
      normalizeName(v.partyName || ''),
      Math.abs(Number(v.amount) || 0).toFixed(2),
      v.id || '',
    ].join('|');

    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    matchedVouchers.push({
      ...v,
      date: normDate,
    });
  }

  // ERP records filtered strictly by the same normalized date range
  const filteredSaleOrders = saleOrders.filter((o) => {
    const d = normalizeTallyDateToIso(o.orderDate || o.date || '');
    if (!d) return false;
    if (normFrom && d < normFrom) return false;
    if (normTo && d > normTo) return false;
    return true;
  });

  const filteredVendorBills = vendorBills.filter((b) => {
    const d = normalizeTallyDateToIso(b.billDate || b.date || '');
    if (!d) return false;
    if (normFrom && d < normFrom) return false;
    if (normTo && d > normTo) return false;
    return true;
  });

  const filteredPayments = paymentTransactions.filter((p) => {
    const d = normalizeTallyDateToIso(p.date || p.transactionDate || '');
    if (!d) return false;
    if (normFrom && d < normFrom) return false;
    if (normTo && d > normTo) return false;
    return true;
  });

  const salesVouchers = matchedVouchers.filter((v) => isSalesVoucherType(v.voucherType));
  const purchaseVouchers = matchedVouchers.filter((v) => isPurchaseVoucherType(v.voucherType));
  const receiptVouchers = matchedVouchers.filter((v) => isReceiptVoucherType(v.voucherType));
  const paymentVouchers = matchedVouchers.filter((v) => isPaymentVoucherType(v.voucherType));

  const tallySalesTotal = round2(
    salesVouchers.reduce((acc, v) => acc + Math.abs(Number(v.amount) || 0), 0)
  );
  const erpSalesTotal = round2(
    filteredSaleOrders.reduce((acc, o) => acc + Math.abs(Number(o.totalAmount ?? o.grandTotal ?? o.amount) || 0), 0)
  );

  const tallyPurchaseTotal = round2(
    purchaseVouchers.reduce((acc, v) => acc + Math.abs(Number(v.amount) || 0), 0)
  );
  const erpPurchaseTotal = round2(
    filteredVendorBills.reduce((acc, b) => acc + Math.abs(Number(b.totalAmount ?? b.grandTotal ?? b.amount) || 0), 0)
  );

  // Quantities strictly from inventory entries inside matched Sales / Purchase vouchers
  let tallyItemsSoldQty = 0;
  const tallySoldDistinct = new Set<string>();
  let tallyItemsPurchasedQty = 0;
  const tallyPurchasedDistinct = new Set<string>();
  let hasInventoryEntriesInPeriod = false;

  const salesItemMap = new Map<
    string,
    { name: string; tallyQty: number; tallyVal: number; erpQty: number; erpVal: number }
  >();

  for (const v of salesVouchers) {
    const entries = v.inventoryEntries || [];
    if (entries.length > 0) hasInventoryEntriesInPeriod = true;
    for (const entry of entries) {
      const qty = Math.abs(Number(entry.quantity) || 0);
      const val = Math.abs(Number(entry.amount) || qty * Math.abs(Number(entry.rate) || 0));
      const itemName = entry.itemName || 'Unknown Item';
      const key = normalizeName(itemName);
      tallyItemsSoldQty += qty;
      if (key) tallySoldDistinct.add(key);

      const row = salesItemMap.get(key) || {
        name: itemName,
        tallyQty: 0,
        tallyVal: 0,
        erpQty: 0,
        erpVal: 0,
      };
      row.tallyQty = round2(row.tallyQty + qty);
      row.tallyVal = round2(row.tallyVal + val);
      salesItemMap.set(key, row);
    }
  }

  for (const v of purchaseVouchers) {
    const entries = v.inventoryEntries || [];
    if (entries.length > 0) hasInventoryEntriesInPeriod = true;
    for (const entry of entries) {
      const qty = Math.abs(Number(entry.quantity) || 0);
      const key = normalizeName(entry.itemName);
      tallyItemsPurchasedQty += qty;
      if (key) tallyPurchasedDistinct.add(key);
    }
  }

  // ERP sold & purchased item quantities
  let erpItemsSoldQty = 0;
  const erpSoldDistinct = new Set<string>();
  for (const order of filteredSaleOrders) {
    for (const item of order.items || order.lineItems || []) {
      const name = item.itemName || item.name || item.itemCode || item.code || 'Item';
      const key = normalizeName(name);
      const qty = Math.abs(Number(item.quantity ?? item.qty) || 0);
      const rate = Math.abs(Number(item.rate ?? item.price) || 0);
      const val = Math.abs(Number(item.amount) || qty * rate);
      erpItemsSoldQty += qty;
      if (key) erpSoldDistinct.add(key);

      const row = salesItemMap.get(key) || {
        name,
        tallyQty: 0,
        tallyVal: 0,
        erpQty: 0,
        erpVal: 0,
      };
      row.erpQty = round2(row.erpQty + qty);
      row.erpVal = round2(row.erpVal + val);
      salesItemMap.set(key, row);
    }
  }

  let erpItemsPurchasedQty = 0;
  const erpPurchasedDistinct = new Set<string>();
  for (const bill of filteredVendorBills) {
    for (const item of bill.items || bill.lineItems || []) {
      const name = item.itemName || item.name || item.itemCode || item.code;
      const qty = Math.abs(Number(item.receivedQuantity ?? item.quantity ?? item.qty) || 0);
      erpItemsPurchasedQty += qty;
      if (name) erpPurchasedDistinct.add(normalizeName(name));
    }
  }

  const tallyReceiptsTotal = round2(
    receiptVouchers.reduce((acc, v) => acc + Math.abs(Number(v.amount) || 0), 0)
  );
  const tallyPaymentsTotal = round2(
    paymentVouchers.reduce((acc, v) => acc + Math.abs(Number(v.amount) || 0), 0)
  );

  const erpReceiptsTotal = round2(
    filteredPayments
      .filter((p) => normalizeName(p.type || p.transactionType).includes('receipt'))
      .reduce((acc, p) => acc + Math.abs(Number(p.amount) || 0), 0)
  );
  const erpPaymentsTotal = round2(
    filteredPayments
      .filter((p) => normalizeName(p.type || p.transactionType).includes('payment'))
      .reduce((acc, p) => acc + Math.abs(Number(p.amount) || 0), 0)
  );

  const salesByItemRows: TallyDashboardItemRow[] = Array.from(salesItemMap.values())
    .map((r) => ({
      ...r,
      diffVal: round2(r.erpVal - r.tallyVal),
      absDiff: round2(Math.abs(r.erpVal - r.tallyVal)),
    }))
    .sort((a, b) => b.absDiff - a.absDiff);

  const partyMap = new Map<string, TallyDashboardPartyRow>();
  for (const v of salesVouchers) {
    const name = v.partyName || 'Cash / General';
    const key = normalizeName(name);
    const existing = partyMap.get(key) || {
      name,
      tallyCount: 0,
      tallyVal: 0,
      erpCount: 0,
      erpVal: 0,
    };
    existing.tallyCount += 1;
    existing.tallyVal = round2(existing.tallyVal + Math.abs(Number(v.amount) || 0));
    partyMap.set(key, existing);
  }
  for (const o of filteredSaleOrders) {
    const name = o.partyName || o.customerName || 'Customer';
    const key = normalizeName(name);
    const existing = partyMap.get(key) || {
      name,
      tallyCount: 0,
      tallyVal: 0,
      erpCount: 0,
      erpVal: 0,
    };
    existing.erpCount += 1;
    existing.erpVal = round2(
      existing.erpVal + Math.abs(Number(o.totalAmount ?? o.grandTotal ?? o.amount) || 0)
    );
    partyMap.set(key, existing);
  }
  // Highest combined sales value first (fixed previous .reverse() bug)
  const salesByPartyRows = Array.from(partyMap.values()).sort(
    (a, b) => b.erpVal + b.tallyVal - (a.erpVal + a.tallyVal)
  );

  // Today Punching Pending (always Asia/Kolkata Today)
  const todayErpBills = [
    ...saleOrders.filter((o) => normalizeTallyDateToIso(o.orderDate || o.date || '') === todayStr),
    ...vendorBills.filter((b) => normalizeTallyDateToIso(b.billDate || b.date || '') === todayStr),
  ];

  let punchedCount = 0;
  const pendingBills: any[] = [];
  for (const bill of todayErpBills) {
    const isPurchase = Boolean(bill.billDate);
    const billNo = String(bill.billNumber || bill.orderNumber || bill.referenceNumber || '').trim();
    const party = String(bill.partyName || bill.vendorName || bill.customerName || '').trim();

    const matched = todayTallyVouchers.some((tv) => {
      const typeMatch = isPurchase
        ? isPurchaseVoucherType(tv.voucherType)
        : isSalesVoucherType(tv.voucherType);
      const noMatch =
        Boolean(billNo) &&
        voucherNumbersMatch(tv.voucherNumber || tv.reference || '', billNo);
      const partyMatch =
        Boolean(party) && normalizePartyName(tv.partyName) === normalizePartyName(party);
      return typeMatch && noMatch && partyMatch;
    });

    if (matched) punchedCount += 1;
    else pendingBills.push(bill);
  }

  return {
    loadedVoucherCount: vouchers.length,
    loadedMinDate,
    loadedMaxDate,
    matchedVouchers,
    matchedVoucherCount: matchedVouchers.length,
    cancelledExcludedCount,
    invalidDateCount,
    hasInventoryEntriesInPeriod,
    salesVouchers,
    tallySalesTotal,
    erpSalesTotal,
    filteredSaleOrders,
    purchaseVouchers,
    tallyPurchaseTotal,
    erpPurchaseTotal,
    filteredVendorBills,
    tallyItemsSoldQty: round2(tallyItemsSoldQty),
    tallyItemsSoldDistinct: tallySoldDistinct.size,
    erpItemsSoldQty: round2(erpItemsSoldQty),
    erpItemsSoldDistinct: erpSoldDistinct.size,
    tallyItemsPurchasedQty: round2(tallyItemsPurchasedQty),
    tallyItemsPurchasedDistinct: tallyPurchasedDistinct.size,
    erpItemsPurchasedQty: round2(erpItemsPurchasedQty),
    erpItemsPurchasedDistinct: erpPurchasedDistinct.size,
    tallyReceiptsTotal,
    tallyPaymentsTotal,
    erpReceiptsTotal,
    erpPaymentsTotal,
    tallyNetMovement: round2(tallySalesTotal - tallyPurchaseTotal),
    erpNetMovement: round2(erpSalesTotal - erpPurchaseTotal),
    salesByItemRows,
    salesByPartyRows,
    todayStr,
    punchingSummary: {
      created: todayErpBills.length,
      punched: punchedCount,
      pending: pendingBills.length,
      pendingBills,
    },
  };
}
