import React, { useMemo, useState, useEffect } from 'react';
import {
  TallyDataSnapshot,
  TallyDayBookVoucherItem,
} from '../types/tallyDataView';
import { formatInr } from './TallyDataTables';
import {
  TallyDashboardPreset,
  computeTallyDashboardMetrics,
  getKolkataDateOnly,
  getPresetDateRange,
} from '../utils/tallyDashboard';
import { Calendar, CheckCircle2, AlertCircle, RefreshCw, Layers, TrendingUp, TrendingDown } from 'lucide-react';

interface TallyDashboardTabProps {
  snapshot: TallyDataSnapshot;
  /** Exact same Day Book voucher list used by the Vouchers / Day Book tab */
  vouchers?: TallyDayBookVoucherItem[];
  isSyncing?: boolean;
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

export const TallyDashboardTab: React.FC<TallyDashboardTabProps> = ({
  snapshot,
  vouchers,
  isSyncing = false,
  saleOrders = [],
  vendorBills = [],
  paymentTransactions = [],
  formatSyncTime,
  onSyncNow,
}) => {
  const [filterPreset, setFilterPreset] = useState<TallyDashboardPreset>('today');
  const [fromDate, setFromDate] = useState(() => getKolkataDateOnly());
  const [toDate, setToDate] = useState(() => getKolkataDateOnly());

  // Always default to "Today" (Asia/Kolkata) every time the Dashboard tab opens
  useEffect(() => {
    const today = getKolkataDateOnly();
    setFilterPreset('today');
    setFromDate(today);
    setToDate(today);
  }, []);

  const handlePresetChange = (preset: TallyDashboardPreset) => {
    setFilterPreset(preset);
    if (preset === 'custom') return;
    const range = getPresetDateRange(preset);
    setFromDate(range.fromDate);
    setToDate(range.toDate);
  };

  // Use the exact same Day Book voucher source rendered in the Vouchers / Day Book tab
  const sourceVouchers = useMemo(
    () => (Array.isArray(vouchers) ? vouchers : snapshot.vouchers || []),
    [vouchers, snapshot.vouchers]
  );

  const metrics = useMemo(
    () =>
      computeTallyDashboardMetrics({
        vouchers: sourceVouchers,
        fromDate,
        toDate,
        saleOrders,
        vendorBills,
        paymentTransactions,
      }),
    [sourceVouchers, fromDate, toDate, saleOrders, vendorBills, paymentTransactions]
  );

  const {
    loadedVoucherCount,
    loadedMinDate,
    loadedMaxDate,
    matchedVoucherCount,
    cancelledExcludedCount,
    hasInventoryEntriesInPeriod,
    salesVouchers,
    tallySalesTotal,
    erpSalesTotal,
    filteredSaleOrders,
    purchaseVouchers,
    tallyPurchaseTotal,
    erpPurchaseTotal,
    filteredVendorBills,
    tallyItemsSoldQty,
    tallyItemsSoldDistinct,
    erpItemsSoldQty,
    erpItemsSoldDistinct,
    tallyItemsPurchasedQty,
    tallyItemsPurchasedDistinct,
    erpItemsPurchasedQty,
    erpItemsPurchasedDistinct,
    tallyReceiptsTotal,
    tallyPaymentsTotal,
    erpReceiptsTotal,
    erpPaymentsTotal,
    tallyNetMovement,
    erpNetMovement,
    salesByItemRows,
    salesByPartyRows,
    todayStr,
    punchingSummary,
  } = metrics;

  const dateRangeLabel =
    fromDate && toDate
      ? fromDate === toDate
        ? fromDate
        : `${fromDate} to ${toDate}`
      : fromDate || toDate || 'All dates';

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

  const hasTallyError =
    snapshot.connectivity === 'offline' ||
    (Boolean(snapshot.partialWarnings?.length) && loadedVoucherCount === 0);

  return (
    <div className="p-4 space-y-5" data-testid="tally-dashboard-tab">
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
              disabled={isSyncing}
              className="px-2.5 py-1 bg-white border border-amber-300 rounded-lg font-semibold hover:bg-amber-100 disabled:opacity-60 cursor-pointer"
            >
              {isSyncing ? 'Syncing...' : 'Retry Sync'}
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
                data-testid={`dashboard-preset-${p.id}`}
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
                aria-label="Dashboard From Date"
                data-testid="dashboard-from-date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                aria-label="Dashboard To Date"
                data-testid="dashboard-to-date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw className={`w-3.5 h-3.5 text-[#115e38] ${isSyncing ? 'animate-spin' : ''}`} />
            <span>
              Last synced:{' '}
              <strong className="text-slate-700">{formatSyncTime(snapshot.fetchedAt)}</strong>
            </span>
          </span>
          {onSyncNow && (
            <button
              type="button"
              data-testid="dashboard-refresh-btn"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 rounded-lg font-semibold transition-colors cursor-pointer"
              title="Reload the same Tally data used by Vouchers / Day Book"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Refreshing...' : 'Refresh'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Voucher Source & Count Bar */}
      <div
        className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
          matchedVoucherCount === 0
            ? 'bg-amber-50/80 border-amber-200 text-amber-950'
            : 'bg-emerald-50/50 border-emerald-200/80 text-slate-800'
        }`}
        data-testid="dashboard-voucher-count-bar"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-semibold">
            Source: <span className="font-mono text-[11px]">Vouchers / Day Book</span>
          </span>
          <span className="text-slate-300">|</span>
          <span className="font-mono text-[11px]">
            Loaded: <strong>{loadedVoucherCount.toLocaleString('en-IN')}</strong>
          </span>
          <span className="text-slate-300">|</span>
          <span className="font-mono text-[11px]" data-testid="dashboard-matched-vouchers-count">
            Used for {dateRangeLabel}:{' '}
            <strong>{matchedVoucherCount.toLocaleString('en-IN')}</strong> voucher
            {matchedVoucherCount === 1 ? '' : 's'}
          </span>
          {cancelledExcludedCount > 0 && (
            <span className="text-[11px] text-slate-500">
              ({cancelledExcludedCount} cancelled excluded)
            </span>
          )}
        </div>
        <div className="text-[11px] font-mono text-slate-500">
          {loadedMinDate && loadedMaxDate
            ? `Loaded dates: ${loadedMinDate} to ${loadedMaxDate} (IST: ${todayStr})`
            : `Asia/Kolkata today: ${todayStr}`}
        </div>
      </div>

      {matchedVoucherCount === 0 && (
        <div
          className="bg-white border border-dashed border-amber-300 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-amber-900"
          data-testid="dashboard-empty-period-banner"
        >
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
          <div>
            <span className="font-semibold">
              No Tally vouchers found for this period ({dateRangeLabel}).
            </span>{' '}
            {loadedVoucherCount > 0 && loadedMinDate && loadedMaxDate ? (
              <span className="text-amber-800/90">
                {loadedVoucherCount.toLocaleString('en-IN')} vouchers are loaded from{' '}
                <span className="font-mono">{loadedMinDate}</span> to{' '}
                <span className="font-mono">{loadedMaxDate}</span>. Choose Custom Range or sync newer vouchers.
              </span>
            ) : (
              <span className="text-amber-800/90">
                Click Sync Now / Refresh to load Tally vouchers.
              </span>
            )}
          </div>
        </div>
      )}

      {/* 6 Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {/* Card 1: Sales */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-800">1. Sales (₹) & Invoices</span>
            <span className="text-[11px] font-mono text-slate-500">{salesVouchers.length} Tally · {filteredSaleOrders.length} ERP</span>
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
            <span className="text-[11px] font-mono text-slate-500">{purchaseVouchers.length} Tally · {filteredVendorBills.length} ERP</span>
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
            <span className="text-[11px] font-mono text-slate-500">{tallyItemsSoldDistinct} Tally · {erpItemsSoldDistinct} ERP items</span>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Tally Outward</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{tallyItemsSoldQty.toLocaleString('en-IN')} units</div>
              {salesVouchers.length > 0 && !hasInventoryEntriesInPeriod && (
                <div className="mt-0.5 text-[10px] text-amber-700">Re-sync to fetch item lines</div>
              )}
            </div>
            <div className="bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100/60">
              <div className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">ERP Sold Qty</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{erpItemsSoldQty.toLocaleString('en-IN')} units</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Difference (ERP - Tally):</span>
            {renderDiffBadge(erpItemsSoldQty, tallyItemsSoldQty, false)}
          </div>
        </div>

        {/* Card 4: Items Purchased */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-800">4. Items Purchased (Inward Qty)</span>
            <span className="text-[11px] font-mono text-slate-500">{tallyItemsPurchasedDistinct} Tally · {erpItemsPurchasedDistinct} ERP items</span>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-3">
            <div className="bg-slate-50/70 p-2.5 rounded-lg border border-slate-100">
              <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">Tally Inward</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{tallyItemsPurchasedQty.toLocaleString('en-IN')} units</div>
              {purchaseVouchers.length > 0 && !hasInventoryEntriesInPeriod && (
                <div className="mt-0.5 text-[10px] text-amber-700">Re-sync to fetch item lines</div>
              )}
            </div>
            <div className="bg-emerald-50/40 p-2.5 rounded-lg border border-emerald-100/60">
              <div className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">ERP Purchased Qty</div>
              <div className="mt-1 text-sm font-bold font-mono text-slate-900">{erpItemsPurchasedQty.toLocaleString('en-IN')} units</div>
            </div>
          </div>
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-medium">Difference (ERP - Tally):</span>
            {renderDiffBadge(erpItemsPurchasedQty, tallyItemsPurchasedQty, false)}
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
              <p className="text-[11px] text-slate-500">Comparison of item quantities & values from Tally Sales vouchers vs ERP</p>
            </div>
            <span className="text-[11px] font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
              {salesByItemRows.length} items
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto overflow-x-auto">
            {salesByItemRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No Tally vouchers found for this period ({dateRangeLabel}).
              </div>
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
              <p className="text-[11px] text-slate-500">Party-wise invoice counts and total sales value (highest first)</p>
            </div>
            <span className="text-[11px] font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
              {salesByPartyRows.length} parties
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto overflow-x-auto">
            {salesByPartyRows.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No Tally vouchers found for this period ({dateRangeLabel}).
              </div>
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
              <h3 className="text-xs font-bold tracking-wide uppercase text-slate-200">
                Today Punching Pending (Today: {todayStr})
              </h3>
              <p className="text-[11px] text-slate-400">
                Real-time matching of ERP bills against Tally Prime Vouchers
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="bg-slate-800 px-2.5 py-1 rounded border border-slate-700">
              Created: <strong className="text-white">{punchingSummary.created}</strong>
            </span>
            <span className="bg-emerald-950/80 px-2.5 py-1 rounded border border-emerald-800/60 text-emerald-400">
              Punched: <strong>{punchingSummary.punched}</strong>
            </span>
            <span
              className={`px-2.5 py-1 rounded border ${
                punchingSummary.pending > 0
                  ? 'bg-amber-950/80 border-amber-800/60 text-amber-400'
                  : 'bg-slate-800 border-slate-700 text-slate-300'
              }`}
            >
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
                const amt = Number(bill.totalAmount ?? bill.grandTotal ?? bill.amount) || 0;
                return (
                  <div key={idx} className="bg-slate-800/80 border border-slate-700 rounded-lg p-2.5 text-xs flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{title}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {party} · <span className="font-mono text-emerald-400">{formatInr(amt)}</span>
                      </div>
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
