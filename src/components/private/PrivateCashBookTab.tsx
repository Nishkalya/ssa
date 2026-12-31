import React, { useState, useMemo, useEffect } from 'react';
import { SearchablePicker } from '../SearchablePicker';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Wallet,
  Search,
  AlertCircle,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  PrivateCashEntryType,
  PrivateDashboardMetrics,
  PrivatePaymentMode,
  PrivateWorkspaceState,
} from '../../types/privateCashInventory';
import {
  PRIVATE_EXPENSE_CATEGORIES,
  PRIVATE_PAYMENT_MODES,
  RecordCashInInput,
  RecordCashOutInput,
  formatInr,
  getPrivateTodayIso,
  isDateInRange,
} from '../../utils/privateCashInventory';

interface PrivateCashBookTabProps {
  state: PrivateWorkspaceState;
  metrics: PrivateDashboardMetrics;
  initialEntryMode: PrivateCashEntryType;
  canMutate: boolean;
  onRecordCashIn: (input: RecordCashInInput) => { ok: boolean; error?: string };
  onRecordCashOut: (input: RecordCashOutInput) => { ok: boolean; error?: string };
}

export const PrivateCashBookTab: React.FC<PrivateCashBookTabProps> = ({
  state,
  metrics,
  initialEntryMode,
  canMutate,
  onRecordCashIn,
  onRecordCashOut,
}) => {
  const todayIso = useMemo(() => getPrivateTodayIso(), []);
  const sym = state.settings.currencySymbol || '₹';

  const [entryMode, setEntryMode] = useState<PrivateCashEntryType>(initialEntryMode);
  useEffect(() => {
    setEntryMode(initialEntryMode);
  }, [initialEntryMode]);

  // Shared form inputs
  const [date, setDate] = useState(todayIso);
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState<string>('');
  const [paymentMode, setPaymentMode] = useState<PrivatePaymentMode>('Cash');
  const [expenseCategory, setExpenseCategory] = useState(PRIVATE_EXPENSE_CATEGORIES[0]);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  // History filters
  const [typeFilter, setTypeFilter] = useState<'ALL' | PrivateCashEntryType>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | PrivatePaymentMode>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const numericAmount = Number(amount) || 0;

    if (entryMode === 'CASH_IN') {
      const res = onRecordCashIn({
        date,
        receivedFrom: partyName,
        amount: numericAmount,
        paymentMode,
        referenceNumber,
        description,
      });
      if (!res.ok) {
        setError(res.error || 'Could not record Cash In.');
        return;
      }
    } else {
      const res = onRecordCashOut({
        date,
        paidTo: partyName,
        amount: numericAmount,
        paymentMode,
        expenseCategory,
        referenceNumber,
        description,
      });
      if (!res.ok) {
        setError(res.error || 'Could not record Cash Out.');
        return;
      }
    }

    setPartyName('');
    setAmount('');
    setReferenceNumber('');
    setDescription('');
  };

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.cashBook.filter((entry) => {
      if (typeFilter !== 'ALL' && entry.entryType !== typeFilter) return false;
      if (modeFilter !== 'ALL' && entry.paymentMode !== modeFilter) return false;
      if (!isDateInRange(entry.entryDate, fromDate, toDate)) return false;
      if (q) {
        const hay = `${entry.partyName} ${entry.category} ${entry.referenceNumber} ${entry.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.cashBook, typeFilter, modeFilter, fromDate, toDate, search]);

  return (
    <div className="space-y-6">
      {/* 4 Cash Book Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Opening Balance
          </div>
          <div className="text-xl font-bold font-mono text-slate-900 mt-1">
            {formatInr(metrics.openingCashBalance, sym)}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Configurable in Masters → Settings</div>
        </div>

        <div className="bg-emerald-50/60 rounded-xl border border-emerald-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            Total Cash In
          </div>
          <div className="text-xl font-bold font-mono text-emerald-800 mt-1">
            +{formatInr(metrics.totalCashIn, sym)}
          </div>
          <div className="text-[11px] text-emerald-700/80 mt-0.5">Actual Cash / UPI / Bank received</div>
        </div>

        <div className="bg-rose-50/60 rounded-xl border border-rose-200 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
            Total Cash Out
          </div>
          <div className="text-xl font-bold font-mono text-rose-800 mt-1">
            -{formatInr(metrics.totalCashOut, sym)}
          </div>
          <div className="text-[11px] text-rose-700/80 mt-0.5">Expenses &amp; supplier payouts</div>
        </div>

        <div className="bg-white rounded-xl border border-[#115e38]/40 ring-1 ring-[#115e38]/10 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#115e38] flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5" />
            <span>Current Cash Balance</span>
          </div>
          <div
            className={`text-xl font-bold font-mono mt-1 ${
              metrics.currentCashBalance < 0 ? 'text-rose-700' : 'text-[#115e38]'
            }`}
          >
            {formatInr(metrics.currentCashBalance, sym)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Excludes unpaid credit sales</div>
        </div>
      </div>

      {/* CASH IN / CASH OUT ENTRY PANEL */}
      {canMutate && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
        >
          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEntryMode('CASH_IN');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  entryMode === 'CASH_IN'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                    : 'bg-white text-emerald-800 border-emerald-200 hover:bg-emerald-50'
                }`}
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>CASH IN (Receipt)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEntryMode('CASH_OUT');
                  setError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                  entryMode === 'CASH_OUT'
                    ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                    : 'bg-white text-rose-800 border-rose-200 hover:bg-rose-50'
                }`}
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>CASH OUT (Expense / Payout)</span>
              </button>
            </div>

            <span className="text-[11px] text-slate-500">
              {entryMode === 'CASH_IN'
                ? 'Records actual money received into Private Cash Book'
                : 'Records payout & automatically logs into Private Expense Report'}
            </span>
          </div>

          <div className="p-5 space-y-4">
            {error && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label htmlFor="pcash-date" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Date <span className="text-rose-600">*</span>
                </label>
                <input
                  id="pcash-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="pcash-party" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  {entryMode === 'CASH_IN' ? 'Received From' : 'Paid To'}{' '}
                  <span className="text-rose-600">*</span>
                </label>
                <input
                  id="pcash-party"
                  type="text"
                  required
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder={
                    entryMode === 'CASH_IN'
                      ? 'Customer / Owner / Cash Counter'
                      : 'Vendor / Staff / Transport / Expense'
                  }
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="pcash-amount" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Amount ({sym}) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="pcash-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="pcash-mode" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Payment Mode (Cash / UPI / Bank)
                </label>
                <select
                  id="pcash-mode"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as PrivatePaymentMode)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  {PRIVATE_PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              {entryMode === 'CASH_OUT' && (
                <div>
                  <label htmlFor="pcash-category" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Expense Group
                  </label>
                  <SearchablePicker
                    id="pcash-category"
                    value={expenseCategory}
                    onChange={(val) => setExpenseCategory(val)}
                    options={PRIVATE_EXPENSE_CATEGORIES.map((cat) => ({
                      value: cat,
                      label: cat,
                      group: 'Expense Group',
                    }))}
                    searchPlaceholder="Search expense group..."
                    headerLabel="Select Expense Group"
                    size="sm"
                  />
                </div>
              )}

              <div>
                <label htmlFor="pcash-ref" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Reference Number
                </label>
                <input
                  id="pcash-ref"
                  type="text"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  placeholder="UTR / Slip / Voucher No."
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg"
                />
              </div>

              <div className={entryMode === 'CASH_IN' ? 'sm:col-span-2 lg:col-span-1' : 'sm:col-span-2 lg:col-span-3'}>
                <label htmlFor="pcash-desc" className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Description
                </label>
                <input
                  id="pcash-desc"
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Purpose or narration..."
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-semibold text-white shadow-xs cursor-pointer ${
                  entryMode === 'CASH_IN'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{entryMode === 'CASH_IN' ? 'Save Cash In Entry' : 'Save Cash Out Entry'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TRANSACTION HISTORY TABLE */}
      <section className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Transaction History ({filteredEntries.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Complete chronological log of all Cash In &amp; Cash Out transactions
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search party, ref, notes..."
                  aria-label="Search cash book entries"
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg w-48"
                />
              </div>

              <select
                aria-label="Filter by cash entry type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as 'ALL' | PrivateCashEntryType)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="ALL">All Types</option>
                <option value="CASH_IN">Cash In Only</option>
                <option value="CASH_OUT">Cash Out Only</option>
              </select>

              <select
                aria-label="Filter by payment mode"
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value as 'ALL' | PrivatePaymentMode)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="ALL">All Modes</option>
                {PRIVATE_PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <input
                type="date"
                aria-label="Cash book from date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />
              <input
                type="date"
                aria-label="Cash book to date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
              />

              {(search || typeFilter !== 'ALL' || modeFilter !== 'ALL' || fromDate || toDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setTypeFilter('ALL');
                    setModeFilter('ALL');
                    setFromDate('');
                    setToDate('');
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#115e38] hover:underline cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Reset
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Type</th>
                <th className="py-2.5 px-4">Party / Particulars</th>
                <th className="py-2.5 px-4">Group</th>
                <th className="py-2.5 px-4">Mode / Ref</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredEntries.length > 0 ? (
                filteredEntries.map((entry) => {
                  const isIn = entry.entryType === 'CASH_IN';
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-slate-600">{entry.entryDate}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isIn
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {isIn ? 'CASH IN' : 'CASH OUT'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{entry.partyName}</div>
                        {entry.description && (
                          <div className="text-[11px] text-slate-500">{entry.description}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{entry.category || '—'}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-800">{entry.paymentMode}</div>
                        {entry.referenceNumber && (
                          <div className="text-[10px] font-mono text-slate-400">
                            Ref: {entry.referenceNumber}
                          </div>
                        )}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                          isIn ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isIn ? '+' : '-'}
                        {formatInr(entry.amount, sym)}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No cash book transactions match your filters.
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
