import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Check,
  AlertTriangle,
  Wallet,
  ReceiptText,
  Calendar,
  CreditCard,
  FileText,
  CheckCircle2,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  Printer,
} from 'lucide-react';
import {
  LedgerEntryType,
  PaymentLedgerRow,
  PaymentMode,
  RecordPaymentFormInput,
} from '../types/payment';
import {
  PAYMENT_MODES,
  validatePaymentTransactionInput,
} from '../utils/paymentLedger';
import { formatINR } from '../utils/purchaseOrders';
import { PartyRecord } from '../types/partyManagement';
import { downloadPaymentReceiptPdf } from '../utils/erpPdfGenerator';
import { SearchablePicker } from './SearchablePicker';
import { formatAttributionTimestamp } from '../utils/auditTrail';

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialEntryType: LedgerEntryType;
  initialRow?: PaymentLedgerRow | null;
  allRows: PaymentLedgerRow[];
  partyList: PartyRecord[];
  onSubmit: (input: RecordPaymentFormInput, targetRow: PaymentLedgerRow) => void;
}

function getTodayIso(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const RecordPaymentModal: React.FC<RecordPaymentModalProps> = ({
  isOpen,
  onClose,
  initialEntryType,
  initialRow,
  allRows,
  partyList,
  onSubmit,
}) => {
  const [entryType, setEntryType] = useState<LedgerEntryType>(initialEntryType);
  const [partyName, setPartyName] = useState('');
  const [docId, setDocId] = useState('');
  const [paymentDate, setPaymentDate] = useState(getTodayIso());
  const [amountStr, setAmountStr] = useState('');
  const [isAdvance, setIsAdvance] = useState(false);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const type = initialRow ? initialRow.entryType : initialEntryType;
    setEntryType(type);
    setPaymentDate(getTodayIso());
    setIsAdvance(false);
    setPaymentMode('UPI');
    setReferenceNo('');
    setRemarks('');
    setErrorMsg(null);

    if (initialRow) {
      setPartyName(initialRow.partyName);
      setDocId(initialRow.id);
      setAmountStr(initialRow.balanceDue > 0 ? String(initialRow.balanceDue) : '');
    } else {
      // Pick first pending doc of that type if available so user can still pick or switch freely
      const firstPending = allRows.find(
        (r) => r.entryType === type && r.balanceDue > 0
      );
      if (firstPending) {
        setPartyName(firstPending.partyName);
        setDocId(firstPending.id);
        setAmountStr(String(firstPending.balanceDue));
      } else {
        setPartyName('');
        setDocId('');
        setAmountStr('');
      }
    }
  }, [isOpen, initialEntryType, initialRow, allRows]);

  // Available parties combining Master Party Directory and Ledger Parties
  const availableParties = useMemo(() => {
    const set = new Set<string>();
    for (const r of allRows) {
      if (r.entryType === entryType && r.partyName) {
        set.add(r.partyName);
      }
    }
    for (const p of partyList) {
      if (p.status !== 'Active') continue;
      if (
        entryType === 'Vendor' &&
        (p.partyType === 'Vendor' || p.partyType === 'Both' || p.partyType === 'Customer')
      ) {
        set.add(p.name);
      } else if (entryType === 'Sale Order' || entryType === 'Debit Note') {
        set.add(p.name);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allRows, partyList, entryType]);

  // Bills / Invoices for current entryType (filtered by selected party if selected)
  const matchingDocuments = useMemo(() => {
    return allRows.filter((r) => {
      if (r.entryType !== entryType) return false;
      if (partyName && r.partyName !== partyName) return false;
      return true;
    });
  }, [allRows, entryType, partyName]);

  const selectedDoc = useMemo(
    () => allRows.find((r) => r.id === docId),
    [allRows, docId]
  );

  if (!isOpen) return null;

  const isVendorPayment = entryType === 'Vendor';
  const isDebitNote = entryType === 'Debit Note';

  const handlePartyChange = (nextParty: string) => {
    setPartyName(nextParty);
    setErrorMsg(null);
    const docsForParty = allRows.filter(
      (r) => r.entryType === entryType && (!nextParty || r.partyName === nextParty)
    );
    const preferred =
      docsForParty.find((r) => r.balanceDue > 0) || docsForParty[0] || null;
    if (preferred) {
      setDocId(preferred.id);
      setAmountStr(preferred.balanceDue > 0 ? String(preferred.balanceDue) : '');
    } else {
      setDocId('');
      setAmountStr('');
    }
  };

  const handleDocChange = (nextDocId: string) => {
    setDocId(nextDocId);
    setErrorMsg(null);
    const doc = allRows.find((r) => r.id === nextDocId);
    if (doc) {
      setPartyName(doc.partyName);
      setAmountStr(doc.balanceDue > 0 ? String(doc.balanceDue) : '');
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amountStr);
    const input: RecordPaymentFormInput = {
      entryType,
      partyName,
      docId,
      paymentDate,
      amount: numericAmount,
      isAdvance,
      paymentMode,
      referenceNo,
      remarks,
    };

    const validation = validatePaymentTransactionInput(input, selectedDoc);
    if (!validation.valid || !selectedDoc) {
      setErrorMsg(validation.error || 'Please check the payment details.');
      return;
    }

    onSubmit(input, selectedDoc);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="record-payment-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0D5C46] text-white flex items-center justify-center shrink-0">
              {isVendorPayment ? (
                <ArrowUpRight className="w-4 h-4" />
              ) : (
                <ArrowDownLeft className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="record-payment-modal-title"
                className="text-base font-bold text-slate-900 leading-tight"
              >
                {isVendorPayment
                  ? 'Record Vendor Payment'
                  : isDebitNote
                  ? 'Record Debit Note Settlement'
                  : 'Record Sales Receipt'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {isVendorPayment
                  ? 'Accounts Payable · Vendor Bill'
                  : isDebitNote
                  ? 'Debit Note Adjustment · Recovery / Settlement'
                  : 'Accounts Receivable · Sales Invoice'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto p-6 space-y-4" noValidate>
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Selected Doc Summary Strip */}
          {selectedDoc && (
            <div className="p-3.5 rounded-xl bg-[#f4faf7] border border-emerald-200/80 grid grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Total Amount
                </div>
                <div className="font-mono font-bold text-slate-900 mt-0.5">
                  {formatINR(selectedDoc.totalAmount)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {isVendorPayment ? 'Paid So Far' : isDebitNote ? 'Settled So Far' : 'Received So Far'}
                </div>
                <div className="font-mono font-bold text-[#0D5C46] mt-0.5">
                  {formatINR(selectedDoc.paidAmount)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Balance Due
                </div>
                <div className="font-mono font-bold text-amber-700 mt-0.5">
                  {formatINR(selectedDoc.balanceDue)}
                </div>
              </div>
            </div>
          )}

          {/* Party Selector */}
          <div>
            <label
              htmlFor="payment-party-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {isVendorPayment
                ? 'Vendor / Supplier'
                : isDebitNote
                ? 'Party (Vendor / Customer)'
                : 'Customer / Party'}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <SearchablePicker
              id="payment-party-select"
              value={partyName}
              onChange={(val) => handlePartyChange(val)}
              options={availableParties.map((name) => {
                const match = partyList.find((p) => p.name === name);
                return {
                  value: name,
                  label: name,
                  code: match?.code || undefined,
                  group: match?.partyType || undefined,
                  subtitle: match?.phoneNumber || undefined,
                };
              })}
              emptyOptionLabel={`Select ${isVendorPayment ? 'vendor' : isDebitNote ? 'party' : 'customer'}...`}
              placeholder={`Select ${isVendorPayment ? 'vendor' : isDebitNote ? 'party' : 'customer'}...`}
              searchPlaceholder="Search party by name, code, or group..."
              headerLabel={isVendorPayment ? 'Select Vendor' : isDebitNote ? 'Select Party' : 'Select Customer'}
              allowClear
              buttonClassName="w-full min-h-[44px] sm:min-h-[40px] px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-1 focus:ring-[#0D5C46] focus:border-[#0D5C46] cursor-pointer"
            />
          </div>

          {/* Pending Bill / Invoice Selector */}
          <div>
            <label
              htmlFor="payment-doc-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {isVendorPayment
                ? 'Pending Vendor Bill / Voucher'
                : isDebitNote
                ? 'Pending Debit Note'
                : 'Pending Sales Invoice / SO'}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <SearchablePicker
              id="payment-doc-select"
              value={docId}
              onChange={(val) => handleDocChange(val)}
              options={matchingDocuments.map((doc) => ({
                value: doc.id,
                label: doc.docNumber,
                code: doc.sourceRef || undefined,
                group: doc.status || undefined,
                meta: `Due: ${formatINR(doc.balanceDue)}`,
                searchText: `${doc.docNumber} ${doc.sourceRef} ${doc.status} ${doc.partyName}`,
              }))}
              emptyOptionLabel="Select bill / invoice..."
              placeholder="Select bill / invoice..."
              searchPlaceholder="Search bill, invoice, or reference..."
              headerLabel="Select Pending Bill / Invoice"
              allowClear
              buttonClassName="w-full min-h-[44px] sm:min-h-[40px] px-3.5 py-2 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-1 focus:ring-[#0D5C46] focus:border-[#0D5C46] cursor-pointer"
            />
          </div>

          {/* Date & Payment Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="payment-date-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Payment Date <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  id="payment-date-input"
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#0D5C46] focus:border-[#0D5C46]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="payment-amount-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Payment Amount (₹) <span className="text-rose-500">*</span>
                </label>
                {selectedDoc && selectedDoc.balanceDue > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setAmountStr(String(selectedDoc.balanceDue));
                      setErrorMsg(null);
                    }}
                    className="text-[11px] font-semibold text-[#0D5C46] hover:underline cursor-pointer"
                  >
                    Fill Full Due
                  </button>
                )}
              </div>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500">
                  ₹
                </span>
                <input
                  id="payment-amount-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amountStr}
                  onChange={(e) => {
                    setAmountStr(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="0.00"
                  className="w-full pl-7 pr-3.5 py-2.5 text-xs font-mono font-semibold bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#0D5C46] focus:border-[#0D5C46]"
                />
              </div>
            </div>
          </div>

          {/* Mark as Advance Toggle */}
          <label className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isAdvance}
              onChange={(e) => {
                setIsAdvance(e.target.checked);
                if (errorMsg) setErrorMsg(null);
              }}
              className="w-4 h-4 rounded border-slate-300 accent-[#0D5C46] cursor-pointer"
            />
            <span className="text-xs text-slate-700">
              <span className="font-semibold text-slate-900">Mark as Advance</span> — allow
              recording an amount higher than current Balance Due
            </span>
          </label>

          {/* Payment Mode & Reference / UTR */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="payment-mode-select"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Payment Mode
              </label>
              <select
                id="payment-mode-select"
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-1 focus:ring-[#0D5C46] focus:border-[#0D5C46] cursor-pointer"
              >
                {PAYMENT_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="payment-reference-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Reference / UTR No.
              </label>
              <input
                id="payment-reference-input"
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="e.g. UTR26121099812 / CHQ-402"
                className="w-full px-3.5 py-2.5 text-xs font-mono bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#0D5C46] focus:border-[#0D5C46]"
              />
            </div>
          </div>

          {/* Remarks */}
          <div>
            <label
              htmlFor="payment-remarks-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Remarks (Optional)
            </label>
            <input
              id="payment-remarks-input"
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder={
                isVendorPayment
                  ? 'e.g. Settled via company current account'
                  : 'e.g. Received via customer NEFT transfer'
              }
              className="w-full px-3.5 py-2.5 text-xs bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#0D5C46] focus:border-[#0D5C46]"
            />
          </div>

          {/* Footer Buttons */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0D5C46] hover:bg-[#094635] rounded-xl shadow-xs cursor-pointer transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>
                {isVendorPayment
                  ? 'Confirm Payment'
                  : isDebitNote
                  ? 'Confirm Settlement'
                  : 'Confirm Receipt'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface PaymentVoucherDetailsModalProps {
  row: PaymentLedgerRow | null;
  activeCompany?: import('../types/companyDetails').CompanyDetailProfile;
  canRecordMore?: boolean;
  canDownloadPdf?: boolean;
  canPrint?: boolean;
  onClose: () => void;
  onRecordMore: (row: PaymentLedgerRow) => void;
}

export const PaymentVoucherDetailsModal: React.FC<PaymentVoucherDetailsModalProps> = ({
  row,
  activeCompany,
  canRecordMore = true,
  canDownloadPdf = true,
  canPrint = true,
  onClose,
  onRecordMore,
}) => {
  if (!row) return null;
  const isVendor = row.entryType === 'Vendor';
  const isDebitNote = row.entryType === 'Debit Note';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="voucher-details-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-[#0D5C46] flex items-center justify-center shrink-0">
              {isVendor ? <Wallet className="w-4 h-4" /> : <ReceiptText className="w-4 h-4" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  id="voucher-details-modal-title"
                  className="text-base font-bold font-mono text-slate-900"
                >
                  {row.docNumber}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                    row.status === 'Paid'
                      ? 'bg-emerald-50 text-[#166534] border-emerald-200'
                      : row.status === 'Partial Paid'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  {row.status === 'Paid' ? (
                    <CheckCircle2 className="w-3 h-3" />
                  ) : (
                    <Clock className="w-3 h-3" />
                  )}
                  {row.status}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {row.subLabel} · Ref: {row.sourceRef}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close voucher details modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Document Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#f8fafc] border border-slate-200 rounded-xl p-4 text-xs">
            <div className="col-span-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Party ({isVendor ? 'Vendor' : isDebitNote ? 'Debit Note Party' : 'Customer'})
              </div>
              <div className="font-bold text-slate-900 mt-1">{row.partyName}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Document Date
              </div>
              <div className="font-mono font-semibold text-slate-800 mt-1 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-slate-400" />
                {row.date}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                GST ({row.gstPercent}%)
              </div>
              <div className="font-mono font-semibold text-slate-800 mt-1">
                {formatINR(row.gstAmount)}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200/70">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Total Amount
              </div>
              <div className="font-mono font-bold text-slate-900 mt-1">
                {formatINR(row.totalAmount)}
              </div>
            </div>
            <div className="pt-2 border-t border-slate-200/70">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                {isVendor ? 'Total Paid' : isDebitNote ? 'Total Settled' : 'Total Received'}
              </div>
              <div className="font-mono font-bold text-[#0D5C46] mt-1">
                {formatINR(row.paidAmount)}
              </div>
            </div>
            <div className="pt-2 border-t border-slate-200/70">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Balance Due
              </div>
              <div
                className={`font-mono font-bold mt-1 ${
                  row.balanceDue > 0 ? 'text-amber-700' : 'text-[#166534]'
                }`}
              >
                {formatINR(row.balanceDue)}
              </div>
            </div>
            <div className="pt-2 border-t border-slate-200/70">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                Transactions
              </div>
              <div className="font-mono font-semibold text-slate-800 mt-1">
                {row.transactions.length} recorded
              </div>
            </div>
          </div>

          {/* Transaction History */}
          <div>
            <h3 className="text-xs font-bold text-slate-900 mb-2.5 flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#0D5C46]" />
              <span>
                {isVendor
                  ? 'Recorded Payment History'
                  : isDebitNote
                  ? 'Recorded Settlement History'
                  : 'Recorded Receipt History'}
              </span>
            </h3>

            {row.transactions.length > 0 ? (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] text-xs text-left">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 px-4">Date</th>
                        <th className="py-2.5 px-3">Mode</th>
                        <th className="py-2.5 px-3">Reference / UTR</th>
                        <th className="py-2.5 px-3">Recorded By</th>
                        <th className="py-2.5 px-3">Remarks</th>
                        <th className="py-2.5 px-4 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {row.transactions.map((tx) => (
                        <tr key={tx.id}>
                          <td className="py-2.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                            <div>{tx.paymentDate}</div>
                            {tx.createdAt && (
                              <div className="text-[10px] text-slate-400">
                                {formatAttributionTimestamp(tx.createdAt)}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700">
                              {tx.paymentMode}
                            </span>
                            {tx.isAdvance && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-semibold text-blue-700">
                                Advance
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600">
                            {tx.referenceNo || '—'}
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                            <div className="font-semibold">{tx.createdBy || 'System'}</div>
                            {tx.createdByRole && (
                              <div className="text-[10px] text-slate-400">{tx.createdByRole}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-slate-500">{tx.remarks || '—'}</td>
                          <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-[#0D5C46] whitespace-nowrap">
                            {formatINR(tx.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                <FileText className="w-5 h-5 mx-auto mb-1.5 text-slate-300" />
                No payments recorded yet for this document.
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              Created by:{' '}
              <strong className="text-slate-800">
                {row.transactions[0]?.createdBy || row.createdBy || 'System'}
              </strong>
            </span>
            <span className="font-mono">
              {activeCompany?.companyName || 'SHOBHIT SALES AGENCIES'}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-[#f8fafc] flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          {row.balanceDue > 0 ? (
            canRecordMore ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onRecordMore(row);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0D5C46] hover:bg-[#094635] rounded-lg shadow-xs cursor-pointer"
              >
                {isVendor
                  ? '+ Record Payment'
                  : isDebitNote
                  ? '+ Record Settlement'
                  : '+ Record Receipt'}
              </button>
            ) : (
              <div />
            )
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#166534]">
              <CheckCircle2 className="w-4 h-4" />
              Fully Settled
            </span>
          )}
          <div className="flex items-center gap-2">
            {canDownloadPdf && (
              <button
                type="button"
                onClick={() =>
                  downloadPaymentReceiptPdf(
                    row,
                    null,
                    row.transactions[0]?.createdBy || row.createdBy || 'Admin',
                    activeCompany
                  )
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Receipt PDF</span>
              </button>
            )}
            {canPrint && (
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
