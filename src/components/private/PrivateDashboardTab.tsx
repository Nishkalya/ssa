import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ShoppingCart,
  ReceiptText,
  Wallet,
  TrendingUp,
  TrendingDown,
  Boxes,
  PackagePlus,
  UserPlus,
  Truck,
  ArrowRight,
  FileText,
  Printer,
  Download,
  Sparkles,
} from 'lucide-react';
import {
  PrivateDashboardMetrics,
  PrivateInvoice,
  PrivateModuleTab,
  PrivateWorkspaceState,
} from '../../types/privateCashInventory';
import { formatInr } from '../../utils/privateCashInventory';

interface PrivateDashboardTabProps {
  state: PrivateWorkspaceState;
  metrics: PrivateDashboardMetrics;
  canMutate: boolean;
  canDownload?: boolean;
  canPrint?: boolean;
  onNavigateTab: (tab: PrivateModuleTab) => void;
  onQuickCashAction: (type: 'CASH_IN' | 'CASH_OUT') => void;
  onOpenMasterSubTab: (subTab: 'items' | 'customers' | 'suppliers') => void;
  onPreviewInvoice: (invoice: PrivateInvoice, mode: 'INVOICE' | 'CHALLAN') => void;
  onDownloadInvoicePdf: (invoice: PrivateInvoice, mode: 'INVOICE' | 'CHALLAN') => void;
}

export const PrivateDashboardTab: React.FC<PrivateDashboardTabProps> = ({
  state,
  metrics,
  canMutate,
  canDownload = true,
  canPrint = true,
  onNavigateTab,
  onQuickCashAction,
  onOpenMasterSubTab,
  onPreviewInvoice,
  onDownloadInvoicePdf,
}) => {
  const sym = state.settings.currencySymbol || '₹';
  const recentCash = state.cashBook.slice(0, 6);
  const recentInvoices = state.invoices.slice(0, 6);

  return (
    <div className="space-y-6">
      {/* 1. FOUR QUICK ACTION CARDS */}
      <section aria-label="Quick Actions" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* Card 1: CASH IN (Green) */}
        <button
          type="button"
          onClick={() => onQuickCashAction('CASH_IN')}
          disabled={!canMutate}
          className="group text-left rounded-xl border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-50 hover:border-emerald-400 p-4 transition-all shadow-2xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="w-10 h-10 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
              <ArrowDownLeft className="w-5 h-5" />
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-white/90 border border-emerald-200 px-2 py-0.5 rounded-full">
              Quick Entry
            </span>
          </div>
          <div className="mt-3.5">
            <div className="text-sm font-bold tracking-wide text-emerald-950 uppercase">CASH IN</div>
            <div className="text-xs text-emerald-800/85 mt-0.5 font-medium">
              Add Cash / UPI Receipt
            </div>
          </div>
        </button>

        {/* Card 2: CASH OUT (Red / Pink) */}
        <button
          type="button"
          onClick={() => onQuickCashAction('CASH_OUT')}
          disabled={!canMutate}
          className="group text-left rounded-xl border border-rose-200 bg-rose-50/75 hover:bg-rose-50 hover:border-rose-400 p-4 transition-all shadow-2xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="w-10 h-10 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
              <ArrowUpRight className="w-5 h-5" />
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-white/90 border border-rose-200 px-2 py-0.5 rounded-full">
              Quick Entry
            </span>
          </div>
          <div className="mt-3.5">
            <div className="text-sm font-bold tracking-wide text-rose-950 uppercase">CASH OUT</div>
            <div className="text-xs text-rose-800/85 mt-0.5 font-medium">
              Add Expense / Payout
            </div>
          </div>
        </button>

        {/* Card 3: PURCHASE (Orange) */}
        <button
          type="button"
          onClick={() => onNavigateTab('purchase')}
          className="group text-left rounded-xl border border-orange-200 bg-orange-50/75 hover:bg-orange-50 hover:border-orange-400 p-4 transition-all shadow-2xs cursor-pointer"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="w-10 h-10 rounded-lg bg-orange-500 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
              <ShoppingCart className="w-5 h-5" />
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-700 bg-white/90 border border-orange-200 px-2 py-0.5 rounded-full">
              Inward Stock
            </span>
          </div>
          <div className="mt-3.5">
            <div className="text-sm font-bold tracking-wide text-orange-950 uppercase">PURCHASE</div>
            <div className="text-xs text-orange-800/85 mt-0.5 font-medium">
              Buy Stock from Supplier
            </div>
          </div>
        </button>

        {/* Card 4: SALE (Blue) */}
        <button
          type="button"
          onClick={() => onNavigateTab('sale')}
          className="group text-left rounded-xl border border-blue-200 bg-blue-50/75 hover:bg-blue-50 hover:border-blue-400 p-4 transition-all shadow-2xs cursor-pointer"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
              <ReceiptText className="w-5 h-5" />
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 bg-white/90 border border-blue-200 px-2 py-0.5 rounded-full">
              Challan &amp; Bill
            </span>
          </div>
          <div className="mt-3.5">
            <div className="text-sm font-bold tracking-wide text-blue-950 uppercase">SALE</div>
            <div className="text-xs text-blue-800/85 mt-0.5 font-medium">
              New Sale &amp; Non-GST Bill
            </div>
          </div>
        </button>
      </section>

      {/* 2. SIX DASHBOARD STATISTICS */}
      <section aria-label="Dashboard Statistics" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Stat 1: TOTAL CASH IN */}
        <div
          data-testid="private-stat-cash-in"
          className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
              TOTAL CASH IN
            </div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
              {formatInr(metrics.totalCashIn, sym)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Actual Cash / UPI / Bank received
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
        </div>

        {/* Stat 2: TOTAL CASH OUT */}
        <div
          data-testid="private-stat-cash-out"
          className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
              TOTAL CASH OUT
            </div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
              {formatInr(metrics.totalCashOut, sym)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Expenses &amp; supplier cash payouts
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center shrink-0">
            <TrendingDown className="w-4 h-4" />
          </div>
        </div>

        {/* Stat 3: CURRENT CASH BALANCE */}
        <div
          data-testid="private-stat-cash-balance"
          className="bg-white rounded-xl border border-emerald-300/80 ring-1 ring-emerald-500/10 p-4 shadow-2xs flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#115e38]">
              CURRENT CASH BALANCE
            </div>
            <div
              className={`text-2xl font-bold font-mono mt-1.5 tabular-nums ${
                metrics.currentCashBalance < 0 ? 'text-rose-700' : 'text-[#115e38]'
              }`}
            >
              {formatInr(metrics.currentCashBalance, sym)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Opening {formatInr(metrics.openingCashBalance, sym)} + In - Out
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#115e38] text-white flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
        </div>

        {/* Stat 4: TOTAL PURCHASE */}
        <div
          data-testid="private-stat-purchase"
          className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-orange-700">
              TOTAL PURCHASE
            </div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
              {formatInr(metrics.totalPurchase, sym)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {state.purchases.length} bill{state.purchases.length === 1 ? '' : 's'} · Supplier due{' '}
              <span className="font-semibold text-orange-700">
                {formatInr(metrics.supplierOutstandingTotal, sym)}
              </span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-orange-50 border border-orange-200 text-orange-600 flex items-center justify-center shrink-0">
            <ShoppingCart className="w-4 h-4" />
          </div>
        </div>

        {/* Stat 5: TOTAL SALE */}
        <div
          data-testid="private-stat-sale"
          className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
              TOTAL SALE
            </div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
              {formatInr(metrics.totalSale, sym)}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {state.sales.length} challan{state.sales.length === 1 ? '' : 's'} · Customer due{' '}
              <span className="font-semibold text-blue-700">
                {formatInr(metrics.customerOutstandingTotal, sym)}
              </span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center shrink-0">
            <ReceiptText className="w-4 h-4" />
          </div>
        </div>

        {/* Stat 6: AVAILABLE STOCK */}
        <div
          data-testid="private-stat-stock"
          className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex items-start justify-between gap-3"
        >
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              AVAILABLE STOCK
            </div>
            <div className="text-2xl font-bold font-mono text-slate-900 mt-1.5 tabular-nums">
              {metrics.availableStockUnits.toLocaleString('en-IN')}{' '}
              <span className="text-sm font-sans font-semibold text-slate-500">units</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              {state.items.length} item{state.items.length === 1 ? '' : 's'} · Stock Value{' '}
              <span className="font-semibold text-slate-700">
                {formatInr(metrics.availableStockValue, sym)}
              </span>
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
            <Boxes className="w-4 h-4" />
          </div>
        </div>
      </section>

      {/* 3. QUICK START SECTION: ADD YOUR PRIVATE MASTERS */}
      <section
        aria-label="Add Your Private Masters"
        className="bg-white rounded-xl border border-slate-200 p-5 shadow-2xs"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200 text-[#115e38] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900">Add Your Private Masters</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Manually create independent Private Items, Customers, and Suppliers. Records here are
                100% isolated from Main ERP Masters.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenMasterSubTab('items')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-800 hover:border-[#115e38] hover:text-[#115e38] hover:bg-emerald-50/40 transition-colors cursor-pointer"
            >
              <PackagePlus className="w-3.5 h-3.5 text-[#115e38]" />
              <span>Private Items</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                {state.items.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenMasterSubTab('customers')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-800 hover:border-blue-500 hover:text-blue-700 hover:bg-blue-50/40 transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 text-blue-600" />
              <span>Private Customers</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                {state.customers.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenMasterSubTab('suppliers')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white border border-slate-300 text-slate-800 hover:border-orange-500 hover:text-orange-700 hover:bg-orange-50/40 transition-colors cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5 text-orange-600" />
              <span>Private Suppliers</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
                {state.suppliers.length}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* 4. BOTTOM SECTIONS: RECENT CASH BOOK ENTRIES & RECENT NON-GST INVOICES */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Recent Cash Book Entries */}
        <section
          aria-label="Recent Cash Book Entries"
          className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent Cash Book Entries</h2>
              <p className="text-[11px] text-slate-500">Latest actual Cash / UPI / Bank inflows &amp; payouts</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('cash-book')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#115e38] hover:underline cursor-pointer"
            >
              <span>View Cash Book</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {recentCash.length > 0 ? (
              recentCash.map((entry) => {
                const isIn = entry.entryType === 'CASH_IN';
                return (
                  <div
                    key={entry.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isIn
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {isIn ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">
                          {entry.partyName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {entry.entryDate} · {entry.paymentMode}
                          {entry.category ? ` · ${entry.category}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-bold font-mono tabular-nums ${
                          isIn ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isIn ? '+' : '-'}
                        {formatInr(entry.amount, sym)}
                      </div>
                      <div className="text-[10px] font-medium text-slate-400">
                        {isIn ? 'Cash In' : 'Cash Out'}
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="px-5 py-10 text-center">
                <Wallet className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                <div className="text-xs font-semibold text-slate-700">No cash entries recorded yet</div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Use Cash In or Cash Out above to log your first private cash transaction.
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Recent Non-GST Invoices */}
        <section
          aria-label="Recent Non-GST Invoices"
          className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Recent Non-GST Invoices</h2>
              <p className="text-[11px] text-slate-500">Latest private challans &amp; non-GST bills</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('invoices')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#115e38] hover:underline cursor-pointer"
            >
              <span>View All Invoices</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {recentInvoices.length > 0 ? (
              recentInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold font-mono text-slate-900">
                        {inv.invoiceNumber}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                        {inv.challanNumber}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border ${
                          inv.status === 'Paid'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : inv.status === 'Partial'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {inv.customerName} · {inv.invoiceDate}
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      <div className="text-xs font-bold font-mono text-slate-900 tabular-nums">
                        {formatInr(inv.totalAmount, sym)}
                      </div>
                      {inv.pendingAmount > 0 && (
                        <div className="text-[10px] font-mono text-rose-600">
                          Due {formatInr(inv.pendingAmount, sym)}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {canPrint && (
                        <button
                          type="button"
                          onClick={() => onPreviewInvoice(inv, 'INVOICE')}
                          aria-label={`View or print ${inv.invoiceNumber}`}
                          className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canDownload && (
                        <button
                          type="button"
                          onClick={() => onDownloadInvoicePdf(inv, 'INVOICE')}
                          aria-label={`Download PDF for ${inv.invoiceNumber}`}
                          className="p-1.5 rounded-md border border-slate-200 text-[#115e38] hover:bg-emerald-50 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="px-5 py-10 text-center">
                <FileText className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                <div className="text-xs font-semibold text-slate-700">No non-GST invoices yet</div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Create a Private Sale &amp; Kaccha Challan to generate your first independent invoice.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
