import React, { memo, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  FileBarChart2,
  ReceiptText,
  RefreshCw,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { InventoryLedgerSnapshot } from '../types/inventory';
import { PaymentTransaction } from '../types/payment';
import { PurchaseOrder } from '../types/purchaseOrders';
import { SaleOrder } from '../types/saleOrders';
import { VendorBillSource } from '../utils/paymentLedger';
import {
  buildExecutiveDashboardData,
  formatCleanStockQty,
  formatDashboardINR,
} from '../utils/executiveDashboard';

import { ERPUser } from '../types/erp';
import { canAccessModule } from '../utils/userManagement';

export interface ExecutiveDashboardViewProps {
  currentUser?: ERPUser | null;
  saleOrders: SaleOrder[];
  purchaseOrders: PurchaseOrder[];
  vendorBills: VendorBillSource[];
  paymentTransactions: PaymentTransaction[];
  inventorySnapshot: InventoryLedgerSnapshot;
  onNavigateScreen: (moduleId: string) => void;
  onRefreshData?: () => Promise<void> | void;
}

function getPoStatusTone(status: string): string {
  const s = (status || '').trim().toLowerCase();
  if (s === 'closed' || s === 'received' || s === 'completed' || s === 'approved') {
    return 'text-emerald-700 bg-emerald-50/90';
  }
  if (s === 'partial' || s === 'partially received') {
    return 'text-amber-700 bg-amber-50/90';
  }
  if (s === 'cancelled' || s === 'rejected') {
    return 'text-rose-700 bg-rose-50/90';
  }
  return 'text-slate-700 bg-slate-100';
}

export const ExecutiveDashboardView: React.FC<ExecutiveDashboardViewProps> = memo(
  ({
    currentUser,
    saleOrders,
    purchaseOrders,
    vendorBills,
    paymentTransactions,
    inventorySnapshot,
    onNavigateScreen,
    onRefreshData,
  }) => {
    const [isRefreshing, setIsRefreshing] = useState(false);
    const canGoTo = (moduleId: string) => (currentUser ? canAccessModule(currentUser, moduleId) : true);
    const handleSafeNavigate = (moduleId: string) => {
      if (canGoTo(moduleId)) {
        onNavigateScreen(moduleId);
      }
    };

    const dashboard = useMemo(
      () =>
        buildExecutiveDashboardData({
          saleOrders,
          purchaseOrders,
          vendorBills,
          paymentTransactions,
          inventorySnapshot,
        }),
      [saleOrders, purchaseOrders, vendorBills, paymentTransactions, inventorySnapshot]
    );

    const handleRefreshClick = async () => {
      if (!onRefreshData || isRefreshing) return;
      setIsRefreshing(true);
      try {
        await onRefreshData();
      } finally {
        setIsRefreshing(false);
      }
    };

    const {
      quickAudit,
      kpis,
      stockAlerts,
      unpaidVendorBills,
      stockByCategory,
      recentSalesInvoices,
      recentPurchaseOrders,
    } = dashboard;

    const lowStockOnlyCount = Math.max(0, stockAlerts.length - quickAudit.outOfStockCount);

    return (
      <div className="max-w-[1280px] mx-auto space-y-5">
        {/* Page Header */}
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl sm:text-[26px] font-extrabold text-slate-900 tracking-tight truncate">
            Executive Dashboard
          </h1>

          {onRefreshData && (
            <button
              type="button"
              onClick={() => void handleRefreshClick()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-emerald-700 hover:bg-emerald-50/60 hover:border-emerald-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="sm:hidden">{isRefreshing ? 'Syncing' : 'Refresh'}</span>
              <span className="hidden sm:inline">
                {isRefreshing ? 'Syncing...' : 'Refresh Data'}
              </span>
            </button>
          )}
        </div>

        {/* TODAY'S QUICK AUDIT */}
        <section
          aria-label="Today's Quick Audit"
          className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-4 h-4" />
              </div>
              <h2 className="text-[11px] sm:text-xs font-bold tracking-wider uppercase text-slate-800 truncate">
                Today&apos;s Quick Audit
              </h2>
            </div>
            <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase text-slate-400 whitespace-nowrap shrink-0">
              Snapshot as of Today
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mt-4">
            {/* Today's Sales */}
            <button
              type="button"
              onClick={() => handleSafeNavigate('sale-orders')}
              className={`group bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200/80 rounded-xl p-4 flex items-center justify-between gap-3 text-left transition-colors ${canGoTo('sale-orders') ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-bold tracking-wider uppercase text-emerald-700">
                  Today&apos;s Sales
                </div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1 truncate">
                  {formatDashboardINR(quickAudit.todaySalesAmount)}
                </div>
                <div className="text-xs font-semibold text-emerald-700 mt-1">
                  {quickAudit.todayInvoicesCount}{' '}
                  {quickAudit.todayInvoicesCount === 1 ? 'Invoice' : 'Invoices'} Posted
                </div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-emerald-100/90 text-emerald-700 flex items-center justify-center shrink-0">
                <ShoppingCart className="w-5 h-5" />
              </div>
            </button>

            {/* Pending Bills */}
            <button
              type="button"
              onClick={() => handleSafeNavigate('payment')}
              className={`group bg-amber-50/60 hover:bg-amber-50 border border-amber-300/80 rounded-xl p-4 flex items-center justify-between gap-3 text-left transition-colors ${canGoTo('payment') ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-bold tracking-wider uppercase text-amber-800">
                  Pending Bills
                </div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1 truncate">
                  {quickAudit.pendingBillsCount}{' '}
                  {quickAudit.pendingBillsCount === 1 ? 'Bill' : 'Bills'}
                </div>
                <div className="text-xs font-semibold font-mono tabular-nums text-amber-700 mt-1 truncate">
                  {formatDashboardINR(quickAudit.pendingBillsAmount)} Outstanding
                </div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-amber-100/90 text-amber-700 flex items-center justify-center shrink-0">
                <ReceiptText className="w-5 h-5" />
              </div>
            </button>

            {/* Low Stock Alert */}
            <button
              type="button"
              onClick={() => handleSafeNavigate('inventory')}
              className={`group bg-rose-50/70 hover:bg-rose-50 border border-rose-200/80 rounded-xl p-4 flex items-center justify-between gap-3 text-left transition-colors ${canGoTo('inventory') ? 'cursor-pointer' : 'cursor-default'}`}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-bold tracking-wider uppercase text-rose-700">
                  Low Stock Alert
                </div>
                <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1 truncate">
                  {quickAudit.lowStockCount}{' '}
                  {quickAudit.lowStockCount === 1 ? 'SKU' : 'SKUs'} Low
                </div>
                <div className="text-xs font-semibold text-rose-700 mt-1 truncate">
                  {quickAudit.lowStockCount > 0
                    ? 'Requires immediate restock'
                    : 'All stock levels healthy'}
                </div>
              </div>
              <div className="w-11 h-11 rounded-xl bg-rose-100/90 text-rose-600 flex items-center justify-center shrink-0">
                <Boxes className="w-5 h-5" />
              </div>
            </button>
          </div>
        </section>

        {/* 5 FINANCIAL KPI CARDS */}
        <section
          aria-label="Key Financial Metrics"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
          {/* Total Sales */}
            <button
              type="button"
              onClick={() => handleSafeNavigate('sale-orders')}
              className={`bg-white border border-slate-200/90 hover:border-slate-300 rounded-2xl p-4 sm:p-5 text-left transition-colors shadow-2xs ${canGoTo('sale-orders') ? 'cursor-pointer' : 'cursor-default'}`}
            >
            <div className="flex items-start justify-between gap-3">
              <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
                Total Sales
              </span>
              <div className="w-8 h-8 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-3 truncate">
              {formatDashboardINR(kpis.totalSales)}
            </div>
            <div className="text-xs text-slate-400 font-medium mt-1">Accumulated revenue</div>
          </button>

          {/* Total Purchases */}
          <button
            type="button"
            onClick={() => handleSafeNavigate('purchase-receiving')}
            className={`bg-white border border-slate-200/90 hover:border-slate-300 rounded-2xl p-4 sm:p-5 text-left transition-colors shadow-2xs ${canGoTo('purchase-receiving') ? 'cursor-pointer' : 'cursor-default'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
                Total Purchases
              </span>
              <div className="w-8 h-8 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <TrendingDown className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-3 truncate">
              {formatDashboardINR(kpis.totalPurchases)}
            </div>
            <div className="text-xs text-slate-400 font-medium mt-1">Billed vendor cost</div>
          </button>

          {/* Stock Valuation */}
          <button
            type="button"
            onClick={() => handleSafeNavigate('inventory')}
            className={`bg-white border border-slate-200/90 hover:border-slate-300 rounded-2xl p-4 sm:p-5 text-left transition-colors shadow-2xs ${canGoTo('inventory') ? 'cursor-pointer' : 'cursor-default'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
                Stock Valuation
              </span>
              <div className="w-8 h-8 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Boxes className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-3 truncate">
              {formatDashboardINR(kpis.stockValuation)}
            </div>
            <div className="text-xs text-slate-400 font-medium mt-1">
              {kpis.skusInInventory} {kpis.skusInInventory === 1 ? 'SKU' : 'SKUs'} in inventory
            </div>
          </button>

          {/* Receivables */}
          <button
            type="button"
            onClick={() => handleSafeNavigate('payment')}
            className={`bg-white border border-slate-200/90 hover:border-slate-300 rounded-2xl p-4 sm:p-5 text-left transition-colors shadow-2xs ${canGoTo('payment') ? 'cursor-pointer' : 'cursor-default'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
                Receivables
              </span>
              <div className="w-8 h-8 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-3 truncate">
              {formatDashboardINR(kpis.receivables)}
            </div>
            <div className="text-xs text-slate-400 font-medium mt-1">Due from customers</div>
          </button>

          {/* Payables */}
          <button
            type="button"
            onClick={() => handleSafeNavigate('payment')}
            className={`bg-white border border-slate-200/90 hover:border-slate-300 rounded-2xl p-4 sm:p-5 text-left transition-colors shadow-2xs ${canGoTo('payment') ? 'cursor-pointer' : 'cursor-default'}`}
          >
            <div className="flex items-start justify-between gap-3">
              <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500">
                Payables
              </span>
              <div className="w-8 h-8 rounded-full bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-3 truncate">
              {formatDashboardINR(kpis.payables)}
            </div>
            <div className="text-xs text-slate-400 font-medium mt-1">Due to vendors</div>
          </button>
        </section>

        {/* STOCK ALERTS (DARK SLATE PANEL) */}
        <section
          aria-label="Stock Alerts"
          className="bg-[#0d1424] text-white rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-sm"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="text-xs font-bold tracking-wider uppercase text-white truncate">
                Stock Alerts ({stockAlerts.length})
              </h2>
            </div>
            {canGoTo('inventory') && (
              <button
                type="button"
                onClick={() => handleSafeNavigate('inventory')}
                className="text-xs font-semibold text-indigo-300 hover:text-indigo-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Manage
              </button>
            )}
          </div>

          {stockAlerts.length > 0 ? (
            <div className="mt-4 space-y-2.5 max-h-[320px] overflow-y-auto pr-1 custom-scrollbar">
              {stockAlerts.map((item) => (
                <div
                  key={item.itemId || item.code}
                  className="bg-[#141e33] border border-slate-800/90 rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {item.itemName}
                    </div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                      Min level: {formatCleanStockQty(item.reorderLevel)} {item.uom}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-sm font-bold font-mono tabular-nums whitespace-nowrap ${
                        item.isOutOfStock ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    >
                      {item.formattedQty} {item.uom}
                    </div>
                    <div
                      className={`text-[10px] font-bold tracking-wider uppercase mt-0.5 ${
                        item.isOutOfStock ? 'text-rose-300' : 'text-amber-300/90'
                      }`}
                    >
                      {item.isOutOfStock ? 'Out of Stock' : 'Restock'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-xl bg-[#141e33] border border-slate-800/80 px-4 py-5 text-center text-xs text-slate-300">
              All {kpis.skusInInventory} tracked SKUs are above minimum reorder levels.
            </div>
          )}

          <div className="mt-3.5 pt-3 border-t border-slate-800/90 flex items-center justify-between gap-3 text-xs text-slate-400">
            <span>
              {quickAudit.outOfStockCount} out of stock · {lowStockOnlyCount} at or below reorder
              level
            </span>
          </div>
        </section>

        {/* UNPAID VENDOR BILLS */}
        <section
          aria-label="Unpaid Vendor Bills"
          className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-2xs"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ReceiptText className="w-4 h-4 text-slate-700 shrink-0" />
              <h2 className="text-xs font-bold tracking-wider uppercase text-slate-800 truncate">
                Unpaid Vendor Bills ({unpaidVendorBills.length})
              </h2>
            </div>
            {canGoTo('payment') && (
              <button
                type="button"
                onClick={() => handleSafeNavigate('payment')}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                View Bills
              </button>
            )}
          </div>

          {unpaidVendorBills.length > 0 ? (
            <div className="mt-4 space-y-2.5 max-h-[280px] overflow-y-auto pr-0.5">
              {unpaidVendorBills.map((bill) => (
                <div
                  key={bill.id}
                  className="bg-rose-50/75 border border-rose-100 rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold font-mono text-slate-900 truncate">
                      {bill.billNumber}
                    </div>
                    <div className="text-xs font-semibold text-slate-500 uppercase truncate mt-0.5">
                      {bill.vendorName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {formatDashboardINR(bill.balanceDue)}
                    </div>
                    <div className="text-[11px] font-bold tracking-wide text-rose-600 uppercase mt-0.5 whitespace-nowrap">
                      {bill.isOverdue ? 'OVERDUE' : 'DATED'}: {bill.formattedDate}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-xl bg-slate-50 border border-slate-100 px-4 py-5 text-center text-xs text-slate-500">
              No unpaid vendor bills pending settlement.
            </div>
          )}
        </section>

        {/* STOCK BY CATEGORY (INDIGO VALUATION CARD) */}
        <section
          aria-label="Stock by Group"
          className="bg-gradient-to-br from-[#4f46e5] via-[#483fd9] to-[#4338ca] text-white rounded-2xl p-4 sm:p-5 shadow-sm"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <FileBarChart2 className="w-4 h-4 text-indigo-200 shrink-0" />
              <h2 className="text-xs font-bold tracking-wider uppercase text-white truncate">
                Stock by Group
              </h2>
            </div>
            <span className="text-[11px] font-bold tracking-wider uppercase text-indigo-100/90 whitespace-nowrap">
              Valuation
            </span>
          </div>

          {stockByCategory.categories.length > 0 ? (
            <div className="mt-4 space-y-3.5">
              {stockByCategory.categories.map((cat) => (
                <div key={cat.category}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-white truncate">{cat.category}</span>
                    <span className="text-xs font-bold font-mono tabular-nums text-indigo-100 whitespace-nowrap">
                      {cat.percentage}%
                    </span>
                  </div>
                  <div
                    className="h-2 w-full rounded-full bg-white/20 overflow-hidden mt-1.5"
                    role="progressbar"
                    aria-label={`${cat.category} stock valuation share`}
                    aria-valuenow={cat.percentage}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div
                      className="h-full rounded-full bg-white transition-all duration-300"
                      style={{ width: `${cat.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-4 rounded-xl bg-white/10 px-4 py-5 text-center text-xs text-indigo-100">
              No grouped inventory valuation data yet.
            </div>
          )}

          <div className="mt-5 pt-3.5 border-t border-white/15 flex items-center justify-between gap-3">
            <span className="text-xs font-semibold tracking-wider uppercase text-indigo-200">
              Total Value:
            </span>
            <span className="text-sm font-bold font-mono tabular-nums text-white whitespace-nowrap">
              {formatDashboardINR(stockByCategory.totalValue)}
            </span>
          </div>
        </section>

        {/* RECENT SALES INVOICES */}
        <section
          aria-label="Recent Sales Invoices"
          className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs"
        >
          <div className="px-4 sm:px-5 py-4 flex items-center justify-between gap-3 border-b border-slate-100">
            <div className="flex items-center gap-2 min-w-0">
              <ShoppingCart className="w-4 h-4 text-emerald-600 shrink-0" />
              <h2 className="text-xs font-bold tracking-wider uppercase text-slate-800 truncate">
                Recent Sales Invoices
              </h2>
            </div>
            {canGoTo('sale-orders') && (
              <button
                type="button"
                onClick={() => handleSafeNavigate('sale-orders')}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                All Invoices
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[520px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60">
                  <th className="py-2.5 px-4 sm:px-5 text-[11px] font-bold tracking-wider uppercase text-slate-400">
                    Inv No
                  </th>
                  <th className="py-2.5 px-4 sm:px-5 text-[11px] font-bold tracking-wider uppercase text-slate-400">
                    Customer
                  </th>
                  <th className="py-2.5 px-4 sm:px-5 text-[11px] font-bold tracking-wider uppercase text-slate-400">
                    Date
                  </th>
                  <th className="py-2.5 px-4 sm:px-5 text-[11px] font-bold tracking-wider uppercase text-slate-400 text-right">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-[13px]">
                {recentSalesInvoices.length > 0 ? (
                  recentSalesInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 sm:px-5 font-mono font-bold text-indigo-600 whitespace-nowrap">
                        {inv.invNo}
                      </td>
                      <td className="py-3 px-4 sm:px-5 font-medium text-slate-800 whitespace-nowrap">
                        {inv.customerName}
                      </td>
                      <td className="py-3 px-4 sm:px-5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {inv.formattedDate}
                      </td>
                      <td className="py-3 px-4 sm:px-5 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatDashboardINR(inv.amount)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="py-8 px-5 text-center text-xs text-slate-400">
                      No sales invoices recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* RECENT PURCHASE ORDERS */}
        <section
          aria-label="Recent Purchase Orders"
          className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs"
        >
          <div className="px-4 sm:px-5 py-4 flex items-center justify-between gap-3 border-b border-slate-100">
            <div className="flex items-center gap-2 min-w-0">
              <ClipboardList className="w-4 h-4 text-indigo-600 shrink-0" />
              <h2 className="text-xs font-bold tracking-wider uppercase text-slate-800 truncate">
                Recent Purchase Orders
              </h2>
            </div>
            {canGoTo('purchase-orders') && (
              <button
                type="button"
                onClick={() => handleSafeNavigate('purchase-orders')}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                All POs
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[520px]">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/60">
                  <th className="py-2.5 px-4 sm:px-5 text-[11px] font-bold tracking-wider uppercase text-slate-400">
                    PO No
                  </th>
                  <th className="py-2.5 px-4 sm:px-5 text-[11px] font-bold tracking-wider uppercase text-slate-400">
                    Vendor
                  </th>
                  <th className="py-2.5 px-4 sm:px-5 text-[11px] font-bold tracking-wider uppercase text-slate-400">
                    Status
                  </th>
                  <th className="py-2.5 px-4 sm:px-5 text-[11px] font-bold tracking-wider uppercase text-slate-400 text-right">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-[13px]">
                {recentPurchaseOrders.length > 0 ? (
                  recentPurchaseOrders.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 sm:px-5 font-mono font-bold text-indigo-600 whitespace-nowrap">
                        {po.poNumber}
                      </td>
                      <td className="py-3 px-4 sm:px-5 font-medium text-slate-800 uppercase whitespace-nowrap">
                        {po.vendorName}
                      </td>
                      <td className="py-3 px-4 sm:px-5 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold tracking-wider uppercase ${getPoStatusTone(
                            po.status
                          )}`}
                        >
                          {po.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 sm:px-5 text-right font-mono font-bold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatDashboardINR(po.amount)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="py-8 px-5 text-center text-xs text-slate-400">
                      No purchase orders created yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    );
  }
);

ExecutiveDashboardView.displayName = 'ExecutiveDashboardView';
