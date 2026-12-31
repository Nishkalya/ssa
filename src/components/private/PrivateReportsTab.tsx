import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  ArrowDownLeft,
  ArrowUpRight,
  ShoppingCart,
  ReceiptText,
  Boxes,
  Users,
  Truck,
  Clock,
  Wallet,
  TrendingUp,
  X,
} from 'lucide-react';
import { PrivateReportKey, PrivateWorkspaceState } from '../../types/privateCashInventory';
import {
  buildExcelSpreadsheetXml,
  computeCustomerOutstandings,
  computePrivateInventoryRows,
  computeProfitSummary,
  computeSupplierOutstandings,
  downloadExcelXml,
  formatInr,
  getPrivateTodayIso,
  isDateInRange,
  roundMoney,
} from '../../utils/privateCashInventory';

interface PrivateReportsTabProps {
  state: PrivateWorkspaceState;
  canDownload?: boolean;
  onNotify: (type: 'success' | 'warning' | 'info', message: string) => void;
}

interface ReportDef {
  key: PrivateReportKey;
  number: number;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const REPORT_DEFS: ReportDef[] = [
  {
    key: 'cash-in',
    number: 1,
    label: 'Cash In Report',
    shortLabel: '1. Cash In',
    description: 'All actual Cash / UPI / Bank inflows from sales, collections, and manual receipts',
    icon: ArrowDownLeft,
  },
  {
    key: 'cash-out',
    number: 2,
    label: 'Cash Out Report',
    shortLabel: '2. Cash Out',
    description: 'All actual Cash / UPI / Bank outflows across expenses and supplier payouts',
    icon: ArrowUpRight,
  },
  {
    key: 'purchase',
    number: 3,
    label: 'Purchase Report',
    shortLabel: '3. Purchase',
    description: 'Private supplier purchase bills, paid amounts, and pending supplier payables',
    icon: ShoppingCart,
  },
  {
    key: 'sales',
    number: 4,
    label: 'Sales Report',
    shortLabel: '4. Sales',
    description: 'Private sales & Kaccha Challan billing totals with received vs pending credit',
    icon: ReceiptText,
  },
  {
    key: 'inventory',
    number: 5,
    label: 'Inventory Report',
    shortLabel: '5. Inventory',
    description: 'Exact Private Stock Valuation (Opening + Purchased - Sold = Available Stock)',
    icon: Boxes,
  },
  {
    key: 'customer-outstanding',
    number: 6,
    label: 'Customer Outstanding',
    shortLabel: '6. Customer Due',
    description: 'Receivables ledger across all Private Customers including opening balance + unpaid bills',
    icon: Users,
  },
  {
    key: 'supplier-outstanding',
    number: 7,
    label: 'Supplier Outstanding',
    shortLabel: '7. Supplier Due',
    description: 'Payables ledger across all Private Suppliers including opening balance + unpaid purchases',
    icon: Truck,
  },
  {
    key: 'pending-payment',
    number: 8,
    label: 'Pending Payment Report',
    shortLabel: '8. Pending Bills',
    description: 'Document-wise unpaid Private Customer Invoices & unpaid Private Supplier Purchase Bills',
    icon: Clock,
  },
  {
    key: 'expense',
    number: 9,
    label: 'Expense Report',
    shortLabel: '9. Expenses',
    description: 'Group-wise operating expenses and cash payouts recorded in Private Expenses',
    icon: Wallet,
  },
  {
    key: 'profit-summary',
    number: 10,
    label: 'Profit Summary',
    shortLabel: '10. Profit Summary',
    description: 'Trading revenue, estimated COGS, gross profit, operating expenses, and net cashflow',
    icon: TrendingUp,
  },
];

export const PrivateReportsTab: React.FC<PrivateReportsTabProps> = ({
  state,
  canDownload = true,
  onNotify,
}) => {
  const sym = state.settings.currencySymbol || '₹';
  const [activeReport, setActiveReport] = useState<PrivateReportKey>('cash-in');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const currentDef = REPORT_DEFS.find((r) => r.key === activeReport) || REPORT_DEFS[0];

  // Derived datasets
  const cashInRows = useMemo(
    () =>
      state.cashBook.filter(
        (c) => c.entryType === 'CASH_IN' && isDateInRange(c.entryDate, fromDate, toDate)
      ),
    [state.cashBook, fromDate, toDate]
  );

  const cashOutRows = useMemo(
    () =>
      state.cashBook.filter(
        (c) => c.entryType === 'CASH_OUT' && isDateInRange(c.entryDate, fromDate, toDate)
      ),
    [state.cashBook, fromDate, toDate]
  );

  const purchaseRows = useMemo(
    () => state.purchases.filter((p) => isDateInRange(p.purchaseDate, fromDate, toDate)),
    [state.purchases, fromDate, toDate]
  );

  const salesRows = useMemo(
    () => state.sales.filter((s) => isDateInRange(s.saleDate, fromDate, toDate)),
    [state.sales, fromDate, toDate]
  );

  const inventoryRows = useMemo(() => computePrivateInventoryRows(state), [state]);
  const customerOutstandingRows = useMemo(() => computeCustomerOutstandings(state), [state]);
  const supplierOutstandingRows = useMemo(() => computeSupplierOutstandings(state), [state]);

  const pendingPaymentRows = useMemo(() => {
    const custPending = state.invoices
      .filter((i) => i.pendingAmount > 0 && isDateInRange(i.invoiceDate, fromDate, toDate))
      .map((i) => ({
        id: `cust-${i.id}`,
        side: 'Receivable (Customer)' as const,
        docNo: i.invoiceNumber,
        refNo: i.challanNumber,
        date: i.invoiceDate,
        partyName: i.customerName,
        total: i.totalAmount,
        settled: i.paidAmount,
        pending: i.pendingAmount,
      }));

    const supPending = state.purchases
      .filter((p) => p.pendingAmount > 0 && isDateInRange(p.purchaseDate, fromDate, toDate))
      .map((p) => ({
        id: `sup-${p.id}`,
        side: 'Payable (Supplier)' as const,
        docNo: p.purchaseNumber,
        refNo: p.invoiceNumber,
        date: p.purchaseDate,
        partyName: p.supplierName,
        total: p.totalAmount,
        settled: p.paidAmount,
        pending: p.pendingAmount,
      }));

    return [...custPending, ...supPending].sort((a, b) => b.date.localeCompare(a.date));
  }, [state.invoices, state.purchases, fromDate, toDate]);

  const expenseRows = useMemo(
    () => state.expenses.filter((e) => isDateInRange(e.expenseDate, fromDate, toDate)),
    [state.expenses, fromDate, toDate]
  );

  const profitSummary = useMemo(
    () => computeProfitSummary(state, fromDate, toDate),
    [state, fromDate, toDate]
  );

  const handleExportExcel = () => {
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];

    switch (activeReport) {
      case 'cash-in':
        headers = ['Date', 'Received From', 'Group', 'Mode', 'Reference', 'Description', 'Amount'];
        rows = cashInRows.map((c) => [
          c.entryDate,
          c.partyName,
          c.category,
          c.paymentMode,
          c.referenceNumber,
          c.description,
          roundMoney(c.amount),
        ]);
        break;
      case 'cash-out':
        headers = ['Date', 'Paid To', 'Group', 'Mode', 'Reference', 'Description', 'Amount'];
        rows = cashOutRows.map((c) => [
          c.entryDate,
          c.partyName,
          c.category,
          c.paymentMode,
          c.referenceNumber,
          c.description,
          roundMoney(c.amount),
        ]);
        break;
      case 'purchase':
        headers = [
          'Purchase No',
          'Invoice No',
          'Date',
          'Supplier',
          'Mode',
          'Total Amount',
          'Paid Amount',
          'Pending Amount',
        ];
        rows = purchaseRows.map((p) => [
          p.purchaseNumber,
          p.invoiceNumber,
          p.purchaseDate,
          p.supplierName,
          p.paymentMode,
          roundMoney(p.totalAmount),
          roundMoney(p.paidAmount),
          roundMoney(p.pendingAmount),
        ]);
        break;
      case 'sales':
        headers = [
          'Challan No',
          'Invoice No',
          'Date',
          'Customer',
          'Mode',
          'Total Amount',
          'Received Amount',
          'Pending Amount',
        ];
        rows = salesRows.map((s) => [
          s.challanNumber,
          s.invoiceNumber,
          s.saleDate,
          s.customerName,
          s.paymentMode,
          roundMoney(s.totalAmount),
          roundMoney(s.receivedAmount),
          roundMoney(s.pendingAmount),
        ]);
        break;
      case 'inventory':
        headers = [
          'Item Code',
          'Item Name',
          'Group',
          'Unit',
          'Opening Stock',
          'Purchased Qty',
          'Sold Qty',
          'Available Qty',
          'Purchase Rate',
          'Stock Value',
        ];
        rows = inventoryRows.map((r) => [
          r.itemCode,
          r.itemName,
          r.category,
          r.unit,
          r.openingStock,
          r.purchasedQty,
          r.soldQty,
          r.availableQty,
          r.purchaseRate,
          r.stockValue,
        ]);
        break;
      case 'customer-outstanding':
        headers = [
          'Customer Name',
          'Mobile',
          'Invoices',
          'Opening Balance',
          'Total Billed',
          'Total Received',
          'Pending Receivable',
        ];
        rows = customerOutstandingRows.map((r) => [
          r.partyName,
          r.mobileNumber,
          r.docCount,
          r.openingBalance,
          r.totalBilled,
          r.totalSettled,
          r.pendingAmount,
        ]);
        break;
      case 'supplier-outstanding':
        headers = [
          'Supplier Name',
          'Mobile',
          'Bills',
          'Opening Balance',
          'Total Purchased',
          'Total Paid',
          'Pending Payable',
        ];
        rows = supplierOutstandingRows.map((r) => [
          r.partyName,
          r.mobileNumber,
          r.docCount,
          r.openingBalance,
          r.totalBilled,
          r.totalSettled,
          r.pendingAmount,
        ]);
        break;
      case 'pending-payment':
        headers = ['Type', 'Doc No', 'Ref No', 'Date', 'Party', 'Total', 'Settled', 'Pending Balance'];
        rows = pendingPaymentRows.map((r) => [
          r.side,
          r.docNo,
          r.refNo,
          r.date,
          r.partyName,
          roundMoney(r.total),
          roundMoney(r.settled),
          roundMoney(r.pending),
        ]);
        break;
      case 'expense':
        headers = ['Date', 'Paid To', 'Group', 'Mode', 'Reference', 'Description', 'Amount'];
        rows = expenseRows.map((e) => [
          e.expenseDate,
          e.paidTo,
          e.category,
          e.paymentMode,
          e.referenceNumber,
          e.description,
          roundMoney(e.amount),
        ]);
        break;
      case 'profit-summary':
        headers = ['Metric', 'Amount'];
        rows = [
          ['Total Private Sales Revenue', profitSummary.totalSalesRevenue],
          ['Estimated Cost of Goods Sold (COGS)', profitSummary.estimatedCostOfGoodsSold],
          ['Gross Trading Profit', profitSummary.grossTradingProfit],
          ['Total Private Purchases Value', profitSummary.totalPurchasesValue],
          ['Total Operating Expenses', profitSummary.totalOperatingExpenses],
          ['Net Estimated Profit', profitSummary.netEstimatedProfit],
          ['Actual Cash In (Cash Book)', profitSummary.actualCashIn],
          ['Actual Cash Out (Cash Book)', profitSummary.actualCashOut],
          ['Net Cash Flow (In - Out)', profitSummary.netCashFlow],
        ];
        break;
    }

    const xml = buildExcelSpreadsheetXml(currentDef.label, headers, rows);
    const stamp = getPrivateTodayIso();
    downloadExcelXml(`private-${activeReport}-${stamp}.xls`, xml);
    onNotify('success', `Exported "${currentDef.label}" to Excel (.xls).`);
  };

  return (
    <div className="space-y-5">
      {/* Report Selector Grid (All 10 Reports) */}
      <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-2xs">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {REPORT_DEFS.map((rep) => {
            const Icon = rep.icon;
            const active = rep.key === activeReport;
            return (
              <button
                key={rep.key}
                type="button"
                onClick={() => setActiveReport(rep.key)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all text-left cursor-pointer border ${
                  active
                    ? 'bg-[#115e38] text-white border-[#115e38] shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50/60 hover:border-emerald-300'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-emerald-200' : 'text-[#115e38]'}`} />
                <span className="truncate">{rep.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Report Header + Date Filters + Export Excel */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            {currentDef.number}. {currentDef.label}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">{currentDef.description}</p>
        </div>

        <div className="flex flex-wrap items-end gap-2.5">
          {activeReport !== 'inventory' &&
            activeReport !== 'customer-outstanding' &&
            activeReport !== 'supplier-outstanding' && (
              <>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-0.5">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#115e38]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 uppercase mb-0.5">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#115e38]"
                  />
                </div>
                {(fromDate || toDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                    }}
                    className="p-2 rounded-lg border border-slate-300 text-slate-500 hover:bg-slate-100 cursor-pointer"
                    title="Clear date filter"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}

          {canDownload && (
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#115e38] hover:bg-[#0c4a2b] text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export Excel (.xls)</span>
            </button>
          )}
        </div>
      </div>

      {/* Report Content Body */}
      {activeReport === 'cash-in' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 bg-emerald-50/70 border-b border-emerald-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-emerald-900">
              {cashInRows.length} Cash In transaction{cashInRows.length === 1 ? '' : 's'}
            </span>
            <span className="font-mono font-bold text-emerald-800 text-sm">
              Total Cash In: {formatInr(cashInRows.reduce((s, r) => s + r.amount, 0), sym)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Received From</th>
                  <th className="py-2.5 px-4">Group</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4">Ref No</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashInRows.length > 0 ? (
                  cashInRows.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-slate-600">{c.entryDate}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{c.partyName}</td>
                      <td className="py-2.5 px-4 text-slate-600">{c.category}</td>
                      <td className="py-2.5 px-4">{c.paymentMode}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{c.referenceNumber || '—'}</td>
                      <td className="py-2.5 px-4 text-slate-600">{c.description || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-emerald-700">
                        +{formatInr(c.amount, sym)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No Cash In entries in selected date range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'cash-out' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 bg-rose-50/70 border-b border-rose-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-rose-900">
              {cashOutRows.length} Cash Out transaction{cashOutRows.length === 1 ? '' : 's'}
            </span>
            <span className="font-mono font-bold text-rose-800 text-sm">
              Total Cash Out: {formatInr(cashOutRows.reduce((s, r) => s + r.amount, 0), sym)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Paid To</th>
                  <th className="py-2.5 px-4">Group</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4">Ref No</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cashOutRows.length > 0 ? (
                  cashOutRows.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-slate-600">{c.entryDate}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{c.partyName}</td>
                      <td className="py-2.5 px-4 text-slate-600">{c.category}</td>
                      <td className="py-2.5 px-4">{c.paymentMode}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{c.referenceNumber || '—'}</td>
                      <td className="py-2.5 px-4 text-slate-600">{c.description || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-rose-700">
                        -{formatInr(c.amount, sym)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No Cash Out entries in selected date range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'purchase' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 bg-orange-50/70 border-b border-orange-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-orange-950">{purchaseRows.length} Private Purchases</span>
            <div className="flex flex-wrap items-center gap-4 font-mono font-bold">
              <span className="text-slate-900">
                Total: {formatInr(purchaseRows.reduce((s, r) => s + r.totalAmount, 0), sym)}
              </span>
              <span className="text-emerald-700">
                Paid: {formatInr(purchaseRows.reduce((s, r) => s + r.paidAmount, 0), sym)}
              </span>
              <span className="text-rose-700">
                Pending: {formatInr(purchaseRows.reduce((s, r) => s + r.pendingAmount, 0), sym)}
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-4">Purchase No</th>
                  <th className="py-2.5 px-4">Supplier Bill</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Private Supplier</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                  <th className="py-2.5 px-4 text-right">Paid</th>
                  <th className="py-2.5 px-4 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {purchaseRows.length > 0 ? (
                  purchaseRows.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{p.purchaseNumber}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{p.invoiceNumber}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{p.purchaseDate}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{p.supplierName}</td>
                      <td className="py-2.5 px-4">{p.paymentMode}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">
                        {formatInr(p.totalAmount, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-emerald-700">
                        {formatInr(p.paidAmount, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-rose-700">
                        {formatInr(p.pendingAmount, sym)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      No Private Purchases recorded in selected date range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'sales' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 bg-blue-50/70 border-b border-blue-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-blue-950">{salesRows.length} Private Sales / Challans</span>
            <div className="flex flex-wrap items-center gap-4 font-mono font-bold">
              <span className="text-slate-900">
                Total: {formatInr(salesRows.reduce((s, r) => s + r.totalAmount, 0), sym)}
              </span>
              <span className="text-emerald-700">
                Received: {formatInr(salesRows.reduce((s, r) => s + r.receivedAmount, 0), sym)}
              </span>
              <span className="text-rose-700">
                Pending: {formatInr(salesRows.reduce((s, r) => s + r.pendingAmount, 0), sym)}
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-4">Challan No</th>
                  <th className="py-2.5 px-4">Invoice No</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Private Customer</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                  <th className="py-2.5 px-4 text-right">Received</th>
                  <th className="py-2.5 px-4 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {salesRows.length > 0 ? (
                  salesRows.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-bold text-blue-800">{s.challanNumber}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-700">{s.invoiceNumber}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{s.saleDate}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{s.customerName}</td>
                      <td className="py-2.5 px-4">{s.paymentMode}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">
                        {formatInr(s.totalAmount, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono text-emerald-700">
                        {formatInr(s.receivedAmount, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-rose-700">
                        {formatInr(s.pendingAmount, sym)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      No Private Sales recorded in selected date range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'inventory' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-800">
              {inventoryRows.length} Private Items · Formula: Opening + Purchased - Sold = Available
            </span>
            <div className="flex flex-wrap items-center gap-4 font-mono font-bold">
              <span className="text-[#115e38]">
                Available Units: {inventoryRows.reduce((s, r) => s + r.availableQty, 0).toLocaleString('en-IN')}
              </span>
              <span className="text-slate-900">
                Total Stock Value: {formatInr(inventoryRows.reduce((s, r) => s + r.stockValue, 0), sym)}
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-4">Code</th>
                  <th className="py-2.5 px-4">Item Name</th>
                  <th className="py-2.5 px-4 text-right">Opening</th>
                  <th className="py-2.5 px-4 text-right">Purchased</th>
                  <th className="py-2.5 px-4 text-right">Sold</th>
                  <th className="py-2.5 px-4 text-right">Available</th>
                  <th className="py-2.5 px-4">Unit</th>
                  <th className="py-2.5 px-4 text-right">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {inventoryRows.length > 0 ? (
                  inventoryRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-semibold text-slate-700">{r.itemCode}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{r.itemName}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{r.openingStock}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-emerald-700">+{r.purchasedQty}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-blue-700">-{r.soldQty}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-slate-900">
                        {r.availableQty}
                      </td>
                      <td className="py-2.5 px-4 text-slate-500">{r.unit}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-[#115e38]">
                        {formatInr(r.stockValue, sym)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      No Private Items created yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'customer-outstanding' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 bg-blue-50/70 border-b border-blue-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-blue-950">
              {customerOutstandingRows.length} Private Customers
            </span>
            <span className="font-mono font-bold text-rose-700 text-sm">
              Total Receivable: {formatInr(customerOutstandingRows.reduce((s, r) => s + Math.max(0, r.pendingAmount), 0), sym)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-4">Customer Name</th>
                  <th className="py-2.5 px-4">Mobile</th>
                  <th className="py-2.5 px-4 text-center">Invoices</th>
                  <th className="py-2.5 px-4 text-right">Opening Bal</th>
                  <th className="py-2.5 px-4 text-right">Total Billed</th>
                  <th className="py-2.5 px-4 text-right">Total Received</th>
                  <th className="py-2.5 px-4 text-right">Net Outstanding</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customerOutstandingRows.length > 0 ? (
                  customerOutstandingRows.map((r) => (
                    <tr key={r.partyId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{r.partyName}</td>
                      <td className="py-2.5 px-4 text-slate-500">{r.mobileNumber || '—'}</td>
                      <td className="py-2.5 px-4 text-center font-mono">{r.docCount}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{formatInr(r.openingBalance, sym)}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{formatInr(r.totalBilled, sym)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-emerald-700">
                        {formatInr(r.totalSettled, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-rose-700">
                        {formatInr(r.pendingAmount, sym)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No Private Customers added yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'supplier-outstanding' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 bg-orange-50/70 border-b border-orange-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-orange-950">
              {supplierOutstandingRows.length} Private Suppliers
            </span>
            <span className="font-mono font-bold text-orange-800 text-sm">
              Total Payable: {formatInr(supplierOutstandingRows.reduce((s, r) => s + Math.max(0, r.pendingAmount), 0), sym)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-4">Supplier Name</th>
                  <th className="py-2.5 px-4">Mobile</th>
                  <th className="py-2.5 px-4 text-center">Bills</th>
                  <th className="py-2.5 px-4 text-right">Opening Bal</th>
                  <th className="py-2.5 px-4 text-right">Total Purchased</th>
                  <th className="py-2.5 px-4 text-right">Total Paid</th>
                  <th className="py-2.5 px-4 text-right">Net Payable</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {supplierOutstandingRows.length > 0 ? (
                  supplierOutstandingRows.map((r) => (
                    <tr key={r.partyId} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{r.partyName}</td>
                      <td className="py-2.5 px-4 text-slate-500">{r.mobileNumber || '—'}</td>
                      <td className="py-2.5 px-4 text-center font-mono">{r.docCount}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{formatInr(r.openingBalance, sym)}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{formatInr(r.totalBilled, sym)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-emerald-700">
                        {formatInr(r.totalSettled, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-orange-700">
                        {formatInr(r.pendingAmount, sym)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No Private Suppliers added yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'pending-payment' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 bg-amber-50/70 border-b border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-amber-950">
              {pendingPaymentRows.length} Open Pending Document{pendingPaymentRows.length === 1 ? '' : 's'}
            </span>
            <span className="font-mono font-bold text-amber-900 text-sm">
              Total Open Balance: {formatInr(pendingPaymentRows.reduce((s, r) => s + r.pending, 0), sym)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Doc No</th>
                  <th className="py-2.5 px-4">Ref</th>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Party</th>
                  <th className="py-2.5 px-4 text-right">Bill Total</th>
                  <th className="py-2.5 px-4 text-right">Settled</th>
                  <th className="py-2.5 px-4 text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pendingPaymentRows.length > 0 ? (
                  pendingPaymentRows.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            r.side.startsWith('Receivable')
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : 'bg-orange-50 text-orange-700 border-orange-200'
                          }`}
                        >
                          {r.side}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{r.docNo}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{r.refNo}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-600">{r.date}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{r.partyName}</td>
                      <td className="py-2.5 px-4 text-right font-mono">{formatInr(r.total, sym)}</td>
                      <td className="py-2.5 px-4 text-right font-mono text-emerald-700">
                        {formatInr(r.settled, sym)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-rose-700">
                        {formatInr(r.pending, sym)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      All Private Invoices and Purchase Bills are fully settled!
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'expense' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="px-5 py-3 bg-rose-50/70 border-b border-rose-200 flex items-center justify-between text-xs">
            <span className="font-semibold text-rose-950">{expenseRows.length} Private Expenses</span>
            <span className="font-mono font-bold text-rose-800 text-sm">
              Total Operating Expenses: {formatInr(expenseRows.reduce((s, r) => s + r.amount, 0), sym)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Paid To</th>
                  <th className="py-2.5 px-4">Expense Group</th>
                  <th className="py-2.5 px-4">Mode</th>
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {expenseRows.length > 0 ? (
                  expenseRows.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-slate-600">{e.expenseDate}</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{e.paidTo}</td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                          {e.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">{e.paymentMode}</td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">{e.referenceNumber || '—'}</td>
                      <td className="py-2.5 px-4 text-slate-600">{e.description || '—'}</td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold text-rose-700">
                        {formatInr(e.amount, sym)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No expenses logged in selected date range.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeReport === 'profit-summary' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Trading P&L Statement */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="px-5 py-3.5 bg-[#115e38] text-white">
              <h3 className="text-sm font-bold">Trading Profit &amp; Loss Summary</h3>
              <p className="text-[11px] text-emerald-100">
                Estimated using Private Sales Revenue, Item Purchase Rates (COGS), and Operating Expenses
              </p>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              <div className="px-5 py-3 flex items-center justify-between">
                <span className="font-medium text-slate-700">Total Private Sales Revenue</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatInr(profitSummary.totalSalesRevenue, sym)}
                </span>
              </div>
              <div className="px-5 py-3 flex items-center justify-between">
                <span className="font-medium text-slate-700">Less: Estimated Cost of Goods Sold (COGS)</span>
                <span className="font-mono font-semibold text-orange-700">
                  -{formatInr(profitSummary.estimatedCostOfGoodsSold, sym)}
                </span>
              </div>
              <div className="px-5 py-3 bg-emerald-50/50 flex items-center justify-between">
                <span className="font-bold text-emerald-950">Gross Trading Profit</span>
                <span className="font-mono font-bold text-emerald-800 text-sm">
                  {formatInr(profitSummary.grossTradingProfit, sym)}
                </span>
              </div>
              <div className="px-5 py-3 flex items-center justify-between">
                <span className="font-medium text-slate-700">Less: Private Operating Expenses</span>
                <span className="font-mono font-semibold text-rose-700">
                  -{formatInr(profitSummary.totalOperatingExpenses, sym)}
                </span>
              </div>
              <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
                <span className="font-bold text-sm">Net Estimated Profit</span>
                <span
                  data-testid="private-net-profit-value"
                  className={`font-mono font-bold text-lg ${
                    profitSummary.netEstimatedProfit < 0 ? 'text-rose-300' : 'text-emerald-300'
                  }`}
                >
                  {formatInr(profitSummary.netEstimatedProfit, sym)}
                </span>
              </div>
            </div>
          </div>

          {/* Cash Flow Summary */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-800 text-white">
              <h3 className="text-sm font-bold">Actual Cash Flow &amp; Purchase Summary</h3>
              <p className="text-[11px] text-slate-300">
                Strictly actual Cash / UPI / Bank inflows &amp; outflows (excludes unpaid credit sales)
              </p>
            </div>
            <div className="divide-y divide-slate-100 text-xs">
              <div className="px-5 py-3 flex items-center justify-between">
                <span className="font-medium text-slate-700">Total Private Purchases Billed</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatInr(profitSummary.totalPurchasesValue, sym)}
                </span>
              </div>
              <div className="px-5 py-3 flex items-center justify-between">
                <span className="font-medium text-slate-700">Actual Cash In (Cash Book)</span>
                <span className="font-mono font-bold text-emerald-700">
                  +{formatInr(profitSummary.actualCashIn, sym)}
                </span>
              </div>
              <div className="px-5 py-3 flex items-center justify-between">
                <span className="font-medium text-slate-700">Actual Cash Out (Cash Book)</span>
                <span className="font-mono font-bold text-rose-700">
                  -{formatInr(profitSummary.actualCashOut, sym)}
                </span>
              </div>
              <div className="px-5 py-4 bg-emerald-50 flex items-center justify-between">
                <span className="font-bold text-sm text-[#115e38]">Net Period Cash Flow</span>
                <span
                  className={`font-mono font-bold text-lg ${
                    profitSummary.netCashFlow < 0 ? 'text-rose-700' : 'text-[#115e38]'
                  }`}
                >
                  {formatInr(profitSummary.netCashFlow, sym)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
