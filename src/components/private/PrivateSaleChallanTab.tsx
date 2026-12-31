import React, { useState, useMemo } from 'react';
import { SearchablePicker } from '../SearchablePicker';
import {
  ReceiptText,
  Plus,
  Trash2,
  AlertCircle,
  UserPlus,
  Printer,
  Download,
  CheckCircle2,
  Info,
} from 'lucide-react';
import {
  PrivateInvoice,
  PrivatePaymentMode,
  PrivateWorkspaceState,
} from '../../types/privateCashInventory';
import {
  PRIVATE_PAYMENT_MODES,
  RecordPrivateSaleInput,
  calculateDocumentTotals,
  calculateLineTotal,
  computePrivateInventoryRows,
  formatInr,
  formatPrivateDocNumber,
  getPrivateTodayIso,
  roundMoney,
} from '../../utils/privateCashInventory';

interface PrivateSaleChallanTabProps {
  state: PrivateWorkspaceState;
  canMutate: boolean;
  canDownload?: boolean;
  canPrint?: boolean;
  onRecordSale: (input: RecordPrivateSaleInput) => {
    ok: boolean;
    error?: string;
    invoice?: PrivateInvoice;
  };
  onPreviewInvoice: (invoice: PrivateInvoice, mode: 'INVOICE' | 'CHALLAN') => void;
  onDownloadInvoicePdf: (invoice: PrivateInvoice, mode: 'INVOICE' | 'CHALLAN') => void;
  onOpenMasterSubTab: (subTab: 'items' | 'customers' | 'suppliers') => void;
}

interface DraftSaleLine {
  key: string;
  itemId: string;
  quantity: number;
  rate: number;
  discount: number;
}

export const PrivateSaleChallanTab: React.FC<PrivateSaleChallanTabProps> = ({
  state,
  canMutate,
  canDownload = true,
  canPrint = true,
  onRecordSale,
  onPreviewInvoice,
  onDownloadInvoicePdf,
  onOpenMasterSubTab,
}) => {
  const todayIso = useMemo(() => getPrivateTodayIso(), []);
  const sym = state.settings.currencySymbol || '₹';

  const stockMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of computePrivateInventoryRows(state)) {
      map.set(row.itemId, row.availableQty);
    }
    return map;
  }, [state]);

  const [useManualCustomer, setUseManualCustomer] = useState(state.customers.length === 0);
  const [customerId, setCustomerId] = useState(state.customers[0]?.id || '');
  const [manualName, setManualName] = useState('');
  const [manualMobile, setManualMobile] = useState('');
  const [manualAddress, setManualAddress] = useState('');

  const [saleDate, setSaleDate] = useState(todayIso);
  const [overallDiscount, setOverallDiscount] = useState<number>(0);
  const [receivedAmount, setReceivedAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<PrivatePaymentMode>('Cash');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftSaleLine[]>([
    {
      key: 'sline-1',
      itemId: state.items[0]?.id || '',
      quantity: 1,
      rate: state.items[0]?.saleRate || 0,
      discount: 0,
    },
  ]);

  const [error, setError] = useState<string | null>(null);
  const [lastCreatedInvoice, setLastCreatedInvoice] = useState<PrivateInvoice | null>(null);

  const totals = useMemo(() => calculateDocumentTotals(lines, overallDiscount), [lines, overallDiscount]);
  const pendingAmount = roundMoney(Math.max(0, totals.totalAmount - Math.max(0, Number(receivedAmount) || 0)));

  const nextChallanNo = formatPrivateDocNumber(
    state.settings.challanPrefix,
    state.settings.nextChallanSeq
  );
  const nextInvoiceNo = formatPrivateDocNumber(
    state.settings.invoicePrefix,
    state.settings.nextInvoiceSeq
  );

  const handleSelectItem = (key: string, nextItemId: string) => {
    const found = state.items.find((i) => i.id === nextItemId);
    setLines((prev) =>
      prev.map((l) =>
        l.key === key ? { ...l, itemId: nextItemId, rate: found ? found.saleRate : l.rate } : l
      )
    );
  };

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: `sline-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        itemId: state.items[0]?.id || '',
        quantity: 1,
        rate: state.items[0]?.saleRate || 0,
        discount: 0,
      },
    ]);
  };

  const removeLine = (key: string) => {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const res = onRecordSale({
      customerId: useManualCustomer ? undefined : customerId || state.customers[0]?.id,
      manualCustomer: useManualCustomer
        ? {
            name: manualName,
            mobileNumber: manualMobile,
            address: manualAddress,
            openingBalance: 0,
          }
        : undefined,
      saleDate,
      items: lines.map((l) => ({
        itemId: l.itemId,
        quantity: l.quantity,
        rate: l.rate,
        discount: l.discount,
      })),
      overallDiscount,
      receivedAmount,
      paymentMode,
      notes,
    });

    if (!res.ok) {
      setError(res.error || 'Could not create Private Sale & Challan.');
      return;
    }

    if (res.invoice) {
      setLastCreatedInvoice(res.invoice);
    }
    setManualName('');
    setManualMobile('');
    setManualAddress('');
    setOverallDiscount(0);
    setReceivedAmount(0);
    setNotes('');
    setLines([
      {
        key: `sline-${Date.now()}`,
        itemId: state.items[0]?.id || '',
        quantity: 1,
        rate: state.items[0]?.saleRate || 0,
        discount: 0,
      },
    ]);
  };

  return (
    <div className="space-y-6">
      {state.items.length === 0 && (
        <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-blue-900">
            <span className="font-bold">Add Private Items First:</span> Create at least one Private Item in
            Masters to bill customers and generate Kaccha Challans / Non-GST Invoices.
          </div>
          <button
            type="button"
            onClick={() => onOpenMasterSubTab('items')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 cursor-pointer shrink-0"
          >
            + Add Private Item
          </button>
        </div>
      )}

      {lastCreatedInvoice && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-emerald-950">
            <CheckCircle2 className="w-5 h-5 text-[#115e38] shrink-0" />
            <div>
              <span className="font-bold">
                Generated {lastCreatedInvoice.challanNumber} &amp; {lastCreatedInvoice.invoiceNumber}
              </span>{' '}
              for {lastCreatedInvoice.customerName} ({formatInr(lastCreatedInvoice.totalAmount, sym)}).
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canPrint && (
              <>
                <button
                  type="button"
                  onClick={() => onPreviewInvoice(lastCreatedInvoice, 'CHALLAN')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-emerald-300 text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Challan
                </button>
                <button
                  type="button"
                  onClick={() => onPreviewInvoice(lastCreatedInvoice, 'INVOICE')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-blue-300 text-blue-900 hover:bg-blue-50 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Non-GST Invoice
                </button>
              </>
            )}
            {canDownload && (
              <button
                type="button"
                onClick={() => onDownloadInvoicePdf(lastCreatedInvoice, 'INVOICE')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#115e38] text-white hover:bg-[#0d4a2c] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download PDF
              </button>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* CREATE NEW CHALLAN & NON-GST INVOICE FORM */}
      {canMutate && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-blue-200/70 bg-blue-50/50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                <ReceiptText className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Create New Sale &amp; Kaccha Challan
                </h2>
                <p className="text-[11px] text-slate-500">
                  Independent numbering · Generates both Private Challan &amp; Non-GST Invoice
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-md bg-white border border-blue-200 text-xs font-mono font-bold text-blue-800">
                {nextChallanNo}
              </span>
              <span className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-xs font-mono font-semibold text-slate-700">
                {nextInvoiceNo}
              </span>
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* Customer selection or manual inline customer entry */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">Customer Details</span>
                <button
                  type="button"
                  onClick={() => setUseManualCustomer((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>
                    {useManualCustomer
                      ? 'Select from Saved Private Customers'
                      : '+ Add Customer Manually'}
                  </span>
                </button>
              </div>

              {!useManualCustomer ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="psale-customer" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Select Private Customer <span className="text-rose-600">*</span>
                    </label>
                    <SearchablePicker
                      id="psale-customer"
                      value={customerId || state.customers[0]?.id || ''}
                      onChange={(val) => setCustomerId(val)}
                      options={state.customers.map((c) => ({
                        value: c.id,
                        label: c.customerName,
                        subtitle: c.mobileNumber || undefined,
                        group: 'Private Customer',
                        searchText: `${c.customerName} ${c.mobileNumber || ''}`,
                      }))}
                      emptyOptionLabel="-- Select Private Customer --"
                      placeholder="-- Select Private Customer --"
                      searchPlaceholder="Search private customer..."
                      headerLabel="Select Private Customer"
                      size="sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="psale-date" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Sale / Challan Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="psale-date"
                      type="date"
                      required
                      value={saleDate}
                      onChange={(e) => setSaleDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <div>
                    <label htmlFor="psale-manual-name" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Customer Name <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="psale-manual-name"
                      type="text"
                      required
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="Walk-in / Party Name"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="psale-manual-mob" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Mobile Number
                    </label>
                    <input
                      id="psale-manual-mob"
                      type="text"
                      value={manualMobile}
                      onChange={(e) => setManualMobile(e.target.value)}
                      placeholder="10-digit mobile"
                      className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="psale-manual-addr" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Address
                    </label>
                    <input
                      id="psale-manual-addr"
                      type="text"
                      value={manualAddress}
                      onChange={(e) => setManualAddress(e.target.value)}
                      placeholder="City / locality"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="psale-date-manual" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Challan Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="psale-date-manual"
                      type="date"
                      required
                      value={saleDate}
                      onChange={(e) => setSaleDate(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Line Items Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Sale / Challan Line Items</span>
                <button
                  type="button"
                  onClick={addLine}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item Row
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-semibold text-slate-500 uppercase">
                      <th className="py-2 px-3">Private Item</th>
                      <th className="py-2 px-3 w-24">Qty</th>
                      <th className="py-2 px-3 w-28">Rate ({sym})</th>
                      <th className="py-2 px-3 w-28">Discount ({sym})</th>
                      <th className="py-2 px-3 w-32 text-right">Amount</th>
                      <th className="py-2 px-3 w-12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {lines.map((line, index) => {
                      const avail = line.itemId ? stockMap.get(line.itemId) ?? 0 : null;
                      return (
                        <tr key={line.key}>
                          <td className="py-2 px-3">
                            <SearchablePicker
                              ariaLabel={`Sale item row ${index + 1}`}
                              value={line.itemId}
                              onChange={(val) => handleSelectItem(line.key, val)}
                              options={state.items.map((item) => ({
                                value: item.id,
                                label: item.itemName,
                                code: item.itemCode,
                                group: item.category || undefined,
                                meta: `Avail: ${stockMap.get(item.id) ?? 0} ${item.unit}`,
                                searchText: `${item.itemCode} ${item.itemName} ${item.category || ''} ${item.unit}`,
                              }))}
                              emptyOptionLabel="-- Select Private Item --"
                              placeholder="-- Select Private Item --"
                              searchPlaceholder="Search item by name, code, or group..."
                              headerLabel="Select Private Item"
                              size="sm"
                            />
                            {avail !== null && line.quantity > avail && (
                              <div className="text-[10px] text-amber-700 mt-0.5">
                                Note: Qty exceeds current available stock ({avail}).
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min="0.01"
                              step="0.01"
                              aria-label={`Sale quantity row ${index + 1}`}
                              value={line.quantity}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((l) =>
                                    l.key === line.key
                                      ? { ...l, quantity: Number(e.target.value) || 0 }
                                      : l
                                  )
                                )
                              }
                              className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              aria-label={`Sale rate row ${index + 1}`}
                              value={line.rate}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((l) =>
                                    l.key === line.key
                                      ? { ...l, rate: Number(e.target.value) || 0 }
                                      : l
                                  )
                                )
                              }
                              className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              aria-label={`Sale line discount row ${index + 1}`}
                              value={line.discount}
                              onChange={(e) =>
                                setLines((prev) =>
                                  prev.map((l) =>
                                    l.key === line.key
                                      ? { ...l, discount: Number(e.target.value) || 0 }
                                      : l
                                  )
                                )
                              }
                              className="w-full px-2 py-1.5 text-xs font-mono border border-slate-300 rounded-md"
                            />
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-semibold text-slate-900">
                            {formatInr(calculateLineTotal(line.quantity, line.rate, line.discount), sym)}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              disabled={lines.length <= 1}
                              onClick={() => removeLine(line.key)}
                              aria-label={`Remove sale row ${index + 1}`}
                              className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totals & Receipt Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-6 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="psale-disc" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Overall Discount ({sym})
                    </label>
                    <input
                      id="psale-disc"
                      type="number"
                      min="0"
                      step="0.01"
                      value={overallDiscount}
                      onChange={(e) => setOverallDiscount(Number(e.target.value) || 0)}
                      className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="psale-mode" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Payment Mode
                    </label>
                    <select
                      id="psale-mode"
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value as PrivatePaymentMode)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      {PRIVATE_PAYMENT_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label htmlFor="psale-notes" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Challan / Delivery Notes
                  </label>
                  <input
                    id="psale-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Vehicle no., dispatch remarks, etc."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex items-start gap-2 p-2.5 rounded-lg bg-blue-50/70 border border-blue-200/80 text-[11px] text-blue-900">
                  <Info className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    Only actual cash/UPI/bank received now is counted in Private Cash Book. Any pending
                    credit balance stays in Customer Outstanding until collected.
                  </span>
                </div>
              </div>

              <div className="lg:col-span-6 bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono font-semibold">{formatInr(totals.subtotal, sym)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Discount</span>
                  <span className="font-mono">-{formatInr(totals.discount, sym)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-200">
                  <span>Net Bill Total</span>
                  <span className="font-mono">{formatInr(totals.totalAmount, sym)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="psale-received" className="font-semibold text-slate-700">
                    Received Amount ({sym})
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="psale-received"
                      type="number"
                      min="0"
                      step="0.01"
                      value={receivedAmount}
                      onChange={(e) => setReceivedAmount(Number(e.target.value) || 0)}
                      className="w-32 px-2.5 py-1 text-right font-mono text-xs bg-white border border-slate-300 rounded-md"
                    />
                    <button
                      type="button"
                      onClick={() => setReceivedAmount(totals.totalAmount)}
                      className="px-2 py-1 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 cursor-pointer"
                    >
                      Full
                    </button>
                  </div>
                </div>
                <div className="flex justify-between font-bold text-rose-700">
                  <span>Pending Customer Credit</span>
                  <span className="font-mono">{formatInr(pendingAmount, sym)}</span>
                </div>

                <button
                  type="submit"
                  className="w-full mt-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 shadow-xs cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Generate Challan &amp; Non-GST Invoice</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* RECENT SALES & CHALLANS LIST */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">
            Private Sales &amp; Kaccha Challans ({state.sales.length})
          </h3>
          <p className="text-[11px] text-slate-500">
            Click Challan, Invoice, or PDF to print or download immediately
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Challan / Invoice</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Customer</th>
                <th className="py-2.5 px-4 text-right">Total</th>
                <th className="py-2.5 px-4 text-right">Received</th>
                <th className="py-2.5 px-4 text-right">Pending</th>
                <th className="py-2.5 px-4 text-right">Documents</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {state.invoices.length > 0 ? (
                state.invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-blue-800">{inv.challanNumber}</div>
                      <div className="text-[11px] font-mono text-slate-500">{inv.invoiceNumber}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{inv.invoiceDate}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{inv.customerName}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                      {formatInr(inv.totalAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700">
                      {formatInr(inv.paidAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-rose-700">
                      {formatInr(inv.pendingAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPreviewInvoice(inv, 'CHALLAN')}
                          className="px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          Challan
                        </button>
                        <button
                          type="button"
                          onClick={() => onPreviewInvoice(inv, 'INVOICE')}
                          className="px-2 py-1 rounded border border-blue-200 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 cursor-pointer"
                        >
                          Invoice
                        </button>
                        {canDownload && (
                          <button
                            type="button"
                            onClick={() => onDownloadInvoicePdf(inv, 'INVOICE')}
                            aria-label={`Download PDF ${inv.invoiceNumber}`}
                            className="p-1.5 rounded border border-emerald-200 text-[#115e38] hover:bg-emerald-50 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No private sales or challans generated yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
