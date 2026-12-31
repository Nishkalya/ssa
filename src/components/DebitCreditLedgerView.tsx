import React, { useMemo, useState } from 'react';
import {
  Calendar,
  Download,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PurchaseOrder } from '../types/purchaseOrders';
import { PaymentTransaction } from '../types/payment';
import { PartyRecord } from '../types/partyManagement';
import type { VendorBillRecord } from './PurchaseReceivingView';
import {
  DebitCreditNoteRecord,
  DebitCreditVoucherType,
} from '../types/debitCredit';
import { buildDebitCreditLedger } from '../utils/debitCreditLedger';
import { formatINR } from '../utils/purchaseOrders';
import { formatAttributionTimestamp } from '../utils/auditTrail';
import { generateReportCsv } from '../utils/reports';

import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';
import { SearchablePicker } from './SearchablePicker';

interface DebitCreditLedgerViewProps {
  purchaseOrders: PurchaseOrder[];
  vendorBills: VendorBillRecord[];
  paymentTransactions: PaymentTransaction[];
  debitCreditNotes: DebitCreditNoteRecord[];
  partyList: PartyRecord[];
  currentUser: ERPUser | { id: string; name: string; role: string };
  canCreateNote?: boolean;
  canDeleteNote?: boolean;
  /** Optional lock to a single vendor/PO when embedded compactly inside PO View */
  embeddedVendorName?: string;
  embeddedPoNumber?: string;
  onCreateNote?: (note: DebitCreditNoteRecord) => void;
  onDeleteNote?: (noteId: string) => void;
}

const VOUCHER_TYPES: Array<'ALL' | DebitCreditVoucherType> = [
  'ALL',
  'PO',
  'Payment',
  'Debit Note',
  'Credit Note',
];

function formatLedgerMoney(val: number): string {
  return `₹${Math.abs(val).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export const DebitCreditLedgerView: React.FC<DebitCreditLedgerViewProps> = ({
  purchaseOrders,
  vendorBills,
  paymentTransactions,
  debitCreditNotes,
  partyList,
  currentUser,
  canCreateNote = true,
  canDeleteNote = false,
  embeddedVendorName,
  embeddedPoNumber,
  onCreateNote,
  onDeleteNote,
}) => {
  const erpUser = currentUser as ERPUser | undefined;
  const canCreateEffective =
    canCreateNote && (erpUser ? hasPermission(erpUser, 'debit_credit_notes.notes.add') : true);
  const canDeleteEffective =
    canDeleteNote && (erpUser ? hasPermission(erpUser, 'debit_credit_notes.notes.delete') : false);
  const canDownloadEffective = erpUser
    ? hasPermission(erpUser, 'debit_credit_notes.notes.download')
    : true;

  const isEmbedded = Boolean(embeddedVendorName);
  const [selectedVendor, setSelectedVendor] = useState<string>(embeddedVendorName || 'ALL');
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [voucherType, setVoucherType] = useState<'ALL' | DebitCreditVoucherType>('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Create Note modal state
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [noteType, setNoteType] = useState<'Debit Note' | 'Credit Note'>('Debit Note');
  const [noteDate, setNoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [noteParty, setNoteParty] = useState(embeddedVendorName || '');
  const [notePoRef, setNotePoRef] = useState(embeddedPoNumber || '');
  const [noteAmount, setNoteAmount] = useState('');
  const [noteParticulars, setNoteParticulars] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const activeVendor = embeddedVendorName || (selectedVendor === 'ALL' ? undefined : selectedVendor);

  const vendorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const p of partyList) if (p.name) set.add(p.name);
    for (const po of purchaseOrders) if (po.vendorName) set.add(po.vendorName);
    for (const b of vendorBills) if (b.vendorName) set.add(b.vendorName);
    for (const n of debitCreditNotes) if (n.partyName) set.add(n.partyName);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [partyList, purchaseOrders, vendorBills, debitCreditNotes]);

  const ledger = useMemo(
    () =>
      buildDebitCreditLedger({
        purchaseOrders,
        vendorBills,
        paymentTransactions,
        debitCreditNotes,
        vendorName: activeVendor,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        search,
        voucherType,
        statusFilter,
      }),
    [
      purchaseOrders,
      vendorBills,
      paymentTransactions,
      debitCreditNotes,
      activeVendor,
      dateFrom,
      dateTo,
      search,
      voucherType,
      statusFilter,
    ]
  );

  const handleOpenCreateModal = (type: 'Debit Note' | 'Credit Note') => {
    setNoteType(type);
    setNoteDate(new Date().toISOString().slice(0, 10));
    setNoteParty(embeddedVendorName || (selectedVendor !== 'ALL' ? selectedVendor : vendorOptions[0] || ''));
    setNotePoRef(embeddedPoNumber || '');
    setNoteAmount('');
    setNoteParticulars('');
    setNoteError(null);
    setIsNoteModalOpen(true);
  };

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(noteAmount);
    if (!noteParty.trim()) {
      setNoteError('Please select or enter a Vendor / Party.');
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setNoteError('Amount must be greater than 0.');
      return;
    }
    if (!noteParticulars.trim()) {
      setNoteError('Please enter particulars / reason for this note.');
      return;
    }

    const prefix = noteType === 'Debit Note' ? 'DN' : 'CN';
    const seq = debitCreditNotes.filter((n) => n.noteType === noteType).length + 1;
    const record: DebitCreditNoteRecord = {
      id: `dcn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      voucherNo: `${prefix}-${String(seq).padStart(3, '0')}`,
      noteType,
      date: noteDate || new Date().toISOString().slice(0, 10),
      partyName: noteParty.trim(),
      linkedPoNumber: notePoRef.trim() || undefined,
      particulars: noteParticulars.trim(),
      amount: Math.round(amt * 100) / 100,
      status: 'Posted',
      createdBy: currentUser?.name || 'Admin',
      createdByRole: currentUser?.role || 'Staff',
      createdAt: new Date().toISOString(),
    };
    onCreateNote?.(record);
    setIsNoteModalOpen(false);
  };

  const handleExportCsv = () => {
    const csv = generateReportCsv(
      [
        'Date',
        'Voucher / Ref No.',
        'Vendor / Party',
        'Particulars',
        'Voucher Type',
        'Status',
        'Debit (INR)',
        'Credit (INR)',
        'Running Balance (INR)',
        'Dr/Cr',
        'Created By',
      ],
      ledger.rows.map((r) => [
        r.date,
        r.voucherNo,
        r.partyName,
        r.particulars,
        r.voucherType,
        r.status,
        r.debitAmount.toFixed(2),
        r.creditAmount.toFixed(2),
        Math.abs(r.runningBalance).toFixed(2),
        r.balanceSide,
        r.createdBy || '',
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `debit-credit-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className={isEmbedded ? 'space-y-3.5' : 'space-y-5 max-w-[1400px] mx-auto'}>
      {/* Standalone Module Header */}
      {!isEmbedded && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/90">
          <div>
            <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
              Debit &amp; Credit Ledger
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canCreateEffective && onCreateNote && (
              <>
                <button
                  type="button"
                  onClick={() => handleOpenCreateModal('Debit Note')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Debit Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCreateModal('Credit Note')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold shadow-xs cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Credit Note</span>
                </button>
              </>
            )}
            {canDownloadEffective && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Compact Debit-Credit Summary Bar (Color Coded: Green Credit, Red Debit) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            Opening Balance
          </div>
          <div
            className={`text-base sm:text-lg font-bold font-mono tabular-nums mt-1 ${
              ledger.openingBalance >= 0 ? 'text-[#115e38]' : 'text-rose-700'
            }`}
          >
            {formatLedgerMoney(ledger.openingBalance)}{' '}
            <span className="text-[11px] font-semibold">
              {ledger.openingBalance >= 0 ? 'Cr' : 'Dr'}
            </span>
          </div>
        </div>

        <div className="bg-rose-50/50 border border-rose-200/80 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-rose-700">
            Total Debit (Dr)
          </div>
          <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-rose-700 mt-1">
            {formatLedgerMoney(ledger.totalDebit)}
          </div>
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[#115e38]">
            Total Credit (Cr)
          </div>
          <div className="text-base sm:text-lg font-bold font-mono tabular-nums text-[#115e38] mt-1">
            {formatLedgerMoney(ledger.totalCredit)}
          </div>
        </div>

        <div
          className={`rounded-xl p-3.5 border shadow-2xs ${
            ledger.closingSide === 'Cr'
              ? 'bg-emerald-50/80 border-emerald-300'
              : 'bg-rose-50/80 border-rose-300'
          }`}
        >
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">
            Current Closing Balance
          </div>
          <div
            className={`text-base sm:text-lg font-extrabold font-mono tabular-nums mt-1 ${
              ledger.closingSide === 'Cr' ? 'text-[#115e38]' : 'text-rose-700'
            }`}
          >
            {formatLedgerMoney(ledger.closingBalance)}{' '}
            <span className="text-xs font-bold">{ledger.closingSide}</span>
          </div>
        </div>
      </div>

      {/* Quick Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2.5 shadow-2xs">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            aria-label="Search by PO or voucher number"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PO / Voucher No. or particulars..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
          />
        </div>

        {!isEmbedded && (
          <SearchablePicker
            ariaLabel="Filter by vendor"
            value={selectedVendor}
            onChange={(val) => setSelectedVendor(val || 'ALL')}
            options={[
              { value: 'ALL', label: 'All Vendors' },
              ...vendorOptions.map((v) => ({ value: v, label: v, group: 'Vendor' })),
            ]}
            searchPlaceholder="Search vendor..."
            headerLabel="Filter by Vendor"
            size="sm"
            className="min-w-[180px]"
          />
        )}

        <select
          aria-label="Filter by voucher type"
          value={voucherType}
          onChange={(e) => setVoucherType(e.target.value as 'ALL' | DebitCreditVoucherType)}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 cursor-pointer"
        >
          {VOUCHER_TYPES.map((t) => (
            <option key={t} value={t}>
              {t === 'ALL' ? 'All Voucher Types' : t}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 cursor-pointer"
        >
          <option value="ALL">All Statuses</option>
          <option value="Posted">Posted</option>
          <option value="Settled">Settled</option>
          <option value="Pending Approval">Pending Approval</option>
          <option value="Completed">Completed</option>
          <option value="Closed">Closed</option>
        </select>

        <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <Calendar className="w-3.5 h-3.5 text-slate-400" />
          <input
            type="date"
            aria-label="Ledger from date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-2 py-1 text-xs border border-slate-200 rounded-lg text-slate-700"
          />
          <span>–</span>
          <input
            type="date"
            aria-label="Ledger to date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-2 py-1 text-xs border border-slate-200 rounded-lg text-slate-700"
          />
        </div>

        {isEmbedded && canCreateEffective && onCreateNote && (
          <button
            type="button"
            onClick={() => handleOpenCreateModal('Debit Note')}
            className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-lg text-[11px] font-semibold cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Add Note</span>
          </button>
        )}
      </div>

      {/* Ledger Statement Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[760px] text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 font-semibold text-[11px]">
                <th className="py-2.5 px-3.5 whitespace-nowrap">Date</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Voucher / Ref No.</th>
                <th className="py-2.5 px-3">Particulars</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Voucher Type</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Debit Amount</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Credit Amount</th>
                <th className="py-2.5 px-3.5 text-right whitespace-nowrap">Running Balance</th>
                {canDeleteEffective && onDeleteNote && !isEmbedded && (
                  <th className="py-2.5 px-3 text-center whitespace-nowrap">Action</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ledger.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={canDeleteEffective && onDeleteNote && !isEmbedded ? 8 : 7}
                    className="py-12 text-center text-slate-500"
                  >
                    No ledger transactions found for this filter.
                  </td>
                </tr>
              ) : (
                ledger.rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-3.5 font-mono text-slate-600 whitespace-nowrap">
                      {row.date}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      {row.voucherNo}
                    </td>
                    <td className="py-2.5 px-3 text-slate-700">
                      <div className="font-medium text-slate-900">{row.particulars}</div>
                      <div className="text-[10px] text-slate-400">
                        {!isEmbedded ? `${row.partyName} · ` : ''}
                        {row.createdBy ? `By ${row.createdBy}` : row.status}
                        {row.createdAt ? ` · ${formatAttributionTimestamp(row.createdAt)}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                          row.voucherType === 'PO'
                            ? 'bg-emerald-50 text-[#115e38] border-emerald-200'
                            : row.voucherType === 'Payment'
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : row.voucherType === 'Debit Note'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        }`}
                      >
                        {row.voucherType}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-rose-700 whitespace-nowrap">
                      {row.debitAmount > 0 ? formatINR(row.debitAmount) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#115e38] whitespace-nowrap">
                      {row.creditAmount > 0 ? formatINR(row.creditAmount) : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-3.5 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                        row.balanceSide === 'Cr' ? 'text-[#115e38]' : 'text-rose-700'
                      }`}
                    >
                      {formatLedgerMoney(row.runningBalance)}{' '}
                      <span className="text-[10px]">{row.balanceSide}</span>
                    </td>
                    {canDeleteEffective && onDeleteNote && !isEmbedded && (
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {row.sourceNoteId ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTargetId(row.sourceNoteId!)}
                            aria-label={`Delete ${row.voucherNo}`}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg text-[11px] font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-300">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Debit / Credit Note Modal */}
      {isNoteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-dcn-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px]"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 id="create-dcn-title" className="text-sm font-bold text-slate-900">
                Create {noteType}
              </h2>
              <button
                type="button"
                onClick={() => setIsNoteModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveNote} className="p-5 space-y-3.5 text-xs">
              {noteError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {noteError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Note Type</label>
                  <select
                    value={noteType}
                    onChange={(e) => setNoteType(e.target.value as 'Debit Note' | 'Credit Note')}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  >
                    <option value="Debit Note">Debit Note (Dr)</option>
                    <option value="Credit Note">Credit Note (Cr)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    value={noteDate}
                    onChange={(e) => setNoteDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Vendor / Party</label>
                <SearchablePicker
                  value={noteParty}
                  onChange={(val) => setNoteParty(val)}
                  options={vendorOptions.map((v) => ({ value: v, label: v, group: 'Vendor / Party' }))}
                  emptyOptionLabel="Select vendor..."
                  placeholder="Select vendor..."
                  searchPlaceholder="Search vendor / party..."
                  headerLabel="Select Vendor / Party"
                  allowClear
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Linked PO No. (Optional)</label>
                  <input
                    type="text"
                    value={notePoRef}
                    onChange={(e) => setNotePoRef(e.target.value)}
                    placeholder="e.g. PO-101"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={noteAmount}
                    onChange={(e) => setNoteAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Particulars / Reason</label>
                <textarea
                  rows={2}
                  value={noteParticulars}
                  onChange={(e) => setNoteParticulars(e.target.value)}
                  placeholder="Rate differential, return claim, or credit adjustment..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <span className="text-[11px] text-slate-400">
                  Created by: <strong className="text-slate-600">{currentUser?.name || 'Admin'}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsNoteModalOpen(false)}
                    className="px-3.5 py-2 border border-slate-200 rounded-lg font-semibold text-slate-600 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-lg font-semibold cursor-pointer"
                  >
                    Post Note
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Delete Confirmation Modal for Debit/Credit Note */}
      {deleteTargetId && canDeleteEffective && onDeleteNote && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px]"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Delete Debit / Credit Note?</h3>
            <p className="text-xs text-slate-600">
              This will remove the note from active ledgers and permanently record the deletion in the Audit Trail.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetId(null)}
                className="px-3.5 py-2 text-xs font-semibold border border-slate-200 rounded-lg text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteNote(deleteTargetId);
                  setDeleteTargetId(null);
                }}
                className="px-4 py-2 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
              >
                Delete Note
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
