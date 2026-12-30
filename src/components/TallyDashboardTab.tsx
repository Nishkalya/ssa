import React, { useMemo, useState, useEffect } from 'react';
import {
  TallyDataSnapshot,
  TallyDayBookVoucherItem,
} from '../types/tallyDataView';
import { formatInr } from './TallyDataTables';
import { Calendar, CheckCircle2, AlertCircle, RefreshCw, Layers, TrendingUp, TrendingDown } from 'lucide-react';

interface TallyDashboardTabProps {
  snapshot: TallyDataSnapshot;
  saleOrders?: any[];
  vendorBills?: any[];
  purchaseOrders?: any[];
  paymentTransactions?: any[];
  partyList?: any[];
  itemsList?: any[];
  formatSyncTime: (iso: string) => string;
  onSyncNow?: () => void;
  onNotify?: (type: 'success' | 'warning' | 'info', message: string) => void;
}

function getKolkataDateOnly(d: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

function addDaysToDateStr(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return getKolkataDateOnly(d);
}

function normalizeTallyDate(raw: string | undefined | null): string {
  if (!raw) return '';
  const s = String(raw).trim();
  // YYYYMMDD e.g. 20261231
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    return s.slice(0, 10);
  }
  // e.g. 31-Dec-2026 or Dec 31, 2026
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    try {
      return parsed.toISOString().slice(0, 10);
    } catch {
      // fallback
    }
  }
  return s.slice(0, 10);
}

function normalizeName(str: string): string {
  return String(str || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export const TallyDashboardTab: React.FC<TallyDashboardTabProps> = ({
  snapshot,
  saleOrders = [],
  vendorBills = [],
  paymentTransactions = [],
  formatSyncTime,
  onSyncNow,
}) => {
  const [filterPreset, setFilterPreset] = useState<'today' | 'yesterday' | 'last3' | 'last7' | 'custom'>('today');
  const [fromDate, setFromDate] = useState(() => getKolkataDateOnly());
  const [toDate, setToDate] = useState(() => getKolkataDateOnly());

  // Default to "Today" every time tab opens
  useEffect(() => {
    const today = getKolkataDateOnly();
    setFilterPreset('today');
    setFromDate(today);
    setToDate(today);
  }, []);

  const handlePresetChange = (preset: 'today' | 'yesterday' | 'last3' | 'last7' | 'custom') => {
    setFilterPreset(preset);
    const today = getKolkataDateOnly();
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
    } else if (preset === 'yesterday') {
      const yest = addDaysToDateStr(today, -1);
      setFromDate(yest);
      setToDate(yest);
    } else if (preset === 'last3') {
      setFromDate(addDaysToDateStr(today, -2));
      setToDate(today);
    } else if (preset === 'last7') {
      setFromDate(addDaysToDateStr(today, -6));
      setToDate(today);
    }
  };

  // Deduplicated and date-normalized Tally Vouchers for selected range
  const uniqueTallyVouchers = useMemo(() => {
    const list = snapshot.vouchers || [];
    const seen = new Set<string>();
    const result: TallyDayBookVoucherItem[] = [];
    for (const v of list) {
      const normDate = normalizeTallyDate(v.date);
      if (fromDate && normDate && normDate < fromDate) continue;
      if (toDate && normDate && normDate > toDate) continue;

      const key = `${normalizeName(v.voucherType)}_${normalizeName(String(v.voucherNumber || v.id || v.reference || ''))}`;
      if (!seen.has(key)) {
        seen.add(key);
        result.push({
          ...v,
          date: normDate || v.date,
        });
      }
    }
    return result;
  }, [snapshot.vouchers, fromDate, toDate]);

  // Filtered ERP Sale Orders
  const filteredSaleOrders = useMemo(() => {
    return (saleOrders || []).filter((o) => {
      const d = normalizeTallyDate(o.orderDate || o.date || '');
      if (!d) return true;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }, [saleOrders, fromDate, toDate]);

  // Filtered ERP Vendor Bills
  const filteredVendorBills = useMemo(() => {
    return (vendorBills || []).filter((b) => {
      const d = normalizeTallyDate(b.billDate || b.date || '');
      if (!d) return true;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }, [vendorBills, fromDate, toDate]);

  // Filtered Payment Transactions
  const filteredPayments = useMemo(() => {
    return (paymentTransactions || []).filter((p) => {
      const d = normalizeTallyDate(p.date || p.transactionDate || '');
      if (!d) return true;
      if (fromDate && d < fromDate) return false;
      if (toDate && d > toDate) return false;
      return true;
    });
  }, [paymentTransactions, fromDate, toDate]);

  // 1. Sales metrics (sum absolute amount)
  const tallySalesVouchers = useMemo(
    () => uniqueTallyVouchers.filter((v) => (v.voucherType || '').toLowerCase().includes('sale')),
    [uniqueTallyVouchers]
  );
  const tallySalesTotal = useMemo(
    () => tallySalesVouchers.reduce((acc, v) => acc + Math.abs(Number(v.amount) || 0), 0),
    [tallySalesVouchers]
  );
  const erpSalesTotal = useMemo(
    () => filteredSaleOrders.reduce((acc, o) => acc + Math.abs(Number(o.totalAmount || o.amount) || 0), 0),
    [filteredSaleOrders]
  );

  // 2. Purchases metrics (sum absolute amount)
  const tallyPurchaseVouchers = useMemo(
    () => uniqueTallyVouchers.filter((v) => (v.voucherType || '').toLowerCase().includes('purchase')),
    [uniqueTallyVouchers]
  );
  const tallyPurchaseTotal = useMemo(
    () => tallyPurchaseVouchers.reduce((acc, v) => acc + Math.abs(Number(v.amount) || 0), 0),
    [tallyPurchaseVouchers]
  );
  const erpPurchaseTotal = useMemo(
    () => filteredVendorBills.reduce((acc, b) => acc + Math.abs(Number(b.totalAmount || b.amount) || 0), 0),
    [filteredVendorBills]
  );

  // 3. Items Sold
  const tallyItemsSoldQty = useMemo(() => {
    const stockItems = snapshot.stockSummary || [];
    return stockItems.reduce((acc, item) => acc + (Number(item.outwardQty) || 0), 0);
  }, [snapshot.stockSummary]);
  const tallyItemsSoldDistinct = useMemo(() => {
    const stockItems = snapshot.stockSummary || [];
    return stockItems.filter((item) => (Number(item.outwardQty) || 0) > 0).length;
  }, [snapshot.stockSummary]);

  const erpItemsSoldData = useMemo(() => {
    let totalQty = 0;
    const distinctSet = new Set<string>();
    for (const order of filteredSaleOrders) {
      const items = order.items || order.lineItems || [];
      for (const item of items) {
        const qty = Number(item.quantity || item.qty) || 0;
        totalQty += qty;
        const name = item.itemName || item.name || item.code;
        if (name) distinctSet.add(normalizeName(name));
      }
    }
    return { totalQty, distinctCount: distinctSet.size };
  }, [filteredSaleOrders]);

  // 4. Items Purchased
  const tallyItemsPurchasedQty = useMemo(() => {
    const stockItems = snapshot.stockSummary || [];
    return stockItems.reduce((acc, item) => acc + (Number(item.inwardQty) || 0), 0);
  }, [snapshot.stockSummary]);
  const tallyItemsPurchasedDistinct = useMemo(() => {
    const stockItems = snapshot.stockSummary || [];
    return stockItems.filter((item) => (Number(item.inwardQty) || 0) > 0).length;
  }, [snapshot.stockSummary]);

  const erpItemsPurchasedData = useMemo(() => {
    let totalQty = 0;
    const distinctSet = new Set<string>();
    for (const bill of filteredVendorBills) {
      const items = bill.items || bill.lineItems || [];
      for (const item of items) {
        const qty = Number(item.quantity || item.qty) || 0;
        totalQty += qty;
        const name = item.itemName || item.name || item.code;
        if (name) distinctSet.add(normalizeName(name));
      }
    }
    return { totalQty, distinctCount: distinctSet.size };
  }, [filteredVendorBills]);

  // 5. Receipts & Payments
  const tallyReceiptsTotal = useMemo(
    () =>
      uniqueTallyVouchers
        .filter((v) => (v.voucherType || '').toLowerCase().includes('receipt'))
        .reduce((acc, v) => acc + Math.abs(Number(v.amount) || 0), 0),
    [uniqueTallyVouchers]
  );
  const tallyPaymentsTotal = useMemo(
    () =>
      uniqueTallyVouchers
        .filter((v) => (v.voucherType || '').toLowerCase().includes('payment'))
        .reduce((acc, v) => acc + Math.abs(Number(v.amount) || 0), 0),
    [uniqueTallyVouchers]
  );

  const erpReceiptsTotal = useMemo(
    () =>
      filteredPayments
        .filter((p) => (p.type || p.transactionType || '').toLowerCase().includes('receipt'))
        .reduce((acc, p) => acc + Math.abs(Number(p.amount) || 0), 0),
    [filteredPayments]
  );
  const erpPaymentsTotal = useMemo(
    () =>
      filteredPayments
        .filter((p) => (p.type || p.transactionType || '').toLowerCase().includes('payment'))
        .reduce((acc, p) => acc + Math.abs(Number(p.amount) || 0), 0),
    [filteredPayments]
  );

  // 6. Net Movement (Sales - Purchases)
  const tallyNetMovement = tallySalesTotal - tallyPurchaseTotal;
  const erpNetMovement = erpSalesTotal - erpPurchaseTotal;

  // Sales by Item table calculation
  const salesByItemRows = useMemo(() => {
    const map = new Map<string, { name: string; tallyQty: number; tallyVal: number; erpQty: number; erpVal: number }>();

    for (const item of snapshot.stockSummary || []) {
      const name = item.itemName || 'Unknown Item';
      const key = normalizeName(name);
      const existing = map.get(key) || { name, tallyQty: 0, tallyVal: 0, erpQty: 0, erpVal: 0 };
      existing.tallyQty += Number(item.outwardQty) || 0;
      existing.tallyVal += (Number(item.outwardQty) || 0) * (Number(item.closingRate) || 0);
      map.set(key, existing);
    }

    for (const order of filteredSaleOrders) {
      for (const item of order.items || order.lineItems || []) {
        const name = item.itemName || item.name || 'Item';
        const key = normalizeName(name);
        const qty = Number(item.quantity || item.qty) || 0;
        const rate = Number(item.rate || item.price) || 0;
        const existing = map.get(key) || { name, tallyQty: 0, tallyVal: 0, erpQty: 0, erpVal: 0 };
        existing.erpQty += qty;
        existing.erpVal += qty * rate;
        map.set(key, existing);
      }
    }

    const rows = Array.from(map.values()).map((r) => ({
      ...r,
      diffVal: r.erpVal - r.tallyVal,
      absDiff: Math.abs(r.erpVal - r.tallyVal),
    }));

    rows.sort((a, b) => b.absDiff - a.absDiff);
    return rows;
  }, [snapshot.stockSummary, filteredSaleOrders]);

  // Sales by Party table calculation
  const salesByPartyRows = useMemo(() => {
    const map = new Map<string, { name: string; tallyCount: number; tallyVal: number; erpCount: number; erpVal: number }>();

    for (const v of tallySalesVouchers) {
      const name = v.partyName || 'Cash / General';
      const key = normalizeName(name);
      const existing = map.get(key) || { name, tallyCount: 0, tallyVal: 0, erpCount: 0, erpVal: 0 };
      existing.tallyCount += 1;
      existing.tallyVal += Math.abs(Number(v.amount) || 0);
      map.set(key, existing);
    }

    for (const o of filteredSaleOrders) {
      const name = o.partyName || o.customerName || 'Customer';
      const key = normalizeName(name);
      const val = Math.abs(Number(o.totalAmount || o.amount) || 0);
      const existing = map.get(key) || { name, tallyCount: 0, tallyVal: 0, erpCount: 0, erpVal: 0 };
      existing.erpCount += 1;
      existing.erpVal += val;
      map.set(key, existing);
    }

    const rows = Array.from(map.values());
    rows.sort((a, b) => b.erpVal + b.tallyVal - (a.erpVal + a.tallyVal));
    return rows.reverse();
  }, [tallySalesVouchers, filteredSaleOrders]);

  // Today Punching Pending calculation (Always Today)
  const todayStr = getKolkataDateOnly();
  const todayErpBills = useMemo(() => {
    const sales = (saleOrders || []).filter((o) => normalizeTallyDate(o.orderDate || o.date || '') === todayStr);
    const purchases = (vendorBills || []).filter((b) => normalizeTallyDate(b.billDate || b.date || '') === todayStr);
    return [...sales, ...purchases];
  }, [saleOrders, vendorBills, todayStr]);

  const todayTallyVouchers = useMemo(() => {
    return (snapshot.vouchers || []).filter((v) => normalizeTallyDate(v.date) === todayStr);
  }, [snapshot.vouchers, todayStr]);

  const punchingSummary = useMemo(() => {
    const createdCount = todayErpBills.length;
    let punchedCount = 0;
    const pendingBills: any[] = [];

    for (const bill of todayErpBills) {
      const billType = bill.billDate ? 'Purchase' : 'Sales';
      const billNo = String(bill.billNumber || bill.orderNumber || bill.referenceNumber || '').trim();
      const party = String(bill.partyName || bill.vendorName || bill.customerName || '').trim();

      const matched = todayTallyVouchers.some((tv) => {
        const typeMatch = (tv.voucherType || '').toLowerCase().includes(billType.toLowerCase());
        const noMatch = billNo && (tv.voucherNumber || tv.reference || '').trim() === billNo;
        const partyMatch = party && normalizeName(tv.partyName) === normalizeName(party);
        return typeMatch && (noMatch || partyMatch);
      });

      if (matched) {
        punchedCount++;
      } else {
        pendingBills.push(bill);
      }
    }

    return {
      created: createdCount,
      punched: punchedCount,
      pending: pendingBills.length,
      pendingBills,
    };
  }, [todayErpBills, todayTallyVouchers]);

  const renderDiffBadge = (erpVal: number, tallyVal: number, isCurrency = true) => {
    const diff = erpVal - tallyVal;
    if (diff === 0) {
      return <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700">Matched</span>;
    }
    const isPositive = diff > 0;
    const formattedDiff = isCurrency ? formatInr(Math.abs(diff)) : Math.abs(diff).toLocaleString('en-IN');
    return (
      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${isPositive ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-800'}`}>
        {isPositive ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
        <span>{isPositive ? `+${formattedDiff}` : `-${formattedDiff}`}</span>
      </span>
    );
  };

  const hasTallyError = snapshot.connectivity === 'offline' || (snapshot.partialWarnings && snapshot.partialWarnings.length > 0 && snapshot.vouchers?.length === 0);

  return (
    <div className="p-4 space-y-6" data-testid="tally-dashboard-tab">
      {/* Tally Load Error Banner if offline */}
      {hasTallyError && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-center justify-between text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Could not load Tally data. Keeping last loaded numbers.</span>
          </div>
          {onSyncNow && (
            <button
              type="button"
              onClick={onSyncNow}
              className="px-2.5 py-1 bg-white border border-amber-300 rounded-lg font-semibold hover:bg-amber-100 cursor-pointer"
            >
              Retry Sync
            </button>
          )}
        </div>
      )}

      {/* Top Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-[#115e38]" />
            <span>Dashboard Period:</span>
          </span>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50/70 p-0.5 text-xs">
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: 'last3', label: 'Last 3 Days' },
                { id: 'last7', label: 'Last 7 Days' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handlePresetChange(p.id)}
                className={`px-3 py-1.5 rounded-md font-semibold transition-colors cursor-pointer ${
                  filterPreset === p.id
                    ? 'bg-white text-[#115e38] shadow-xs border border-slate-200/60'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {filterPreset === 'custom' && (
            <div className="flex items-center gap-2 ml-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5 text-[#115e38]" />
            <span>Last synced: <strong className="text-slate-700">{formatSyncTime(snapshot.fetchedAt)}</strong></span>
          </span>
          {onSyncNow && (
            <button
              type="button"
              onClick={onSyncNow}
              className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold transition-colors cursor-pointer"
              title="Refresh Tally data"
            >
              Refresh
            </button>
          )}
        </div>
      </div>

      {/* 6 Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* Card 1: Sales */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-800">1. Sales (₹) & Invoices</span>
            <span className="text-[11px] font-mono text-slate-500">{tallySalesVouchers.length} Tally · {filteredSaleOrders.length} ERP</span>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Tally Prime</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{formatInr(tallySalesTotal)}</div>
            </div>
            <div className="bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100/60">
              <div className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">ERP System</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{formatInr(erpSalesTotal)}</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Difference (ERP - Tally):</span>
            {renderDiffBadge(erpSalesTotal, tallySalesTotal, true)}
          </div>
        </div>

        {/* Card 2: Purchases */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-800">2. Purchases (₹) & Bills</span>
            <span className="text-[11px] font-mono text-slate-500">{tallyPurchaseVouchers.length} Tally · {filteredVendorBills.length} ERP</span>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Tally Prime</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{formatInr(tallyPurchaseTotal)}</div>
            </div>
            <div className="bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100/60">
              <div className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">ERP System</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{formatInr(erpPurchaseTotal)}</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Difference (ERP - Tally):</span>
            {renderDiffBadge(erpPurchaseTotal, tallyPurchaseTotal, true)}
          </div>
        </div>

        {/* Card 3: Items Sold */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-800">3. Items Sold (Outward Qty)</span>
            <span className="text-[11px] font-mono text-slate-500">{tallyItemsSoldDistinct} Tally · {erpItemsSoldData.distinctCount} ERP items</span>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Tally Outward</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{tallyItemsSoldQty.toLocaleString('en-IN')} units</div>
            </div>
            <div className="bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100/60">
              <div className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">ERP Sold Qty</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{erpItemsSoldData.totalQty.toLocaleString('en-IN')} units</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Difference (ERP - Tally):</span>
            {renderDiffBadge(erpItemsSoldData.totalQty, tallyItemsSoldQty, false)}
          </div>
        </div>

        {/* Card 4: Items Purchased */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-800">4. Items Purchased (Inward Qty)</span>
            <span className="text-[11px] font-mono text-slate-500">{tallyItemsPurchasedDistinct} Tally · {erpItemsPurchasedData.distinctCount} ERP items</span>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Tally Inward</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{tallyItemsPurchasedQty.toLocaleString('en-IN')} units</div>
            </div>
            <div className="bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100/60">
              <div className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">ERP Purchased Qty</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{erpItemsPurchasedData.totalQty.toLocaleString('en-IN')} units</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Difference (ERP - Tally):</span>
            {renderDiffBadge(erpItemsPurchasedData.totalQty, tallyItemsPurchasedQty, false)}
          </div>
        </div>

        {/* Card 5: Receipts & Payments */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-800">5. Receipts & Payments (₹)</span>
            <span className="text-[11px] font-mono text-slate-500">Cash Flow Reconciliation</span>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Tally (Rc / Py)</div>
              <div className="mt-1 text-xs font-bold font-mono text-emerald-700">Rc {formatInr(tallyReceiptsTotal)}</div>
              <div className="text-xs font-bold font-mono text-rose-700">Py {formatInr(tallyPaymentsTotal)}</div>
            </div>
            <div className="bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100/60">
              <div className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">ERP (Rc / Py)</div>
              <div className="mt-1 text-xs font-bold font-mono text-emerald-700">Rc {formatInr(erpReceiptsTotal)}</div>
              <div className="text-xs font-bold font-mono text-rose-700">Py {formatInr(erpPaymentsTotal)}</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Net Flow Diff:</span>
            {renderDiffBadge(erpReceiptsTotal - erpPaymentsTotal, tallyReceiptsTotal - tallyPaymentsTotal, true)}
          </div>
        </div>

        {/* Card 6: Net Movement */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-800">6. Net Movement (Sales - Purchases)</span>
            <span className="text-[11px] font-mono text-slate-500">Gross Margin Flow</span>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Tally Net</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{formatInr(tallyNetMovement)}</div>
            </div>
            <div className="bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100/60">
              <div className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">ERP Net</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{formatInr(erpNetMovement)}</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Difference (ERP - Tally):</span>
            {renderDiffBadge(erpNetMovement, tallyNetMovement, true)}
          </div>
        </div>
      </div>

      {/* Detail Section: Sales by Item & Sales by Party */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Sales by Item */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-900">Sales by Item (Sorted by Absolute Difference)</h3>
              <p className="text-[11px] text-slate-500">Comparison of item quantities & values between Tally and ERP</p>
            </div>
            <span className="text-[11px] font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
              {salesByItemRows.length} items
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto">
            {salesByItemRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No transactions in this period.</div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 font-semibold sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="p-2.5">Item Name</th>
                    <th className="p-2.5 text-right">Tally (Qty / Val)</th>
                    <th className="p-2.5 text-right">ERP (Qty / Val)</th>
                    <th className="p-2.5 text-right">Difference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  {salesByItemRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="p-2.5 font-sans font-medium text-slate-950">{row.name}</td>
                      <td className="p-2.5 text-right text-slate-600">
                        {row.tallyQty} u <span className="text-slate-400">({formatInr(row.tallyVal)})</span>
                      </td>
                      <td className="p-2.5 text-right text-slate-900 font-semibold">
                        {row.erpQty} u <span className="text-slate-500">({formatInr(row.erpVal)})</span>
                      </td>
                      <td className="p-2.5 text-right">
                        {renderDiffBadge(row.erpVal, row.tallyVal, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Sales by Party */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-900">Sales by Party</h3>
              <p className="text-[11px] text-slate-500">Party-wise invoice counts and total sales value</p>
            </div>
            <span className="text-[11px] font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
              {salesByPartyRows.length} parties
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto">
            {salesByPartyRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No transactions in this period.</div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 text-slate-600 font-semibold sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="p-2.5">Party / Customer Name</th>
                    <th className="p-2.5 text-right">Tally (Count / Val)</th>
                    <th className="p-2.5 text-right">ERP (Count / Val)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  {salesByPartyRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="p-2.5 font-sans font-medium text-slate-950">{row.name}</td>
                      <td className="p-2.5 text-right text-slate-600">
                        {row.tallyCount} inv <span className="text-slate-400">({formatInr(row.tallyVal)})</span>
                      </td>
                      <td className="p-2.5 text-right text-slate-900 font-semibold">
                        {row.erpCount} inv <span className="text-slate-500">({formatInr(row.erpVal)})</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Strip: Today Punching Pending */}
      <div className="bg-slate-900 text-white rounded-xl p-4 shadow-md space-y-3" data-testid="today-punching-strip">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-[#115e38] text-white flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold tracking-wide uppercase text-slate-200">Today Punching Pending (Today: {todayStr})</h3>
              <p className="text-[11px] text-slate-400">Real-time matching of ERP bills against Tally Prime Vouchers</p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="bg-slate-800 px-2.5 py-1 rounded border border-slate-700">Created: <strong className="text-white">{punchingSummary.created}</strong></span>
            <span className="bg-emerald-950/80 px-2.5 py-1 rounded border border-emerald-800/60 text-emerald-400">Punched: <strong>{punchingSummary.punched}</strong></span>
            <span className={`px-2.5 py-1 rounded border ${punchingSummary.pending > 0 ? 'bg-amber-950/80 border-amber-800/60 text-amber-400' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>
              Pending: <strong>{punchingSummary.pending}</strong>
            </span>
          </div>
        </div>

        {punchingSummary.pending === 0 ? (
          <div className="flex items-center gap-2 py-2 text-xs text-emerald-400 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>All today's bills are punched to Tally.</span>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
              <span>Pending bills requiring Tally punch:</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {punchingSummary.pendingBills.map((bill: any, idx: number) => {
                const title = bill.billNumber || bill.orderNumber || bill.referenceNumber || `Bill #${idx + 1}`;
                const party = bill.partyName || bill.vendorName || bill.customerName || 'Party';
                const amt = Number(bill.totalAmount || bill.amount) || 0;
                return (
                  <div key={idx} className="bg-slate-800/80 border border-slate-700 rounded-lg p-2.5 text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{title}</div>
                      <div className="text-[11px] text-slate-400 truncate">{party} · <span className="font-mono text-emerald-400">{formatInr(amt)}</span></div>
                    </div>
                    <span className="text-[10px] font-mono uppercase bg-amber-950 text-amber-300 px-1.5 py-0.5 rounded border border-amber-800 shrink-0">
                      {bill.billDate ? 'Purchase' : 'Sales'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
