import React from 'react';
import {
  ChevronRight,
  FileText,
  RefreshCw,
  RotateCcw,
  Server,
  X,
} from 'lucide-react';
import {
  TallyCostCenterItem,
  TallyDataTab,
  TallyDayBookVoucherItem,
  TallyGodownStockRow,
  TallyGstReportRow,
  TallyLedgerItem,
  TallyOutstandingBillItem,
  TallyStockSummaryItem,
  TallyTrialBalanceRow,
} from '../types/tallyDataView';
import { getBillAgingBucket } from '../utils/tallyDataView';

export function formatInr(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatQty(qty: number): string {
  const num = Number.isFinite(qty) ? qty : 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

interface TallyDataTableContentProps {
  activeTab: TallyDataTab;
  activeModuleLabel: string;
  isSyncing: boolean;
  hasActiveFilters: boolean;
  isOnline: boolean;
  activeCompanyName: string;
  activeServerUrl: string;
  focusedRowIndex: number;
  onFocusRow: (index: number) => void;
  onSelectLedger: (ledger: TallyLedgerItem) => void;
  onResetFilters: () => void;
  onSyncNow?: () => void;
  ledgers: TallyLedgerItem[];
  bills: TallyOutstandingBillItem[];
  stock: TallyStockSummaryItem[];
  costCenters: TallyCostCenterItem[];
  dayBook: TallyDayBookVoucherItem[];
  trialBalance: TallyTrialBalanceRow[];
  godownStock: TallyGodownStockRow[];
  gstReports: TallyGstReportRow[];
}

const SKELETON_ROWS = [0, 1, 2, 3, 4, 5];

export const TallyDataTableContent: React.FC<TallyDataTableContentProps> = ({
  activeTab,
  activeModuleLabel,
  isSyncing,
  hasActiveFilters,
  isOnline,
  activeCompanyName,
  activeServerUrl,
  focusedRowIndex,
  onFocusRow,
  onSelectLedger,
  onResetFilters,
  onSyncNow,
  ledgers,
  bills,
  stock,
  costCenters,
  dayBook,
  trialBalance,
  godownStock,
  gstReports,
}) => {
  const activeCount =
    activeTab === 'ledgers'
      ? ledgers.length
      : activeTab === 'outstanding-bills'
      ? bills.length
      : activeTab === 'stock-summary'
      ? stock.length
      : activeTab === 'cost-centers'
      ? costCenters.length
      : activeTab === 'day-book'
      ? dayBook.length
      : activeTab === 'trial-balance'
      ? trialBalance.length
      : activeTab === 'godown-stock'
      ? godownStock.length
      : gstReports.length;

  if (isSyncing && activeCount === 0) {
    return (
      <div className="p-4 space-y-2.5" data-testid="tally-loading-skeleton" aria-busy="true">
        <div className="flex items-center justify-between text-xs text-slate-500 pb-1">
          <span>Fetching {activeModuleLabel} from {activeCompanyName}...</span>
          <span className="font-mono text-[11px]">XML :9472</span>
        </div>
        {SKELETON_ROWS.map((idx) => (
          <div
            key={idx}
            className="h-9 rounded-lg bg-slate-100 animate-pulse flex items-center justify-between px-3"
          >
            <div className="h-3 w-40 bg-slate-200 rounded" />
            <div className="h-3 w-24 bg-slate-200 rounded" />
            <div className="h-3 w-20 bg-slate-200 rounded" />
          </div>
        ))}
      </div>
    );
  }

  if (activeCount === 0) {
    return (
      <div className="py-12 px-4 text-center" data-testid="tally-empty-state">
        <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
          <Server className="w-5 h-5" />
        </div>
        <p className="text-sm font-semibold text-slate-900">
          {hasActiveFilters
            ? `No ${activeModuleLabel.toLowerCase()} match your active filters`
            : isOnline
            ? `${activeModuleLabel} ready to sync from ${activeCompanyName}`
            : `No ${activeModuleLabel.toLowerCase()} synced yet`}
        </p>
        <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
          {hasActiveFilters
            ? 'Clear search or date criteria to view all synced records in this module.'
            : `Sync directly with TallyPrime XML (${activeServerUrl.replace(/^https?:\/\//, '')}) or press Alt+R anytime.`}
        </p>
        <div className="mt-4 flex items-center justify-center gap-2">
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Clear Filters</span>
            </button>
          ) : onSyncNow ? (
            <button
              type="button"
              onClick={onSyncNow}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#115e38] hover:bg-[#0d4d2e] disabled:opacity-60 text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Sync Now</span>
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const rowCls = (idx: number, clickable = false) =>
    `transition-colors ${clickable ? 'cursor-pointer' : ''} ${
      focusedRowIndex === idx
        ? 'bg-emerald-50/70 outline outline-1 -outline-offset-1 outline-emerald-300'
        : 'hover:bg-slate-50/80'
    }`;

  if (activeTab === 'ledgers') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse" data-testid="table-ledgers">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th scope="col" className="py-2.5 px-3.5">Ledger Name</th>
              <th scope="col" className="py-2.5 px-3">Parent Group</th>
              <th scope="col" className="py-2.5 px-3">GSTIN</th>
              <th scope="col" className="py-2.5 px-3 text-right">Opening</th>
              <th scope="col" className="py-2.5 px-3 text-right">Total Debit</th>
              <th scope="col" className="py-2.5 px-3 text-right">Total Credit</th>
              <th scope="col" className="py-2.5 px-3 text-right">Closing Balance</th>
              <th scope="col" className="py-2.5 px-3 text-right">Statement</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {ledgers.map((item, idx) => (
              <tr
                key={item.id}
                onMouseEnter={() => onFocusRow(idx)}
                className={rowCls(idx, true)}
              >
                <td className="py-2.5 px-3.5 font-semibold text-slate-900">
                  <button
                    type="button"
                    onClick={() => onSelectLedger(item)}
                    className="text-left hover:text-[#115e38] focus:outline-none focus:underline cursor-pointer"
                  >
                    {item.name}
                  </button>
                </td>
                <td className="py-2.5 px-3 text-slate-600">{item.parentGroup}</td>
                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                  {item.gstin || '—'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  {formatInr(item.openingBalance)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  {formatInr(item.debitTotal)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  {formatInr(item.creditTotal)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                  <span className="text-slate-900">{formatInr(item.closingBalance)}</span>
                  <span
                    className={`ml-1.5 text-[10px] font-bold ${
                      item.balanceType === 'Dr' ? 'text-[#115e38]' : 'text-rose-700'
                    }`}
                  >
                    {item.balanceType}
                  </span>
                </td>
                <td className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => onSelectLedger(item)}
                    aria-label={`View statement for ${item.name}`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                  >
                    <span>View</span>
                    <ChevronRight className="w-3 h-3 text-slate-400" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (activeTab === 'outstanding-bills') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse" data-testid="table-outstanding-bills">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th scope="col" className="py-2.5 px-3.5">Bill Ref</th>
              <th scope="col" className="py-2.5 px-3">Party Name</th>
              <th scope="col" className="py-2.5 px-3">Type</th>
              <th scope="col" className="py-2.5 px-3">Bill Date</th>
              <th scope="col" className="py-2.5 px-3">Due Date</th>
              <th scope="col" className="py-2.5 px-3">Aging</th>
              <th scope="col" className="py-2.5 px-3 text-right">Opening</th>
              <th scope="col" className="py-2.5 px-3 text-right">Pending</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {bills.map((bill, idx) => {
              const bucket = getBillAgingBucket(bill.overdueDays);
              return (
                <tr key={bill.id} onMouseEnter={() => onFocusRow(idx)} className={rowCls(idx)}>
                  <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-900">
                    {bill.billRef}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-800">{bill.partyName}</td>
                  <td className="py-2.5 px-3 text-slate-600">
                    <span
                      className={`font-semibold ${
                        bill.billType === 'Receivable' ? 'text-[#115e38]' : 'text-rose-700'
                      }`}
                    >
                      {bill.billType}
                    </span>
                    <span className="text-slate-400"> · {bill.voucherType}</span>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 tabular-nums">
                    {bill.billDate}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 tabular-nums">
                    {bill.dueDate}
                  </td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold font-mono tabular-nums ${
                        bill.status === 'Overdue'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-emerald-50 text-[#115e38] border border-emerald-200'
                      }`}
                    >
                      {bill.status === 'Overdue' ? `${bill.overdueDays}d (${bucket})` : 'Current'}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                    {formatInr(bill.openingAmount)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {formatInr(bill.pendingAmount)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (activeTab === 'stock-summary') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse" data-testid="table-stock-summary">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th scope="col" className="py-2.5 px-3.5">Stock Item</th>
              <th scope="col" className="py-2.5 px-3">Group</th>
              <th scope="col" className="py-2.5 px-3 text-right">Opening Qty</th>
              <th scope="col" className="py-2.5 px-3 text-right">Inward</th>
              <th scope="col" className="py-2.5 px-3 text-right">Outward</th>
              <th scope="col" className="py-2.5 px-3 text-right">Closing Qty</th>
              <th scope="col" className="py-2.5 px-3 text-right">Avg Rate</th>
              <th scope="col" className="py-2.5 px-3 text-right">Closing Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {stock.map((item, idx) => (
              <tr key={item.id} onMouseEnter={() => onFocusRow(idx)} className={rowCls(idx)}>
                <td className="py-2.5 px-3.5 font-semibold text-slate-900">{item.itemName}</td>
                <td className="py-2.5 px-3 text-slate-600">{item.itemGroup}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                  {formatQty(item.openingQty)} {item.unit}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                  +{formatQty(item.inwardQty)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700">
                  -{formatQty(item.outwardQty)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {formatQty(item.closingQty)} {item.unit}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                  {formatInr(item.closingRate)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {formatInr(item.closingValue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (activeTab === 'cost-centers') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse" data-testid="table-cost-centers">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th scope="col" className="py-2.5 px-3.5">Cost Centre</th>
              <th scope="col" className="py-2.5 px-3">Group</th>
              <th scope="col" className="py-2.5 px-3">Parent</th>
              <th scope="col" className="py-2.5 px-3 text-right">Vouchers</th>
              <th scope="col" className="py-2.5 px-3 text-right">Revenue</th>
              <th scope="col" className="py-2.5 px-3 text-right">Expense</th>
              <th scope="col" className="py-2.5 px-3 text-right">Net Margin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {costCenters.map((cc, idx) => (
              <tr key={cc.id} onMouseEnter={() => onFocusRow(idx)} className={rowCls(idx)}>
                <td className="py-2.5 px-3.5 font-semibold text-slate-900">{cc.name}</td>
                <td className="py-2.5 px-3 text-slate-600">{cc.category}</td>
                <td className="py-2.5 px-3 text-slate-600">{cc.parentCenter}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  {cc.voucherCount.toLocaleString('en-IN')}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">
                  {formatInr(cc.allocatedRevenue)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700">
                  {formatInr(cc.allocatedExpense)}
                </td>
                <td
                  className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                    cc.netMargin >= 0 ? 'text-[#115e38]' : 'text-rose-700'
                  }`}
                >
                  {formatInr(cc.netMargin)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (activeTab === 'day-book') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse" data-testid="table-day-book">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th scope="col" className="py-2.5 px-3.5">Date</th>
              <th scope="col" className="py-2.5 px-3">Voucher No</th>
              <th scope="col" className="py-2.5 px-3">Voucher Type</th>
              <th scope="col" className="py-2.5 px-3">Party / Account</th>
              <th scope="col" className="py-2.5 px-3">Reference / Narration</th>
              <th scope="col" className="py-2.5 px-3 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {dayBook.map((vch, idx) => (
              <tr key={vch.id} onMouseEnter={() => onFocusRow(idx)} className={rowCls(idx)}>
                <td className="py-2.5 px-3.5 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                  {vch.date || '—'}
                </td>
                <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                  {vch.voucherNumber}
                </td>
                <td className="py-2.5 px-3 text-slate-700 font-medium whitespace-nowrap">
                  {vch.voucherType}
                  {vch.isCancelled && (
                    <span className="ml-1.5 text-[10px] font-semibold text-rose-600">(Cancelled)</span>
                  )}
                </td>
                <td className="py-2.5 px-3 font-medium text-slate-900">{vch.partyName}</td>
                <td className="py-2.5 px-3 text-slate-500 max-w-xs truncate" title={vch.narration || vch.reference || ''}>
                  {vch.reference ? `${vch.reference}${vch.narration ? ` · ${vch.narration}` : ''}` : vch.narration || '—'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                  {formatInr(vch.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (activeTab === 'trial-balance') {
    const totals = trialBalance.reduce(
      (acc, r) => ({
        ledgers: acc.ledgers + r.ledgerCount,
        openDr: acc.openDr + r.openingDebit,
        openCr: acc.openCr + r.openingCredit,
        periodDr: acc.periodDr + r.periodDebit,
        periodCr: acc.periodCr + r.periodCredit,
        closeDr: acc.closeDr + r.closingDebit,
        closeCr: acc.closeCr + r.closingCredit,
      }),
      { ledgers: 0, openDr: 0, openCr: 0, periodDr: 0, periodCr: 0, closeDr: 0, closeCr: 0 }
    );

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse" data-testid="table-trial-balance">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th scope="col" className="py-2.5 px-3.5">Account Group</th>
              <th scope="col" className="py-2.5 px-3 text-right">Ledgers</th>
              <th scope="col" className="py-2.5 px-3 text-right">Opening Dr</th>
              <th scope="col" className="py-2.5 px-3 text-right">Opening Cr</th>
              <th scope="col" className="py-2.5 px-3 text-right">Period Debit</th>
              <th scope="col" className="py-2.5 px-3 text-right">Period Credit</th>
              <th scope="col" className="py-2.5 px-3 text-right">Closing Dr</th>
              <th scope="col" className="py-2.5 px-3 text-right">Closing Cr</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {trialBalance.map((row, idx) => (
              <tr key={row.id} onMouseEnter={() => onFocusRow(idx)} className={rowCls(idx)}>
                <td className="py-2.5 px-3.5 font-semibold text-slate-900">{row.groupName}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                  {row.ledgerCount}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                  {formatInr(row.openingDebit)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                  {formatInr(row.openingCredit)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  {formatInr(row.periodDebit)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  {formatInr(row.periodCredit)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#115e38]">
                  {formatInr(row.closingDebit)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-rose-700">
                  {formatInr(row.closingCredit)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 border-t-2 border-slate-200 text-xs font-bold text-slate-900">
              <td className="py-2.5 px-3.5">Grand Total</td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums">{totals.ledgers}</td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatInr(totals.openDr)}</td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatInr(totals.openCr)}</td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatInr(totals.periodDr)}</td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatInr(totals.periodCr)}</td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#115e38]">{formatInr(totals.closeDr)}</td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700">{formatInr(totals.closeCr)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }

  if (activeTab === 'godown-stock') {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse" data-testid="table-godown-stock">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <th scope="col" className="py-2.5 px-3.5">Godown / Location</th>
              <th scope="col" className="py-2.5 px-3">Stock Item</th>
              <th scope="col" className="py-2.5 px-3">Group</th>
              <th scope="col" className="py-2.5 px-3 text-right">Closing Qty</th>
              <th scope="col" className="py-2.5 px-3 text-right">Rate</th>
              <th scope="col" className="py-2.5 px-3 text-right">Closing Value</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs">
            {godownStock.map((row, idx) => (
              <tr key={row.id} onMouseEnter={() => onFocusRow(idx)} className={rowCls(idx)}>
                <td className="py-2.5 px-3.5 font-semibold text-slate-900">{row.godownName}</td>
                <td className="py-2.5 px-3 font-medium text-slate-800">{row.itemName}</td>
                <td className="py-2.5 px-3 text-slate-600">{row.itemGroup}</td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {formatQty(row.closingQty)} {row.unit}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                  {formatInr(row.closingRate)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                  {formatInr(row.closingValue)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  // gst-reports
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse" data-testid="table-gst-reports">
        <thead>
          <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <th scope="col" className="py-2.5 px-3.5">Account / Party Name</th>
            <th scope="col" className="py-2.5 px-3">Classification</th>
            <th scope="col" className="py-2.5 px-3">GSTIN</th>
            <th scope="col" className="py-2.5 px-3">Group</th>
            <th scope="col" className="py-2.5 px-3 text-right">Debit Total</th>
            <th scope="col" className="py-2.5 px-3 text-right">Credit Total</th>
            <th scope="col" className="py-2.5 px-3 text-right">Net Balance</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-xs">
          {gstReports.map((row, idx) => (
            <tr key={row.id} onMouseEnter={() => onFocusRow(idx)} className={rowCls(idx)}>
              <td className="py-2.5 px-3.5 font-semibold text-slate-900">{row.name}</td>
              <td className="py-2.5 px-3 text-slate-700">
                <span
                  className={`font-semibold ${
                    row.category === 'Tax Ledger' ? 'text-[#115e38]' : 'text-slate-700'
                  }`}
                >
                  {row.taxHead}
                </span>
                <span className="text-slate-400"> · {row.category}</span>
              </td>
              <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                {row.gstin || '—'}
              </td>
              <td className="py-2.5 px-3 text-slate-600">{row.parentGroup}</td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                {formatInr(row.debitTotal)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                {formatInr(row.creditTotal)}
              </td>
              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                <span className="text-slate-900">{formatInr(row.netBalance)}</span>
                <span
                  className={`ml-1.5 text-[10px] font-bold ${
                    row.balanceType === 'Dr' ? 'text-[#115e38]' : 'text-rose-700'
                  }`}
                >
                  {row.balanceType}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

interface LedgerStatementDrawerProps {
  ledger: TallyLedgerItem | null;
  vouchers: TallyDayBookVoucherItem[];
  bills: TallyOutstandingBillItem[];
  onClose: () => void;
}

export const LedgerStatementDrawer: React.FC<LedgerStatementDrawerProps> = ({
  ledger,
  vouchers,
  bills,
  onClose,
}) => {
  if (!ledger) return null;

  const targetLower = ledger.name.trim().toLowerCase();
  const relatedVouchers = vouchers.filter(
    (v) => v.partyName.trim().toLowerCase() === targetLower
  );
  const relatedBills = bills.filter(
    (b) => b.partyName.trim().toLowerCase() === targetLower
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
      role="dialog"
      aria-modal="true"
      aria-label={`Ledger statement for ${ledger.name}`}
      data-testid="ledger-statement-drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <FileText className="w-3.5 h-3.5 text-[#115e38]" />
              <span>Ledger Statement</span>
              <span>·</span>
              <span>{ledger.parentGroup}</span>
            </div>
            <h2 className="mt-1 text-base font-bold text-slate-900 truncate">{ledger.name}</h2>
            {ledger.gstin && (
              <p className="mt-0.5 text-[11px] font-mono text-slate-500">GSTIN: {ledger.gstin}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ledger statement"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-200 border-b border-slate-200 bg-slate-50/70">
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">Opening</div>
            <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900">
              {formatInr(ledger.openingBalance)}
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">Dr / Cr Totals</div>
            <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-700">
              <div>Dr {formatInr(ledger.debitTotal)}</div>
              <div>Cr {formatInr(ledger.creditTotal)}</div>
            </div>
          </div>
          <div className="px-4 py-3">
            <div className="text-[11px] text-slate-500">Closing Balance</div>
            <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900">
              {formatInr(ledger.closingBalance)}{' '}
              <span className={ledger.balanceType === 'Dr' ? 'text-[#115e38]' : 'text-rose-700'}>
                {ledger.balanceType}
              </span>
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Outstanding Bills ({relatedBills.length})
              </h3>
            </div>
            {relatedBills.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 border border-slate-200 rounded-lg px-3">
                No pending bills linked to this ledger in the current snapshot.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Bill Ref</th>
                      <th className="py-2 px-3">Due</th>
                      <th className="py-2 px-3 text-right">Pending</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {relatedBills.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 px-3 font-mono font-semibold text-slate-900">
                          {b.billRef}
                        </td>
                        <td className="py-2 px-3 font-mono text-slate-600 tabular-nums">
                          {b.dueDate}
                          {b.status === 'Overdue' && (
                            <span className="ml-1.5 text-rose-700 font-semibold">
                              ({b.overdueDays}d)
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatInr(b.pendingAmount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Day Book Vouchers ({relatedVouchers.length})
              </h3>
            </div>
            {relatedVouchers.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 border border-slate-200 rounded-lg px-3">
                No vouchers recorded for this ledger in the synced period.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Voucher</th>
                      <th className="py-2 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {relatedVouchers.map((v) => (
                      <tr key={v.id}>
                        <td className="py-2 px-3 font-mono text-slate-600 tabular-nums">
                          {v.date || '—'}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-900">
                            {v.voucherType} · <span className="font-mono">{v.voucherNumber}</span>
                          </div>
                          {v.narration && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                              {v.narration}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatInr(v.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-[11px] text-slate-500">
          <span>Press Esc to close statement</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
