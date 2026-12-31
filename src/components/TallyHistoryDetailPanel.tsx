import React, { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Package,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { TallyChangeRecord } from '../types/tallyHistory';
import {
  displayChangedBy,
  formatAlertTimestamp,
  formatIndianCurrency,
} from '../utils/tallyHistoryEngine';
import {
  exportSingleRecordToExcel,
  exportSingleRecordToPdf,
} from '../utils/tallyHistoryExport';

interface TallyHistoryDetailPanelProps {
  record: TallyChangeRecord | null;
  timeline: TallyChangeRecord[];
  canExport?: boolean;
  onClose: () => void;
  onSelectVersion: (versionRecord: TallyChangeRecord) => void;
  onOpenInTallyView: (record: TallyChangeRecord) => void;
  onNotify?: (type: 'success' | 'warning' | 'info', message: string) => void;
}

function getChangeBadgeStyle(type: TallyChangeRecord['changeType']): string {
  if (type === 'NEW') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (type === 'EDIT') return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-rose-100 text-rose-800 border-rose-200';
}

function getChangeLabel(type: TallyChangeRecord['changeType']): string {
  if (type === 'NEW') return 'New';
  if (type === 'EDIT') return 'Edit';
  return 'Delete';
}

export const TallyHistoryDetailPanel: React.FC<TallyHistoryDetailPanelProps> = ({
  record,
  timeline,
  canExport = true,
  onClose,
  onSelectVersion,
  onOpenInTallyView,
  onNotify,
}) => {
  useEffect(() => {
    if (!record) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [record, onClose]);

  if (!record) return null;

  const showStockImpact =
    (record.voucherType === 'Sales' ||
      record.voucherType === 'Purchase' ||
      record.voucherType === 'Stock Journal' ||
      record.voucherType === 'Stock Item Master') &&
    record.stockImpact.length > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-label={`${record.voucherType} ${record.voucherNumber} change details`}
      data-testid="history-detail-panel"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden">
        {/* Panel Header */}
        <div className="px-4 sm:px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase tracking-wide ${getChangeBadgeStyle(
                  record.changeType
                )}`}
              >
                {getChangeLabel(record.changeType)}
              </span>
              <h3 className="text-base font-bold text-slate-900 truncate">
                {record.voucherType} #{record.voucherNumber}
              </h3>
              {record.isHighRisk && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-semibold"
                  data-testid="detail-high-risk-badge"
                >
                  <AlertTriangle className="w-3 h-3" />
                  <span>High Risk</span>
                </span>
              )}
            </div>

            <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
              <div className="truncate">
                <span className="text-slate-400">Party:</span>{' '}
                <strong className="font-semibold text-slate-900">{record.partyName}</strong>
              </div>
              <div>
                <span className="text-slate-400">Voucher Date:</span>{' '}
                <span className="font-mono font-medium text-slate-800">{record.voucherDate}</span>
              </div>
              <div className="truncate">
                <span className="text-slate-400">Changed By:</span>{' '}
                <span
                  className={
                    record.changedBy
                      ? 'font-semibold text-slate-800'
                      : 'italic text-slate-500'
                  }
                >
                  {displayChangedBy(record.changedBy)}
                </span>
              </div>
              <div>
                <span className="text-slate-400">Change Time:</span>{' '}
                <span className="font-mono text-slate-800">
                  {formatAlertTimestamp(record.timestamp)}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close detail panel"
            data-testid="close-history-detail-btn"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Detail Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
          {/* High-Risk Alert Strip */}
          {record.isHighRisk && record.highRiskReasons.length > 0 && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Flagged as High-Risk Change</div>
                <div className="mt-0.5 text-rose-800">{record.highRiskReasons.join(' · ')}</div>
              </div>
            </div>
          )}

          {/* Auto-Generated Tags */}
          {record.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {record.tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700"
                >
                  {tag}
                </span>
              ))}
              <span className="ml-auto text-[11px] font-mono text-slate-400">
                Alter ID #{record.alterId}
              </span>
            </div>
          )}

          {/* 3-Column Comparison Table: Field | Before | After */}
          <section aria-label="Before and After Comparison">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Field Comparison
              </h4>
              <span className="text-[11px] text-slate-500">
                {record.changeType === 'NEW'
                  ? 'New record (Before is empty)'
                  : record.changeType === 'DELETE'
                    ? 'Deleted record (After is empty)'
                    : 'Changed fields highlighted'}
              </span>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-xs border-collapse" data-testid="comparison-table">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left">
                    <th className="px-3 py-2 font-semibold text-slate-600 w-[28%]">Field</th>
                    <th className="px-3 py-2 font-semibold text-slate-600 w-[36%]">Before</th>
                    <th className="px-3 py-2 font-semibold text-slate-600 w-[36%]">After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {record.diffs.map((d) => {
                    const rowClass =
                      record.changeType === 'DELETE'
                        ? 'bg-rose-50/90'
                        : record.changeType === 'EDIT' && d.changed
                          ? 'bg-amber-100/75'
                          : record.changeType === 'NEW'
                            ? 'bg-emerald-50/40'
                            : 'bg-white';

                    return (
                      <tr key={d.fieldKey} className={rowClass}>
                        <td className="px-3 py-2 font-semibold text-slate-800 align-top">
                          {d.field}
                        </td>
                        <td className="px-3 py-2 text-slate-600 align-top break-words">
                          {record.changeType === 'NEW' ? (
                            <span className="text-slate-300">—</span>
                          ) : (
                            <span className={record.changeType === 'DELETE' ? 'line-through text-rose-800' : ''}>
                              {d.before || '—'}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-900 align-top break-words">
                          {record.changeType === 'DELETE' ? (
                            <span className="text-slate-300">—</span>
                          ) : (
                            <span className={d.changed && record.changeType === 'EDIT' ? 'font-bold text-amber-950' : ''}>
                              {d.after || '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Stock Impact Section */}
          {showStockImpact && (
            <section aria-label="Stock Impact" data-testid="stock-impact-section">
              <div className="flex items-center gap-1.5 mb-2">
                <Package className="w-3.5 h-3.5 text-[#115e38]" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Stock Impact
                </h4>
              </div>
              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left">
                      <th className="px-3 py-2 font-semibold text-slate-600">Item Name</th>
                      <th className="px-3 py-2 font-semibold text-slate-600 text-right">Qty Before</th>
                      <th className="px-3 py-2 font-semibold text-slate-600 text-right">Qty After</th>
                      <th className="px-3 py-2 font-semibold text-slate-600 text-right">Stock Change</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {record.stockImpact.map((item) => (
                      <tr key={item.itemName}>
                        <td className="px-3 py-2 font-medium text-slate-900">{item.itemName}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                          {item.qtyBefore} {item.unit}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800">
                          {item.qtyAfter} {item.unit}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono tabular-nums font-bold ${
                            item.stockChange > 0
                              ? 'text-[#115e38]'
                              : item.stockChange < 0
                                ? 'text-rose-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {item.stockChange > 0 ? `+${item.stockChange}` : item.stockChange}{' '}
                          {item.unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Party Impact Section */}
          {record.partyImpact && (
            <section aria-label="Party Impact" data-testid="party-impact-section">
              <div className="flex items-center gap-1.5 mb-2">
                <Wallet className="w-3.5 h-3.5 text-[#115e38]" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Party Impact
                </h4>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                  <div className="text-[11px] text-slate-500">Outstanding Before</div>
                  <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-800">
                    {formatIndianCurrency(record.partyImpact.outstandingBefore)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5">
                  <div className="text-[11px] text-slate-500">Outstanding After</div>
                  <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-slate-900">
                    {formatIndianCurrency(record.partyImpact.outstandingAfter)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5">
                  <div className="text-[11px] text-slate-500">Net Difference</div>
                  <div
                    className={`mt-0.5 text-sm font-bold font-mono tabular-nums ${
                      record.partyImpact.difference > 0
                        ? 'text-amber-800'
                        : record.partyImpact.difference < 0
                          ? 'text-[#115e38]'
                          : 'text-slate-600'
                    }`}
                  >
                    {record.partyImpact.difference > 0 ? '+' : ''}
                    {formatIndianCurrency(record.partyImpact.difference)}
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* Version Timeline Section */}
          <section aria-label="Version Timeline" data-testid="version-timeline-section">
            <div className="flex items-center gap-1.5 mb-2">
              <Clock className="w-3.5 h-3.5 text-[#115e38]" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Record Timeline ({timeline.length}{' '}
                {timeline.length === 1 ? 'version' : 'versions'})
              </h4>
            </div>
            <div className="space-y-2">
              {timeline.map((ver, idx) => {
                const isCurrent = ver.id === record.id;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => onSelectVersion(ver)}
                    className={`w-full text-left rounded-xl border px-3 py-2.5 transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      isCurrent
                        ? 'border-[#115e38] bg-emerald-50/70'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-mono text-slate-400">v{idx + 1}</span>
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase ${getChangeBadgeStyle(
                            ver.changeType
                          )}`}
                        >
                          {getChangeLabel(ver.changeType)}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 truncate">
                          {ver.shortSummary}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3 h-3" />
                          {displayChangedBy(ver.changedBy)}
                        </span>
                        <span>·</span>
                        <span className="font-mono">{formatAlertTimestamp(ver.timestamp)}</span>
                        <span>·</span>
                        <span className="font-mono">Alter #{ver.alterId}</span>
                      </div>
                    </div>
                    {isCurrent ? (
                      <span className="text-[10px] font-bold uppercase text-[#115e38] shrink-0">
                        Viewing
                      </span>
                    ) : (
                      <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Sticky Footer Actions */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <>
                <button
                  type="button"
                  data-testid="export-record-excel-btn"
                  onClick={() => {
                    exportSingleRecordToExcel(record, timeline);
                    onNotify?.('info', `Exported ${record.voucherType} #${record.voucherNumber} to Excel.`);
                  }}
                  className="h-9 inline-flex items-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#115e38]" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  data-testid="export-record-pdf-btn"
                  onClick={() => {
                    exportSingleRecordToPdf(record, timeline);
                    onNotify?.('info', `Exported ${record.voucherType} #${record.voucherNumber} to PDF.`);
                  }}
                  className="h-9 inline-flex items-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-rose-600" />
                  <span>Export PDF</span>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            data-testid="open-in-tally-view-btn"
            onClick={() => onOpenInTallyView(record)}
            className="h-9 inline-flex items-center gap-1.5 px-4 bg-[#115e38] hover:bg-[#0d4d2e] text-white rounded-lg text-xs font-semibold cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open in Tally view</span>
          </button>
        </div>
      </div>
    </div>
  );
};
