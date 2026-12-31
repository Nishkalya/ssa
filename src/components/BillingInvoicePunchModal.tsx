import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Download,
  FileCode2,
  Loader2,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  BillingReconciliationRow,
  TallyConnectionDiagnostic,
  TallySyncStatus,
} from '../types/billingTally';
import {
  canPunchBillingRow,
  DUPLICATE_TALLY_VOUCHER_MESSAGE,
  generateTallyPrimeXml,
} from '../utils/billingTally';
import { formatINR } from '../utils/purchaseOrders';
import { formatAttributionTimestamp } from '../utils/auditTrail';

export interface ModalPunchFeedback {
  state: 'idle' | 'loading' | 'success' | 'error';
  message: string;
  detail?: string;
  code?: string;
  fallbackDownloaded?: boolean;
  diagnostic?: TallyConnectionDiagnostic;
}

interface BillingInvoicePunchModalProps {
  row: BillingReconciliationRow;
  rowIndex: number;
  totalRows: number;
  tallyCompanyName: string;
  cloudConnected: boolean;
  providerName: string;
  isPushingTally: boolean;
  punchFeedback: ModalPunchFeedback;
  canVerify?: boolean;
  canPunch?: boolean;
  canDownload?: boolean;
  onClose: () => void;
  onNavigateRow: (direction: 'prev' | 'next') => void;
  onVerifyVoucher: (row: BillingReconciliationRow) => void;
  onPunchRow: (row: BillingReconciliationRow) => Promise<void> | void;
  onDownloadRowFile: (row: BillingReconciliationRow, format: 'xml' | 'json') => void;
}

function getStatusPillClass(status: TallySyncStatus): string {
  switch (status) {
    case 'Punched to Tally':
      return 'bg-emerald-50 text-[#115e38] border-emerald-200';
    case 'Verified':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'Mismatch':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Pending':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

export const BillingInvoicePunchModal: React.FC<BillingInvoicePunchModalProps> = ({
  row,
  rowIndex,
  totalRows,
  tallyCompanyName,
  cloudConnected,
  providerName,
  isPushingTally,
  punchFeedback,
  canVerify = true,
  canPunch = true,
  canDownload = true,
  onClose,
  onNavigateRow,
  onVerifyVoucher,
  onPunchRow,
  onDownloadRowFile,
}) => {
  const [showXmlPayload, setShowXmlPayload] = useState(false);

  const isDuplicateInTally = Boolean(row.duplicateInTally);
  const isEligibleToPunch = canPunchBillingRow(row);
  const isPunched = row.syncStatus === 'Punched to Tally';
  const isMismatch =
    row.syncStatus === 'Mismatch' ||
    row.matchState === 'Mismatch' ||
    row.matchState === 'Missing in Cloud';
  const hasUnresolvedMismatch = isMismatch && !isEligibleToPunch;

  const lineItems = useMemo(() => {
    if (row.local.lineItems && row.local.lineItems.length > 0) {
      return row.local.lineItems;
    }
    return [
      {
        id: `${row.id}-summary-line`,
        itemCode: row.local.voucherNo,
        itemName: row.local.narration || `${row.local.category} · ${row.local.partyName}`,
        uom: 'NOS',
        quantity: 1,
        rate: row.local.subtotal,
        taxableAmount: row.local.subtotal,
        gstPercent: row.local.gstPercent,
        gstAmount: row.local.gstAmount,
        lineTotal: row.local.totalAmount,
        referenceNo: row.local.sourceRef,
      },
    ];
  }, [row]);

  const xmlPreview = useMemo(() => {
    if (!showXmlPayload) return '';
    return generateTallyPrimeXml([row], tallyCompanyName);
  }, [row, showXmlPayload, tallyCompanyName]);

  // Modal keyboard navigation: Esc to close, Alt+Left / Alt+Right for prev/next bill
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.altKey && e.key === 'ArrowLeft' && rowIndex > 0) {
        e.preventDefault();
        onNavigateRow('prev');
      } else if (e.altKey && e.key === 'ArrowRight' && rowIndex < totalRows - 1) {
        e.preventDefault();
        onNavigateRow('next');
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, onNavigateRow, rowIndex, totalRows]);

  // Reset XML drawer when switching invoice
  useEffect(() => {
    setShowXmlPayload(false);
  }, [row.id]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] p-2 sm:p-4 lg:p-6 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="billing-invoice-modal-title"
      data-testid="billing-invoice-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isPushingTally) {
          onClose();
        }
      }}
    >
      <div className="w-full h-full max-w-[1380px] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* TOP FULL-SCREEN MODAL HEADER */}
        <header className="px-5 py-4 border-b border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-700">{row.local.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-600">{row.local.date}</span>
              {row.local.sourceRef && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-500">{row.local.sourceRef}</span>
                </>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h2
                id="billing-invoice-modal-title"
                className="text-lg sm:text-xl font-bold text-slate-900 font-mono tracking-tight"
              >
                {row.local.voucherNo}
              </h2>
              <span className="text-sm sm:text-base font-semibold text-slate-700 truncate">
                {row.local.partyName}
              </span>
              <span
                data-testid="modal-voucher-status"
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-xs font-semibold ${getStatusPillClass(
                  row.syncStatus
                )}`}
              >
                {row.syncStatus}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {totalRows > 1 && (
              <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  disabled={rowIndex <= 0 || isPushingTally}
                  onClick={() => onNavigateRow('prev')}
                  aria-label="Previous invoice"
                  title="Previous invoice (Alt+Left)"
                  className="p-1.5 rounded-md text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="px-2 text-[11px] font-mono tabular-nums text-slate-600">
                  {rowIndex + 1} / {totalRows}
                </span>
                <button
                  type="button"
                  disabled={rowIndex >= totalRows - 1 || isPushingTally}
                  onClick={() => onNavigateRow('next')}
                  aria-label="Next invoice"
                  title="Next invoice (Alt+Right)"
                  className="p-1.5 rounded-md text-slate-600 hover:bg-white hover:text-slate-900 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              disabled={isPushingTally}
              aria-label="Close invoice view"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4" />
              <span>Close</span>
              <kbd className="hidden sm:inline-flex items-center px-1 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-500">
                Esc
              </kbd>
            </button>
          </div>
        </header>

        {/* SCROLLABLE FULL-SCREEN BODY */}
        <div className="flex-1 overflow-y-auto bg-slate-50/50 p-4 sm:p-6 space-y-5">
          {/* 1. GUIDED 3-STEP WORKFLOW & VERIFICATION / MISMATCH CHECK */}
          <section
            aria-label="Verification and mismatch status"
            className={`rounded-xl border p-4 ${
              hasUnresolvedMismatch
                ? 'bg-rose-50/70 border-rose-200'
                : isEligibleToPunch
                ? 'bg-emerald-50/60 border-emerald-200'
                : 'bg-amber-50/70 border-amber-200'
            }`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                {/* Simple 3-step guide */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                  <span className="text-[#115e38]">1. Review Line Items</span>
                  <span className="text-slate-400">→</span>
                  <span
                    className={
                      isEligibleToPunch
                        ? 'text-[#115e38]'
                        : hasUnresolvedMismatch
                        ? 'text-rose-700'
                        : 'text-amber-900'
                    }
                  >
                    2. {hasUnresolvedMismatch ? 'Resolve Mismatch & Verify' : 'Verify Invoice'}
                  </span>
                  <span className="text-slate-400">→</span>
                  <span className={isPunched ? 'text-[#115e38]' : 'text-slate-500'}>
                    3. Punch to Tally
                  </span>
                </div>

                {isDuplicateInTally && (
                  <div
                    className="flex items-start gap-2 text-xs text-amber-950"
                    data-testid="modal-duplicate-tally-banner"
                  >
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">{DUPLICATE_TALLY_VOUCHER_MESSAGE}</p>
                      <p className="text-amber-900/85 mt-0.5">
                        A Tally voucher with the same normalized number and date was found
                        {row.cloud?.voucherNo ? ` (Tally Voucher ${row.cloud.voucherNo})` : ''}.
                        Duplicate punching is disabled.
                      </p>
                    </div>
                  </div>
                )}

                {hasUnresolvedMismatch ? (
                  <div className="flex items-start gap-2 text-xs text-rose-900">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        {row.matchState === 'Missing in Cloud'
                          ? `Not yet found in ${providerName || 'Cloud ERP'} feed`
                          : `${row.diffs.length} mismatch check(s) require operator review`}
                      </p>
                      <p className="text-rose-800/90 mt-0.5">
                        Review the invoice line items and discrepancy summary below. Once confirmed,
                        mark this invoice verified to unlock Punch to Tally.
                      </p>
                    </div>
                  </div>
                ) : isDuplicateInTally ? null : isPunched ? (
                  <div className="flex items-start gap-2 text-xs text-emerald-950">
                    <CheckCircle2 className="w-4 h-4 text-[#115e38] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Punched to TallyPrime ({tallyCompanyName})</p>
                      <p className="text-emerald-900/80 mt-0.5">
                        Punched by {row.punchRecord?.punchedBy || 'Operator'}
                        {row.punchRecord?.punchedAt
                          ? ` · ${formatAttributionTimestamp(row.punchRecord.punchedAt)}`
                          : ''}
                        {row.punchRecord?.tallyRef ? ` · Ref ${row.punchRecord.tallyRef}` : ''}
                      </p>
                    </div>
                  </div>
                ) : isEligibleToPunch ? (
                  <div className="flex items-start gap-2 text-xs text-emerald-950">
                    <ShieldCheck className="w-4 h-4 text-[#115e38] shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">
                        Verification clear — ready to punch to TallyPrime
                      </p>
                      <p className="text-emerald-900/80 mt-0.5">
                        {row.punchRecord?.verifiedBy
                          ? `Verified by ${row.punchRecord.verifiedBy}${
                              row.punchRecord.verifiedAt
                                ? ` · ${formatAttributionTimestamp(row.punchRecord.verifiedAt)}`
                                : ''
                            }. `
                          : ''}
                        Inspect the line items below and click Punch to Tally when ready.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 text-xs text-amber-950">
                    <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold">Pending verification before punching to Tally</p>
                      <p className="text-amber-900/85 mt-0.5">
                        Confirm party details, line items, and GST totals below, then click Verify
                        Invoice to enable the Punch to Tally button.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {!isEligibleToPunch && canVerify && (!isDuplicateInTally || hasUnresolvedMismatch) && (
                <button
                  type="button"
                  data-testid="modal-verify-inline-btn"
                  onClick={() => onVerifyVoucher(row)}
                  className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                    hasUnresolvedMismatch
                      ? 'bg-rose-700 hover:bg-rose-800 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {hasUnresolvedMismatch ? 'Resolve Mismatch & Verify' : 'Mark Invoice Verified'}
                  </span>
                </button>
              )}
            </div>

            {/* Side-by-side Mismatch Details Table */}
            {cloudConnected && row.diffs.length > 0 && (
              <div className="mt-3 bg-white border border-rose-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-rose-50/60 border-b border-rose-200 text-[11px] font-semibold text-rose-900">
                      <th className="py-2 px-3">Check Field</th>
                      <th className="py-2 px-3">Local ERP Value</th>
                      <th className="py-2 px-3">Cloud / Tally Value</th>
                      <th className="py-2 px-3 text-right">Difference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-100">
                    {row.diffs.map((diff, idx) => (
                      <tr key={`${diff.field}-${idx}`}>
                        <td className="py-2 px-3 font-semibold text-slate-900">{diff.field}</td>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-800">
                          {diff.localValue}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-rose-700">
                          {diff.cloudValue}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-rose-700">
                          {diff.delta !== undefined
                            ? `${diff.delta > 0 ? '+' : ''}₹${diff.delta.toFixed(2)}`
                            : 'Needs review'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 2. LIVE PUNCH FEEDBACK (LOADING / SUCCESS / ERROR) INSIDE THE MODAL */}
          {punchFeedback.state !== 'idle' && (
            <div
              role={punchFeedback.state === 'error' ? 'alert' : 'status'}
              data-testid="modal-punch-feedback"
              className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                punchFeedback.state === 'loading'
                  ? 'bg-sky-50 border-sky-200 text-sky-950'
                  : punchFeedback.state === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-950'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {punchFeedback.state === 'loading' ? (
                  <Loader2 className="w-4 h-4 text-sky-700 animate-spin shrink-0 mt-0.5" />
                ) : punchFeedback.state === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#115e38] shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{punchFeedback.message}</span>
                    {punchFeedback.code && (
                      <span className="font-mono text-[10px] font-semibold opacity-80">
                        [{punchFeedback.code}]
                      </span>
                    )}
                  </div>
                  {punchFeedback.detail && (
                    <p className="mt-0.5 text-[11px] opacity-90 leading-snug">
                      {punchFeedback.detail}
                    </p>
                  )}
                </div>
              </div>

              {punchFeedback.state === 'error' && (canDownload || canPunch) && (
                <div className="flex items-center gap-2 shrink-0">
                  {canDownload && (
                    <button
                      type="button"
                      onClick={() => onDownloadRowFile(row, 'xml')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-900 hover:bg-rose-100/60 text-[11px] font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download XML</span>
                    </button>
                  )}
                  {canPunch && (
                    <button
                      type="button"
                      disabled={isPushingTally}
                      onClick={() => void onPunchRow(row)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#115e38] hover:bg-[#0d4a2c] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Retry Punch</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 3. UNIFIED 4-COLUMN INVOICE METADATA STRIP */}
          <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500">Party &amp; Tax Profile</div>
              <div className="mt-1 text-sm font-bold text-slate-900">{row.local.partyName}</div>
              <div className="mt-0.5 text-xs font-mono text-slate-600">
                GSTIN: {row.local.partyGstin || 'Not recorded'}
              </div>
              {row.local.deliveryAddress && (
                <div className="mt-1 text-[11px] text-slate-500 line-clamp-2">
                  {row.local.deliveryAddress}
                </div>
              )}
            </div>

            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500">Tally Voucher Mapping</div>
              <div className="mt-1 text-sm font-bold text-slate-900">
                {row.local.tallyVoucherType} Voucher
              </div>
              <div className="mt-0.5 text-xs text-slate-600">Company: {tallyCompanyName}</div>
              <div className="mt-0.5 text-[11px] font-mono text-slate-500">
                {row.local.referenceTags.map((t) => `${t.label}:${t.value}`).join(' · ') ||
                  row.local.sourceRef}
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500">Payment Settlement</div>
              <div className="mt-1 text-sm font-bold text-slate-900">{row.local.paymentStatus}</div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-600">
                Paid {formatINR(row.local.paidAmount)} · Due {formatINR(row.local.balanceDue)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {row.local.linkedPayments.length} linked payment entry(s)
              </div>
            </div>

            <div className="p-4">
              <div className="text-[11px] font-medium text-slate-500">Invoice Grand Total</div>
              <div className="mt-1 text-lg font-bold font-mono tabular-nums text-slate-900">
                {formatINR(row.local.totalAmount)}
              </div>
              <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-600">
                Taxable {formatINR(row.local.subtotal)} + GST {formatINR(row.local.gstAmount)}
              </div>
              <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
                CGST {formatINR(row.local.cgstAmount)} · SGST {formatINR(row.local.sgstAmount)}
              </div>
            </div>
          </div>

          {/* 4. COMPLETE LINE ITEMS TABLE */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Invoice Line Items ({lineItems.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Exact item quantities, rates, and GST values included in this voucher
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-600">
                Effective GST: {row.local.gstPercent}%
              </span>
            </div>

            <div className="overflow-x-auto">
              <table
                className="w-full text-left text-xs border-collapse"
                data-testid="modal-line-items-table"
              >
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th scope="col" className="py-2.5 px-3.5 w-10">#</th>
                    <th scope="col" className="py-2.5 px-3">Item Description</th>
                    <th scope="col" className="py-2.5 px-3">Code / Ref</th>
                    <th scope="col" className="py-2.5 px-3 text-right">Qty</th>
                    <th scope="col" className="py-2.5 px-3 text-right">Rate</th>
                    <th scope="col" className="py-2.5 px-3 text-right">Taxable Value</th>
                    <th scope="col" className="py-2.5 px-3 text-right">GST</th>
                    <th scope="col" className="py-2.5 px-3.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lineItems.map((item, idx) => (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3.5 font-mono text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">{item.itemName}</div>
                        {item.itemSize && (
                          <div className="text-[11px] text-slate-500">Pack / Size: {item.itemSize}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                        <div>{item.itemCode || '—'}</div>
                        {item.referenceNo && (
                          <div className="text-[10px] text-slate-400">{item.referenceNo}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {item.quantity.toLocaleString('en-IN')} {item.uom}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {formatINR(item.rate)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatINR(item.taxableAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        <div>{formatINR(item.gstAmount)}</div>
                        <div className="text-[10px] text-slate-400">{item.gstPercent}%</div>
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatINR(item.lineTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 text-xs">
                  <tr>
                    <td colSpan={5} className="py-2.5 px-3.5 text-slate-600">
                      <span className="font-semibold text-slate-700">Narration:</span>{' '}
                      {row.local.narration}
                      {row.local.remarks ? ` · ${row.local.remarks}` : ''}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                      {formatINR(row.local.subtotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-800">
                      {formatINR(row.local.gstAmount)}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-sm font-bold text-[#115e38]">
                      {formatINR(row.local.totalAmount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* 5. LINKED PAYMENTS (WHEN PRESENT) + COLLAPSIBLE TALLY XML PAYLOAD */}
          {row.local.linkedPayments.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 text-xs font-bold text-slate-900">
                Linked Payments / Receipts ({row.local.linkedPayments.length})
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {row.local.linkedPayments.map((tx) => (
                  <div
                    key={tx.id}
                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 text-slate-700">
                      <span className="font-mono text-slate-500">{tx.paymentDate}</span>
                      <span>·</span>
                      <span className="font-semibold text-slate-900">{tx.paymentMode}</span>
                      {tx.referenceNo && (
                        <>
                          <span>·</span>
                          <span className="font-mono text-slate-500">Ref {tx.referenceNo}</span>
                        </>
                      )}
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-[#115e38]">
                      {formatINR(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Collapsible Tally XML Inspection */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowXmlPayload((prev) => !prev)}
              aria-expanded={showXmlPayload}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-slate-500" />
                <span>Inspect TallyPrime XML Voucher Payload</span>
              </span>
              {showXmlPayload ? (
                <ChevronUp className="w-4 h-4 text-slate-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-400" />
              )}
            </button>
            {showXmlPayload && (
              <div className="px-4 pb-4 border-t border-slate-100 pt-3">
                <pre className="bg-slate-950 text-emerald-300 p-4 rounded-xl text-[11px] font-mono overflow-x-auto leading-relaxed max-h-72">
                  {xmlPreview}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* STICKY MODAL ACTION FOOTER — PUNCH TO TALLY LIVES EXCLUSIVELY HERE */}
        <footer className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {canDownload && (
              <>
                <button
                  type="button"
                  onClick={() => onDownloadRowFile(row, 'xml')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download XML</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDownloadRowFile(row, 'json')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Download JSON</span>
                </button>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            {isDuplicateInTally && canPunch ? (
              <span
                className="text-[11px] font-medium text-amber-700"
                data-testid="modal-duplicate-tally-msg"
              >
                {DUPLICATE_TALLY_VOUCHER_MESSAGE}
              </span>
            ) : !isEligibleToPunch && canPunch ? (
              <span className="text-[11px] text-slate-500">
                Verify invoice checks first to enable Punch to Tally
              </span>
            ) : null}

            {!isEligibleToPunch && canVerify && (!isDuplicateInTally || hasUnresolvedMismatch) && (
              <button
                type="button"
                data-testid="modal-verify-btn"
                onClick={() => onVerifyVoucher(row)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  hasUnresolvedMismatch
                    ? 'bg-rose-700 hover:bg-rose-800 text-white'
                    : 'bg-slate-900 hover:bg-slate-800 text-white'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{hasUnresolvedMismatch ? 'Resolve & Verify' : 'Verify Invoice'}</span>
              </button>
            )}

            {canPunch && (
              <button
                type="button"
                data-testid="modal-punch-to-tally-btn"
                disabled={!isEligibleToPunch || isPushingTally}
                onClick={() => void onPunchRow(row)}
                title={
                  isDuplicateInTally
                    ? DUPLICATE_TALLY_VOUCHER_MESSAGE
                    : !isEligibleToPunch
                    ? 'Complete verification & mismatch checks before punching to Tally'
                    : `Punch ${row.local.voucherNo} to TallyPrime`
                }
                className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  !isEligibleToPunch
                    ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                    : isPushingTally
                    ? 'bg-[#115e38]/80 text-white cursor-wait'
                    : 'bg-[#115e38] hover:bg-[#0d4a2c] text-white cursor-pointer'
                }`}
              >
                {isPushingTally ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Punching to Tally...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" />
                    <span>{isPunched ? 'Re-Punch to Tally' : 'Punch to Tally'}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
};
