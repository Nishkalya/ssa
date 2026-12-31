import React, { useState, useMemo } from 'react';
import { SearchablePicker } from '../SearchablePicker';
import {
  FileText,
  ReceiptText,
  Search,
  Printer,
  Download,
  Wallet,
  X,
  AlertCircle,
  CheckCircle2,
  Eye,
} from 'lucide-react';
import {
  PrivateInvoice,
  PrivateInvoiceStatus,
  PrivatePaymentMode,
  PrivateWorkspaceState,
} from '../../types/privateCashInventory';
import {
  PRIVATE_PAYMENT_MODES,
  RecordPrivateSettlementInput,
  formatInr,
  getPrivateTodayIso,
  isDateInRange,
} from '../../utils/privateCashInventory';

interface PrivateInvoicesTabProps {
  state: PrivateWorkspaceState;
  canMutate: boolean;
  canDownload?: boolean;
  canPrint?: boolean;
  onPreviewInvoice: (invoice: PrivateInvoice, mode: 'INVOICE' | 'CHALLAN') => void;
  onDownloadInvoicePdf: (invoice: PrivateInvoice, mode: 'INVOICE' | 'CHALLAN') => void;
  onRecordSettlement: (input: RecordPrivateSettlementInput) => { ok: boolean; error?: string };
  onNavigateToSale: () => void;
}

export const PrivateInvoicesTab: React.FC<PrivateInvoicesTabProps> = ({
  state,
  canMutate,
  canDownload = true,
  canPrint = true,
  onPreviewInvoice,
  onDownloadInvoicePdf,
  onRecordSettlement,
  onNavigateToSale,
}) => {
  const sym = state.settings.currencySymbol || '₹';
  const todayIso = useMemo(() => getPrivateTodayIso(), []);

  const [docListMode, setDocListMode] = useState<'INVOICE' | 'CHALLAN'>('INVOICE');
  const [search, setSearch] = useState('');
  const [customerId, setCustomerId] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | PrivateInvoiceStatus>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Collect due modal state
  const [settlingInvoice, setSettlingInvoice] = useState<PrivateInvoice | null>(null);
  const [settleDate, setSettleDate] = useState(todayIso);
  const [settleAmount, setSettleAmount] = useState('');
  const [settleMode, setSettleMode] = useState<PrivatePaymentMode>('Cash');
  const [settleRef, setSettleRef] = useState('');
  const [settleDesc, setSettleDesc] = useState('');
  const [settleError, setSettleError] = useState<string | null>(null);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.invoices.filter((inv) => {
      if (!isDateInRange(inv.invoiceDate, fromDate, toDate)) return false;
      if (customerId !== 'ALL' && inv.customerId !== customerId) return false;
      if (statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (q) {
        const hay = `${inv.invoiceNumber} ${inv.challanNumber} ${inv.customerName} ${inv.customerMobile}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.invoices, fromDate, toDate, customerId, statusFilter, search]);

  const totals = useMemo(() => {
    return filteredInvoices.reduce(
      (acc, inv) => ({
        total: acc.total + inv.totalAmount,
        paid: acc.paid + inv.paidAmount,
        pending: acc.pending + inv.pendingAmount,
      }),
      { total: 0, paid: 0, pending: 0 }
    );
  }, [filteredInvoices]);

  const openSettleModal = (inv: PrivateInvoice) => {
    setSettlingInvoice(inv);
    setSettleDate(todayIso);
    setSettleAmount(String(inv.pendingAmount));
    setSettleMode('Cash');
    setSettleRef('');
    setSettleDesc(`Due payment against ${inv.invoiceNumber}`);
    setSettleError(null);
  };

  const handleConfirmSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingInvoice) return;
    setSettleError(null);
    const res = onRecordSettlement({
      partyType: 'CUSTOMER',
      linkedDocId: settlingInvoice.id,
      paymentDate: settleDate,
      amount: Number(settleAmount) || 0,
      paymentMode: settleMode,
      referenceNumber: settleRef,
      description: settleDesc,
    });
    if (!res.ok) {
      setSettleError(res.error || 'Could not record customer due payment.');
      return;
    }
    setSettlingInvoice(null);
  };

  const clearFilters = () => {
    setSearch('');
    setCustomerId('ALL');
    setStatusFilter('ALL');
    setFromDate('');
    setToDate('');
  };

  const hasActiveFilters =
    Boolean(search.trim()) || customerId !== 'ALL' || statusFilter !== 'ALL' || Boolean(fromDate) || Boolean(toDate);

  return (
    <div className="space-y-5">
      {/* Top Document Mode Switcher + Summary Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-3 shadow-2xs flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDocListMode('INVOICE')}
            className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              docListMode === 'INVOICE'
                ? 'bg-[#115e38] text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Non-GST Invoice List</span>
            <span
              className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                docListMode === 'INVOICE' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {state.invoices.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setDocListMode('CHALLAN')}
            className={`flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              docListMode === 'CHALLAN'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <ReceiptText className="w-4 h-4" />
            <span>Kaccha Challan List</span>
            <span
              className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                docListMode === 'CHALLAN' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {state.invoices.length}
            </span>
          </button>
        </div>

        <div className="lg:col-span-7 grid grid-cols-3 gap-3">
          <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Filtered Billed
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 mt-0.5 tabular-nums">
              {formatInr(totals.total, sym)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-emerald-200 p-3.5 shadow-2xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              Paid / Received
            </div>
            <div className="text-lg font-bold font-mono text-emerald-700 mt-0.5 tabular-nums">
              {formatInr(totals.paid, sym)}
            </div>
          </div>
          <div className="bg-white rounded-xl border border-rose-200 p-3.5 shadow-2xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
              Pending Due
            </div>
            <div className="text-lg font-bold font-mono text-rose-700 mt-0.5 tabular-nums">
              {formatInr(totals.pending, sym)}
            </div>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Search Invoice / Challan / Customer
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="PINV-0001, CH-0001, Name..."
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#115e38]/20 focus:border-[#115e38]"
              />
            </div>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Private Customer
            </label>
            <SearchablePicker
              ariaLabel="Filter by private customer"
              value={customerId}
              onChange={(val) => setCustomerId(val || 'ALL')}
              options={[
                { value: 'ALL', label: 'All Private Customers' },
                ...state.customers.map((c) => ({
                  value: c.id,
                  label: c.customerName,
                  subtitle: c.mobileNumber || undefined,
                  group: 'Private Customer',
                })),
              ]}
              searchPlaceholder="Search private customer..."
              headerLabel="Filter by Private Customer"
              size="sm"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | PrivateInvoiceStatus)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#115e38]/20 focus:border-[#115e38]"
            >
              <option value="ALL">All Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partial</option>
              <option value="Pending">Pending</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#115e38]/20 focus:border-[#115e38]"
            />
          </div>

          <div className="lg:col-span-2 flex items-end gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-[#115e38]/20 focus:border-[#115e38]"
              />
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                title="Reset filters"
                className="p-2 rounded-lg border border-slate-300 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Invoices / Challans Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {docListMode === 'INVOICE'
                ? 'Private Non-GST Invoices Register'
                : 'Private Sale Challan (Kaccha Challan) Register'}
            </h2>
            <p className="text-[11px] text-slate-500">
              Independent numbering sequence · Click Print for formatted view or Download PDF for instant copy
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateToSale}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#115e38] hover:bg-[#0c4a2b] text-white text-xs font-semibold cursor-pointer"
          >
            <ReceiptText className="w-3.5 h-3.5" />
            <span>+ New Sale &amp; Challan</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                <th className="py-3 px-4">
                  {docListMode === 'INVOICE' ? 'Invoice No.' : 'Challan No.'}
                </th>
                <th className="py-3 px-4">
                  {docListMode === 'INVOICE' ? 'Challan Ref' : 'Invoice Ref'}
                </th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Private Customer</th>
                <th className="py-3 px-4 text-center">Items</th>
                <th className="py-3 px-4 text-right">Total Amount</th>
                <th className="py-3 px-4 text-right">Paid</th>
                <th className="py-3 px-4 text-right">Pending</th>
                <th className="py-3 px-4 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredInvoices.length > 0 ? (
                filteredInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">
                      {docListMode === 'INVOICE' ? inv.invoiceNumber : inv.challanNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-500">
                      {docListMode === 'INVOICE' ? inv.challanNumber : inv.invoiceNumber}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {inv.invoiceDate}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{inv.customerName}</div>
                      {inv.customerMobile && (
                        <div className="text-[11px] text-slate-400">{inv.customerMobile}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-slate-600">
                      {inv.items.length}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 tabular-nums">
                      {formatInr(inv.totalAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700 font-semibold tabular-nums">
                      {formatInr(inv.paidAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                      <span className={inv.pendingAmount > 0 ? 'text-rose-700' : 'text-slate-400'}>
                        {formatInr(inv.pendingAmount, sym)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          inv.status === 'Paid'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : inv.status === 'Partial'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {inv.status}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {inv.pendingAmount > 0 && canMutate && (
                          <button
                            type="button"
                            onClick={() => openSettleModal(inv)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-[11px] font-semibold cursor-pointer"
                            title="Collect pending payment from customer"
                          >
                            <Wallet className="w-3 h-3" />
                            <span>Collect</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onPreviewInvoice(inv, docListMode)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                          title={canPrint ? `Preview & Print ${docListMode === 'INVOICE' ? 'Invoice' : 'Challan'}` : `Preview ${docListMode === 'INVOICE' ? 'Invoice' : 'Challan'}`}
                        >
                          <Eye className="w-3 h-3" />
                          {canPrint && <Printer className="w-3 h-3" />}
                        </button>
                        {canDownload && (
                          <button
                            type="button"
                            onClick={() => onDownloadInvoicePdf(inv, docListMode)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#115e38] hover:bg-[#0c4a2b] text-white text-[11px] font-semibold cursor-pointer"
                            title={`Download ${docListMode === 'INVOICE' ? 'Invoice' : 'Challan'} PDF`}
                          >
                            <Download className="w-3 h-3" />
                            <span>PDF</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={10} className="py-12 text-center">
                    <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <div className="text-xs font-semibold text-slate-700">
                      No matching private {docListMode === 'INVOICE' ? 'invoices' : 'challans'} found
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Create a Private Sale &amp; Kaccha Challan or clear your search filters.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collect Pending Customer Payment Modal */}
      {settlingInvoice && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Collect Customer Due Payment"
        >
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#115e38] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Collect Customer Due</h3>
                <p className="text-[11px] text-emerald-100">
                  {settlingInvoice.invoiceNumber} · {settlingInvoice.customerName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettlingInvoice(null)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSettlement} className="p-5 space-y-4">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 grid grid-cols-3 gap-2 text-center">
                <div>
                  <div className="text-[10px] font-semibold text-slate-500 uppercase">Total</div>
                  <div className="text-xs font-bold font-mono text-slate-900">
                    {formatInr(settlingInvoice.totalAmount, sym)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold text-emerald-700 uppercase">Paid</div>
                  <div className="text-xs font-bold font-mono text-emerald-700">
                    {formatInr(settlingInvoice.paidAmount, sym)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold text-rose-700 uppercase">Pending</div>
                  <div className="text-xs font-bold font-mono text-rose-700">
                    {formatInr(settlingInvoice.pendingAmount, sym)}
                  </div>
                </div>
              </div>

              {settleError && (
                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{settleError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Receipt Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={settleDate}
                    onChange={(e) => setSettleDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#115e38]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Amount Received ({sym}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={settlingInvoice.pendingAmount}
                    required
                    value={settleAmount}
                    onChange={(e) => setSettleAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono font-bold rounded-lg border border-slate-300 focus:outline-none focus:border-[#115e38]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Payment Mode *
                  </label>
                  <select
                    value={settleMode}
                    onChange={(e) => setSettleMode(e.target.value as PrivatePaymentMode)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#115e38]"
                  >
                    {PRIVATE_PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Reference / UPI No.
                  </label>
                  <input
                    type="text"
                    value={settleRef}
                    onChange={(e) => setSettleRef(e.target.value)}
                    placeholder="Optional UTR / Ref"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#115e38]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">Notes</label>
                <input
                  type="text"
                  value={settleDesc}
                  onChange={(e) => setSettleDesc(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#115e38]"
                />
              </div>

              <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Automatically posts actual Cash In to Private Cash Book &amp; updates invoice status.</span>
              </p>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSettlingInvoice(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#115e38] hover:bg-[#0c4a2b] text-white text-xs font-bold cursor-pointer"
                >
                  Confirm Collection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
