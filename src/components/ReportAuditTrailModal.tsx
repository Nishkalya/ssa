import React, { useEffect } from 'react';
import {
  ArrowDownToLine,
  Boxes,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Database,
  Download,
  FileText,
  History,
  ReceiptText,
  X,
} from 'lucide-react';
import {
  AuditEventCategory,
  ReportAuditTrailDossier,
} from '../types/reports';
import { formatIndianINR, generateReportCsv } from '../utils/reports';

interface ReportAuditTrailModalProps {
  dossier: ReportAuditTrailDossier | null;
  canDownloadCsv?: boolean;
  onClose: () => void;
  onExported?: (message: string) => void;
}

const CATEGORY_STYLE: Record<
  AuditEventCategory,
  { icon: React.FC<{ className?: string }>; bg: string; iconColor: string; line: string }
> = {
  master: {
    icon: Database,
    bg: 'bg-slate-100 border-slate-200',
    iconColor: 'text-slate-700',
    line: 'bg-slate-200',
  },
  po: {
    icon: ClipboardList,
    bg: 'bg-indigo-50 border-indigo-200',
    iconColor: 'text-indigo-700',
    line: 'bg-indigo-200',
  },
  grn: {
    icon: ArrowDownToLine,
    bg: 'bg-emerald-50 border-emerald-200',
    iconColor: 'text-emerald-700',
    line: 'bg-emerald-200',
  },
  bill: {
    icon: FileText,
    bg: 'bg-amber-50 border-amber-200',
    iconColor: 'text-amber-700',
    line: 'bg-amber-200',
  },
  'sale-order': {
    icon: ReceiptText,
    bg: 'bg-sky-50 border-sky-200',
    iconColor: 'text-sky-700',
    line: 'bg-sky-200',
  },
  stock: {
    icon: Boxes,
    bg: 'bg-amber-50 border-amber-200',
    iconColor: 'text-amber-700',
    line: 'bg-amber-200',
  },
  payment: {
    icon: CreditCard,
    bg: 'bg-violet-50 border-violet-200',
    iconColor: 'text-violet-700',
    line: 'bg-violet-200',
  },
};

function formatTimeFromIso(iso?: string): string | null {
  if (!iso || !iso.includes('T')) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export const ReportAuditTrailModal: React.FC<ReportAuditTrailModalProps> = ({
  dossier,
  canDownloadCsv = true,
  onClose,
  onExported,
}) => {
  useEffect(() => {
    if (!dossier) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [dossier, onClose]);

  if (!dossier) return null;

  const handleExportAuditCsv = () => {
    const csv = generateReportCsv(
      ['Date', 'Stage', 'Document No', 'Summary', 'Details', 'Quantity', 'Amount', 'Status'],
      dossier.timeline.map((ev) => [
        ev.date,
        ev.stage,
        ev.docNumber,
        ev.title,
        ev.description,
        ev.qtyText || '',
        ev.amountText || '',
        ev.statusText || '',
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const safeName = dossier.primaryDocNumber.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    link.setAttribute('download', `audit-trail-${safeName}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onExported?.(`Exported complete audit trail CSV for ${dossier.primaryDocNumber}.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Audit trail for ${dossier.title}`}
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex justify-end"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-3xl h-dvh flex flex-col shadow-2xl border-l border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Drawer Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 bg-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-medium">
              <span className="inline-flex items-center gap-1 text-[#115e38] font-semibold">
                <History className="w-3.5 h-3.5" />
                <span>{dossier.entityKind} · Complete Audit Trail</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-700 font-semibold">{dossier.statusBadge}</span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-slate-950 tracking-tight mt-1 break-words">
              {dossier.title}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">{dossier.subtitle}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canDownloadCsv && (
              <button
                type="button"
                onClick={handleExportAuditCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Audit CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close audit trail"
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Drawer Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-6 bg-slate-50/40">
          {/* 1. Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {dossier.metrics.map((metric, idx) => (
              <div
                key={`${metric.label}-${idx}`}
                className="bg-white border border-slate-200/90 rounded-xl p-3"
              >
                <div className="text-[11px] text-slate-500 font-medium truncate">
                  {metric.label}
                </div>
                <div
                  className={`mt-1 font-mono tabular-nums text-sm sm:text-[15px] font-bold truncate ${
                    metric.tone === 'positive'
                      ? 'text-emerald-700'
                      : metric.tone === 'negative'
                        ? 'text-rose-700'
                        : metric.tone === 'warning'
                          ? 'text-amber-700'
                          : 'text-slate-900'
                  }`}
                >
                  {metric.value}
                </div>
                {metric.subText && (
                  <div className="text-[10px] text-slate-400 mt-0.5 truncate">{metric.subText}</div>
                )}
              </div>
            ))}
          </div>

          {/* 2. Key Profile / Document Metadata */}
          <section className="bg-white border border-slate-200/90 rounded-xl p-4">
            <h3 className="text-xs font-bold text-slate-800 mb-3">Record Profile &amp; References</h3>
            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 text-xs">
              {dossier.metadata.map((field, idx) => (
                <div key={`${field.label}-${idx}`} className="min-w-0">
                  <dt className="text-[11px] text-slate-400">{field.label}</dt>
                  <dd
                    className={`mt-0.5 text-slate-800 font-medium break-words ${
                      field.mono ? 'font-mono text-[11px]' : ''
                    }`}
                  >
                    {field.value || '—'}
                  </dd>
                </div>
              ))}
            </dl>
            {dossier.remarks && (
              <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">Remarks: </span>
                {dossier.remarks}
              </div>
            )}
          </section>

          {/* 3. Chronological Audit Trail Timeline */}
          <section className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  Chronological Audit Trail ({dossier.timeline.length} event
                  {dossier.timeline.length === 1 ? '' : 's'})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  End-to-end history showing origin, receiving, invoicing, and payment events
                </p>
              </div>
            </div>

            {dossier.timeline.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No audit events recorded yet for this entity.
              </div>
            ) : (
              <ol className="relative space-y-4">
                {dossier.timeline.map((ev, index) => {
                  const style = CATEGORY_STYLE[ev.category] || CATEGORY_STYLE.master;
                  const Icon = style.icon;
                  const timeStr = formatTimeFromIso(ev.timestamp);
                  const isLast = index === dossier.timeline.length - 1;

                  return (
                    <li key={ev.id} className="relative flex gap-3.5">
                      {/* Vertical connector */}
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          className="absolute left-[15px] top-8 bottom-[-18px] w-[2px] bg-slate-200"
                        />
                      )}

                      {/* Icon marker */}
                      <div
                        className={`relative z-10 w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${style.bg}`}
                      >
                        <Icon className={`w-4 h-4 ${style.iconColor}`} />
                      </div>

                      {/* Event details */}
                      <div className="flex-1 min-w-0 pb-1">
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-slate-900">{ev.stage}</span>
                            <span className="text-slate-300" aria-hidden="true">
                              ·
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-[#115e38]">
                              {ev.docNumber}
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-slate-500 shrink-0">
                            {ev.date}
                            {timeStr ? ` · ${timeStr}` : ''}
                          </span>
                        </div>

                        <div className="text-xs font-medium text-slate-800 mt-1">{ev.title}</div>
                        <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                          {ev.description}
                        </p>

                        {(ev.amountText || ev.qtyText || ev.statusText) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono tabular-nums text-slate-600">
                            {ev.amountText && (
                              <span className="font-semibold text-slate-900">{ev.amountText}</span>
                            )}
                            {ev.qtyText && <span>{ev.qtyText}</span>}
                            {ev.statusText && (
                              <span className="inline-flex items-center gap-1 text-slate-500">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                <span>{ev.statusText}</span>
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {/* 4. Itemized Line Breakdown (PO / GRN / Bill / Sales / Payment / Voucher) */}
          {dossier.lineItems && dossier.lineItems.length > 0 && (
            <section className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  Itemized Line Breakdown ({dossier.lineItems.length} item
                  {dossier.lineItems.length === 1 ? '' : 's'})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[540px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2 px-3.5">Item</th>
                      {dossier.lineItems.some((l) => l.orderedQty !== undefined) && (
                        <th className="py-2 px-3.5 text-right">Ordered</th>
                      )}
                      <th className="py-2 px-3.5 text-right">Qty</th>
                      <th className="py-2 px-3.5 text-right">Rate</th>
                      <th className="py-2 px-3.5 text-right">GST</th>
                      <th className="py-2 px-3.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {dossier.lineItems.map((it) => (
                      <tr key={it.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3.5">
                          <div className="font-medium text-slate-900">{it.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {it.code}
                            {it.subText ? ` · ${it.subText}` : ''}
                            {it.tag ? ` · ${it.tag}` : ''}
                          </div>
                        </td>
                        {dossier.lineItems!.some((l) => l.orderedQty !== undefined) && (
                          <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-500">
                            {it.orderedQty ?? '—'} {it.uom}
                          </td>
                        )}
                        <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-medium text-slate-900">
                          {it.qty} {it.uom}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-700">
                          {formatIndianINR(it.rate)}
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-500">
                          {it.gstPercent ?? 0}%
                        </td>
                        <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatIndianINR(it.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 5. Complete Stock Movement Ledger (for Inventory Item Kundali) */}
          {dossier.movements && (
            <section className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  All Stock &amp; Transaction Movements ({dossier.movements.length})
                </h3>
              </div>
              {dossier.movements.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500">
                  No purchase orders, GRN receipts, bills, or sales invoices have been recorded for this SKU yet. Current warehouse stock is 0.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[600px]">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2 px-3.5">Date</th>
                        <th className="py-2 px-3.5">Type</th>
                        <th className="py-2 px-3.5">Document</th>
                        <th className="py-2 px-3.5">Party</th>
                        <th className="py-2 px-3.5 text-right">Qty</th>
                        <th className="py-2 px-3.5 text-right">Rate</th>
                        <th className="py-2 px-3.5 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {dossier.movements.map((mv) => (
                        <tr key={mv.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3.5 font-mono text-slate-600">{mv.date}</td>
                          <td className="py-2.5 px-3.5 font-medium text-slate-800">{mv.type}</td>
                          <td className="py-2.5 px-3.5 font-mono font-semibold text-slate-900">
                            {mv.docNumber}
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-700">{mv.partyName}</td>
                          <td
                            className={`py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold ${
                              mv.qtyDelta > 0
                                ? 'text-emerald-700'
                                : mv.qtyDelta < 0
                                  ? 'text-rose-700'
                                  : 'text-slate-700'
                            }`}
                          >
                            {mv.displayQty}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-600">
                            {formatIndianINR(mv.rate)}
                          </td>
                          <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatIndianINR(mv.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
