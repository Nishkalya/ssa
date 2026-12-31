import React, { useState, useMemo } from 'react';
import { SearchablePicker } from '../SearchablePicker';
import {
  ShoppingCart,
  Plus,
  Trash2,
  AlertCircle,
  Search,
  Wallet,
  CheckCircle2,
} from 'lucide-react';
import {
  PrivatePaymentMode,
  PrivatePurchase,
  PrivateWorkspaceState,
} from '../../types/privateCashInventory';
import {
  PRIVATE_PAYMENT_MODES,
  RecordPrivatePurchaseInput,
  RecordPrivateSettlementInput,
  calculateDocumentTotals,
  calculateLineTotal,
  formatInr,
  formatPrivateDocNumber,
  getPrivateTodayIso,
  roundMoney,
} from '../../utils/privateCashInventory';

interface PrivatePurchaseTabProps {
  state: PrivateWorkspaceState;
  canMutate: boolean;
  onRecordPurchase: (input: RecordPrivatePurchaseInput) => { ok: boolean; error?: string };
  onRecordSettlement: (input: RecordPrivateSettlementInput) => { ok: boolean; error?: string };
  onOpenMasterSubTab: (subTab: 'items' | 'customers' | 'suppliers') => void;
}

interface DraftLine {
  key: string;
  itemId: string;
  quantity: number;
  rate: number;
  discount: number;
}

export const PrivatePurchaseTab: React.FC<PrivatePurchaseTabProps> = ({
  state,
  canMutate,
  onRecordPurchase,
  onRecordSettlement,
  onOpenMasterSubTab,
}) => {
  const todayIso = useMemo(() => getPrivateTodayIso(), []);
  const sym = state.settings.currencySymbol || '₹';

  const [supplierId, setSupplierId] = useState(state.suppliers[0]?.id || '');
  const [purchaseDate, setPurchaseDate] = useState(todayIso);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [overallDiscount, setOverallDiscount] = useState<number>(0);
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<PrivatePaymentMode>('Cash');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([
    {
      key: 'line-1',
      itemId: state.items[0]?.id || '',
      quantity: 1,
      rate: state.items[0]?.purchaseRate || 0,
      discount: 0,
    },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Quick supplier settlement state
  const [settlingPurchase, setSettlingPurchase] = useState<PrivatePurchase | null>(null);
  const [settleAmount, setSettleAmount] = useState<number>(0);
  const [settleMode, setSettleMode] = useState<PrivatePaymentMode>('Cash');
  const [settleRef, setSettleRef] = useState('');

  const totals = useMemo(() => calculateDocumentTotals(lines, overallDiscount), [lines, overallDiscount]);
  const pendingAmount = roundMoney(Math.max(0, totals.totalAmount - Math.max(0, Number(paidAmount) || 0)));
  const nextPurchaseNo = formatPrivateDocNumber(
    state.settings.purchasePrefix,
    state.settings.nextPurchaseSeq
  );

  const handleSelectLineItem = (key: string, nextItemId: string) => {
    const found = state.items.find((i) => i.id === nextItemId);
    setLines((prev) =>
      prev.map((l) =>
        l.key === key
          ? { ...l, itemId: nextItemId, rate: found ? found.purchaseRate : l.rate }
          : l
      )
    );
  };

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      {
        key: `line-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        itemId: state.items[0]?.id || '',
        quantity: 1,
        rate: state.items[0]?.purchaseRate || 0,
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

    const res = onRecordPurchase({
      supplierId: supplierId || state.suppliers[0]?.id || '',
      purchaseDate,
      invoiceNumber,
      items: lines.map((l) => ({
        itemId: l.itemId,
        quantity: l.quantity,
        rate: l.rate,
        discount: l.discount,
      })),
      overallDiscount,
      paidAmount,
      paymentMode,
      notes,
    });

    if (!res.ok) {
      setError(res.error || 'Could not record purchase.');
      return;
    }

    setInvoiceNumber('');
    setOverallDiscount(0);
    setPaidAmount(0);
    setNotes('');
    setLines([
      {
        key: `line-${Date.now()}`,
        itemId: state.items[0]?.id || '',
        quantity: 1,
        rate: state.items[0]?.purchaseRate || 0,
        discount: 0,
      },
    ]);
  };

  const handleConfirmSettle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingPurchase) return;
    const res = onRecordSettlement({
      partyType: 'SUPPLIER',
      linkedDocId: settlingPurchase.id,
      paymentDate: todayIso,
      amount: settleAmount,
      paymentMode: settleMode,
      referenceNumber: settleRef,
      description: `Supplier balance payout for ${settlingPurchase.purchaseNumber}`,
    });
    if (!res.ok) {
      setError(res.error || 'Could not settle supplier payable.');
      return;
    }
    setSettlingPurchase(null);
    setSettleRef('');
    setError(null);
  };

  const filteredPurchases = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return state.purchases;
    return state.purchases.filter(
      (p) =>
        p.purchaseNumber.toLowerCase().includes(q) ||
        p.invoiceNumber.toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q)
    );
  }, [state.purchases, search]);

  return (
    <div className="space-y-6">
      {/* Missing Master Quick Prompt */}
      {(state.suppliers.length === 0 || state.items.length === 0) && (
        <div className="bg-orange-50/80 border border-orange-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-orange-900">
            <span className="font-bold">Setup Required:</span> Add at least one{' '}
            {state.suppliers.length === 0 ? 'Private Supplier' : ''}{' '}
            {state.suppliers.length === 0 && state.items.length === 0 ? 'and ' : ''}
            {state.items.length === 0 ? 'Private Item' : ''} in Private Masters before recording purchases.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {state.suppliers.length === 0 && (
              <button
                type="button"
                onClick={() => onOpenMasterSubTab('suppliers')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700 cursor-pointer"
              >
                + Add Supplier
              </button>
            )}
            {state.items.length === 0 && (
              <button
                type="button"
                onClick={() => onOpenMasterSubTab('items')}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#115e38] text-white hover:bg-[#0d4a2c] cursor-pointer"
              >
                + Add Item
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

      {/* PRIVATE PURCHASE FORM */}
      {canMutate && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-orange-200/70 bg-orange-50/50 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-orange-500 text-white flex items-center justify-center">
                <ShoppingCart className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">Record Private Purchase</h2>
                <p className="text-[11px] text-slate-500">
                  Updates Private Inventory, Supplier Payable &amp; posts actual paid cash to Cash Book
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-md bg-white border border-orange-200 text-xs font-mono font-bold text-orange-800">
              {nextPurchaseNo}
            </span>
          </div>

          <div className="p-5 space-y-5">
            {/* Top fields */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="ppur-supplier" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Private Supplier <span className="text-rose-600">*</span>
                </label>
                <SearchablePicker
                  id="ppur-supplier"
                  value={supplierId || state.suppliers[0]?.id || ''}
                  onChange={(val) => setSupplierId(val)}
                  options={state.suppliers.map((s) => ({
                    value: s.id,
                    label: s.supplierName,
                    subtitle: s.mobileNumber || undefined,
                    group: 'Private Supplier',
                    searchText: `${s.supplierName} ${s.mobileNumber || ''}`,
                  }))}
                  emptyOptionLabel="-- Select Private Supplier --"
                  placeholder="-- Select Private Supplier --"
                  searchPlaceholder="Search private supplier..."
                  headerLabel="Select Private Supplier"
                  size="sm"
                />
              </div>

              <div>
                <label htmlFor="ppur-date" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Purchase Date <span className="text-rose-600">*</span>
                </label>
                <input
                  id="ppur-date"
                  type="date"
                  required
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-orange-500"
                />
              </div>

              <div>
                <label htmlFor="ppur-inv-no" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Purchase Invoice Number <span className="text-rose-600">*</span>
                </label>
                <input
                  id="ppur-inv-no"
                  type="text"
                  required
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="e.g., SUP-2026-01"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-orange-500"
                />
              </div>
            </div>

            {/* Line Items Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">Private Items</span>
                <button
                  type="button"
                  onClick={addLine}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Item Row
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[700px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-semibold text-slate-500 uppercase">
                      <th className="py-2 px-3">Private Item</th>
                      <th className="py-2 px-3 w-24">Qty</th>
                      <th className="py-2 px-3 w-28">Rate ({sym})</th>
                      <th className="py-2 px-3 w-28">Discount ({sym})</th>
                      <th className="py-2 px-3 w-32 text-right">Line Total</th>
                      <th className="py-2 px-3 w-12"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {lines.map((line, index) => (
                      <tr key={line.key}>
                        <td className="py-2 px-3">
                          <SearchablePicker
                            ariaLabel={`Purchase item row ${index + 1}`}
                            value={line.itemId}
                            onChange={(val) => handleSelectLineItem(line.key, val)}
                            options={state.items.map((item) => ({
                              value: item.id,
                              label: item.itemName,
                              code: item.itemCode,
                              group: item.category || undefined,
                              meta: item.unit,
                              searchText: `${item.itemCode} ${item.itemName} ${item.category || ''} ${item.unit}`,
                            }))}
                            emptyOptionLabel="-- Select Item --"
                            placeholder="-- Select Item --"
                            searchPlaceholder="Search item by name, code, or group..."
                            headerLabel="Select Private Item"
                            size="sm"
                          />
                        </td>
                        <td className="py-2 px-3">
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            aria-label={`Purchase quantity row ${index + 1}`}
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
                            aria-label={`Purchase rate row ${index + 1}`}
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
                            aria-label={`Purchase line discount row ${index + 1}`}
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
                            aria-label={`Remove purchase row ${index + 1}`}
                            className="p-1 text-slate-400 hover:text-rose-600 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totals & Payment Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <div className="lg:col-span-6 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ppur-disc" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Overall Discount ({sym})
                    </label>
                    <input
                      id="ppur-disc"
                      type="number"
                      min="0"
                      step="0.01"
                      value={overallDiscount}
                      onChange={(e) => setOverallDiscount(Number(e.target.value) || 0)}
                      className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ppur-mode" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Payment Mode
                    </label>
                    <select
                      id="ppur-mode"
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
                  <label htmlFor="ppur-notes" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Notes / Remarks
                  </label>
                  <input
                    id="ppur-notes"
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional supplier bill notes..."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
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
                  <span>Total Amount</span>
                  <span className="font-mono">{formatInr(totals.totalAmount, sym)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="ppur-paid" className="font-semibold text-slate-700">
                    Paid Amount Now ({sym})
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="ppur-paid"
                      type="number"
                      min="0"
                      step="0.01"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(Number(e.target.value) || 0)}
                      className="w-32 px-2.5 py-1 text-right font-mono text-xs bg-white border border-slate-300 rounded-md"
                    />
                    <button
                      type="button"
                      onClick={() => setPaidAmount(totals.totalAmount)}
                      className="px-2 py-1 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 hover:bg-emerald-200 cursor-pointer"
                    >
                      Full
                    </button>
                  </div>
                </div>
                <div className="flex justify-between font-bold text-orange-700">
                  <span>Pending Supplier Payable</span>
                  <span className="font-mono">{formatInr(pendingAmount, sym)}</span>
                </div>
                <button
                  type="submit"
                  className="w-full mt-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 shadow-xs cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save Private Purchase</span>
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* PURCHASE REGISTER TABLE */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Private Purchase Register ({filteredPurchases.length})
            </h3>
            <p className="text-[11px] text-slate-500">All inward private stock purchases &amp; supplier dues</p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search purchase #, invoice, supplier..."
              aria-label="Search private purchases"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Purchase # / Inv</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Supplier</th>
                <th className="py-2.5 px-4">Items</th>
                <th className="py-2.5 px-4 text-right">Total</th>
                <th className="py-2.5 px-4 text-right">Paid</th>
                <th className="py-2.5 px-4 text-right">Pending</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredPurchases.length > 0 ? (
                filteredPurchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono font-bold text-slate-900">{p.purchaseNumber}</div>
                      <div className="text-[11px] font-mono text-slate-500">Inv: {p.invoiceNumber}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">{p.purchaseDate}</td>
                    <td className="py-3 px-4 font-semibold text-slate-800">{p.supplierName}</td>
                    <td className="py-3 px-4 text-slate-600">
                      {p.items.map((i) => `${i.itemName} (${i.quantity} ${i.unit})`).join(', ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                      {formatInr(p.totalAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-700">
                      {formatInr(p.paidAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-orange-700">
                      {formatInr(p.pendingAmount, sym)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {p.pendingAmount > 0 && canMutate ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSettlingPurchase(p);
                            setSettleAmount(p.pendingAmount);
                            setSettleMode('Cash');
                            setSettleRef('');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100 cursor-pointer"
                        >
                          <Wallet className="w-3 h-3" /> Pay Due
                        </button>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Settled
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-400">
                    No private purchases recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Supplier Due Settlement Modal */}
      {settlingPurchase && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pay Supplier Pending Due"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
        >
          <form
            onSubmit={handleConfirmSettle}
            className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Pay Supplier Balance ({settlingPurchase.purchaseNumber})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {settlingPurchase.supplierName} · Pending:{' '}
                <span className="font-mono font-bold text-orange-700">
                  {formatInr(settlingPurchase.pendingAmount, sym)}
                </span>
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="settle-sup-amt" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Amount ({sym})
                </label>
                <input
                  id="settle-sup-amt"
                  type="number"
                  min="0.01"
                  max={settlingPurchase.pendingAmount}
                  step="0.01"
                  required
                  value={settleAmount}
                  onChange={(e) => setSettleAmount(Number(e.target.value) || 0)}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="settle-sup-mode" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Mode
                </label>
                <select
                  id="settle-sup-mode"
                  value={settleMode}
                  onChange={(e) => setSettleMode(e.target.value as PrivatePaymentMode)}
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
              <label htmlFor="settle-sup-ref" className="block text-[11px] font-semibold text-slate-700 mb-1">
                Reference Number
              </label>
              <input
                id="settle-sup-ref"
                type="text"
                value={settleRef}
                onChange={(e) => setSettleRef(e.target.value)}
                placeholder="UPI / Cheque / Cash slip ref"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSettlingPurchase(null)}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#115e38] hover:bg-[#0d4a2c] cursor-pointer"
              >
                Record Cash Out &amp; Settle
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
