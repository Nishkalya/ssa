import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Download,
  Eye,
  Filter,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import {
  AuditActionFilterCategory,
  AuditDatePeriod,
  UnifiedAuditTrailEntry,
  filterAuditTrailRecords,
  formatAttributionTimestamp,
  generateAuditTrailCsv,
} from '../utils/auditTrail';

interface AuditTrailWorkspaceProps {
  entries: UnifiedAuditTrailEntry[];
  canDownloadCsv?: boolean;
  onBack: () => void;
  onRefresh?: () => Promise<void> | void;
  onNotify?: (type: 'success' | 'warning' | 'info', message: string) => void;
}

const PERIOD_OPTIONS: Array<{ value: AuditDatePeriod; label: string }> = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: 'last-7-days', label: 'Last 7 Days' },
  { value: 'last-30-days', label: 'Last 30 Days' },
  { value: 'this-month', label: 'This Month' },
  { value: 'custom', label: 'Custom Range' },
];

const ACTION_OPTIONS: AuditActionFilterCategory[] = [
  'ALL',
  'Created',
  'Updated',
  'Approved',
  'Payment Receipt',
  'Deleted',
  'Cascade Reversed',
];

function getActionBadgeClass(category: Exclude<AuditActionFilterCategory, 'ALL'>): string {
  switch (category) {
    case 'Created':
      return 'bg-emerald-50 text-[#115e38] border-emerald-200';
    case 'Updated':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'Approved':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200';
    case 'Payment Receipt':
      return 'bg-teal-50 text-teal-700 border-teal-200';
    case 'Deleted':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Cascade Reversed':
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

function triggerCsvDownload(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const AuditTrailWorkspace: React.FC<AuditTrailWorkspaceProps> = ({
  entries,
  canDownloadCsv = true,
  onBack,
  onRefresh,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<AuditDatePeriod>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [moduleName, setModuleName] = useState('ALL');
  const [actionCategory, setActionCategory] = useState<AuditActionFilterCategory>('ALL');
  const [actorName, setActorName] = useState('ALL');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [inspectingEntry, setInspectingEntry] = useState<UnifiedAuditTrailEntry | null>(null);

  const moduleOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.moduleName) set.add(e.moduleName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const userOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of entries) {
      if (e.actorName) set.add(e.actorName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const filteredEntries = useMemo(
    () =>
      filterAuditTrailRecords(entries, {
        search,
        period,
        fromDate,
        toDate,
        moduleName,
        actionCategory,
        actorName,
      }),
    [entries, search, period, fromDate, toDate, moduleName, actionCategory, actorName]
  );

  const counts = useMemo(() => {
    let created = 0;
    let updated = 0;
    let deleted = 0;
    let cascaded = 0;
    for (const r of filteredEntries) {
      if (r.actionCategory === 'Created') created++;
      else if (r.actionCategory === 'Updated' || r.actionCategory === 'Approved') updated++;
      else if (r.actionCategory === 'Deleted') deleted++;
      else if (r.actionCategory === 'Cascade Reversed') cascaded++;
    }
    return { total: filteredEntries.length, created, updated, deleted, cascaded };
  }, [filteredEntries]);

  const hasActiveFilter =
    search.trim() !== '' ||
    period !== 'all' ||
    moduleName !== 'ALL' ||
    actionCategory !== 'ALL' ||
    actorName !== 'ALL';

  const handleResetFilters = () => {
    setSearch('');
    setPeriod('all');
    setFromDate('');
    setToDate('');
    setModuleName('ALL');
    setActionCategory('ALL');
    setActorName('ALL');
  };

  const handleExportCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);
    const csv = generateAuditTrailCsv(filteredEntries);
    triggerCsvDownload(`audit-trail-permanent-${stamp}.csv`, csv);
    onNotify?.('success', `Exported ${filteredEntries.length} permanent audit trail record(s) to CSV.`);
  };

  const handleRefreshClick = async () => {
    if (!onRefresh) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setTimeout(() => setIsRefreshing(false), 300);
    }
  };

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200/90">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back to Report Hub"
            className="mt-0.5 p-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-950 tracking-tight">
                Audit Trail
              </h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-[#115e38]">
                <ShieldCheck className="w-3 h-3" />
                Immutable Append-Only
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onRefresh && (
            <button
              type="button"
              onClick={() => void handleRefreshClick()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          )}
          {canDownloadCsv && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0e5633] hover:bg-[#0b472a] text-white text-xs font-semibold transition-colors shadow-xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Total Audit Events
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {counts.total}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Created / Updated
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-[#115e38] mt-1">
            {counts.created + counts.updated}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Deleted Records
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-rose-700 mt-1">
            {counts.deleted}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Cascade Reversals
          </div>
          <div className="text-xl font-bold font-mono tabular-nums text-amber-700 mt-1">
            {counts.cascaded}
          </div>
        </div>
      </div>

      {/* Multi-Parameter Filter Bar */}
      <section
        aria-label="Audit trail filters"
        className="bg-white border border-slate-200 rounded-2xl p-3.5 shadow-2xs space-y-3"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {/* Search */}
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Search audit trail"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref, PO/GRN/Bill no, user, summary..."
              className="w-full pl-9 pr-8 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#115e38]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear audit search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Date / Period Filter */}
          <div className="relative">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              aria-label="Filter by date period"
              value={period}
              onChange={(e) => setPeriod(e.target.value as AuditDatePeriod)}
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#115e38] cursor-pointer"
            >
              {PERIOD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Module Filter */}
          <div className="relative">
            <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              aria-label="Filter by module"
              value={moduleName}
              onChange={(e) => setModuleName(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#115e38] cursor-pointer"
            >
              <option value="ALL">All Modules</option>
              {moduleOptions.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* User Filter */}
          <div className="relative">
            <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              aria-label="Filter by user"
              value={actorName}
              onChange={(e) => setActorName(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#115e38] cursor-pointer"
            >
              <option value="ALL">All Users</option>
              {userOptions.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Custom Date Range + Action Type Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {ACTION_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setActionCategory(opt)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                  actionCategory === opt
                    ? 'bg-[#115e38] text-white border-[#115e38]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {opt === 'ALL' ? 'All Actions' : opt}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {period === 'custom' && (
              <>
                <input
                  type="date"
                  aria-label="From date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg text-slate-700"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  aria-label="To date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-2.5 py-1 text-xs border border-slate-200 rounded-lg text-slate-700"
                />
              </>
            )}
            {hasActiveFilter && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Audit Trail Table */}
      <section className="bg-white border border-slate-200 rounded-2xl shadow-2xs overflow-hidden">
        <div className="overflow-x-auto w-full">
          <table className="w-full min-w-[920px] text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 font-semibold text-[11px]">
                <th className="py-2.5 px-4 whitespace-nowrap">Date & Time</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Action Type</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Module</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Record Ref</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Performed By</th>
                <th className="py-2.5 px-3">Summary / Details</th>
                <th className="py-2.5 px-4 text-center whitespace-nowrap">Snapshot</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-16 text-center text-slate-500">
                    <History className="w-6 h-6 mx-auto mb-2 text-slate-300" />
                    No audit trail records match the current filters.
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {formatAttributionTimestamp(entry.timestamp || entry.date)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getActionBadgeClass(
                          entry.actionCategory
                        )}`}
                      >
                        {entry.actionCategory}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-800 whitespace-nowrap">
                      {entry.moduleName}
                    </td>
                    <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                      <div>{entry.recordReference || '—'}</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        {entry.recordId}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{entry.actorName}</div>
                      <div className="text-[10px] text-slate-500">{entry.actorRole}</div>
                    </td>
                    <td className="py-3 px-3 text-slate-700 max-w-md">
                      <div className="line-clamp-2 leading-relaxed">{entry.summary}</div>
                    </td>
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setInspectingEntry(entry)}
                        aria-label={`Inspect snapshot for ${entry.recordReference}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 hover:border-[#115e38] hover:text-[#115e38] text-slate-700 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing <strong className="text-slate-800">{filteredEntries.length}</strong> of{' '}
            <strong className="text-slate-800">{entries.length}</strong> permanent audit entries
          </span>
          <span className="font-mono text-[11px] text-slate-400">
            Append-Only Ledger · Deleted records preserved permanently
          </span>
        </div>
      </section>

      {/* Permanent Record Snapshot Inspector Modal */}
      {inspectingEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-snapshot-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[1px]"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getActionBadgeClass(
                      inspectingEntry.actionCategory
                    )}`}
                  >
                    {inspectingEntry.actionCategory}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {inspectingEntry.recordReference}
                  </span>
                  <span className="text-xs text-slate-500">{inspectingEntry.moduleName}</span>
                </div>
                <h2 id="audit-snapshot-title" className="text-sm font-bold text-slate-900 mt-1">
                  Permanent Audit Snapshot
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectingEntry(null)}
                aria-label="Close snapshot modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Performed By</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {inspectingEntry.actorName} ({inspectingEntry.actorRole})
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Timestamp</div>
                  <div className="font-mono text-slate-800 mt-0.5">
                    {formatAttributionTimestamp(inspectingEntry.timestamp)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400">Record ID</div>
                  <div className="font-mono text-slate-700 mt-0.5 truncate">
                    {inspectingEntry.recordId}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-white border border-slate-200">
                <div className="text-[10px] font-semibold uppercase text-slate-400 mb-1">
                  Summary / Details
                </div>
                <p className="text-slate-800 leading-relaxed">{inspectingEntry.summary}</p>
              </div>

              {(inspectingEntry.parsedSnapshot || inspectingEntry.parsedChanges) && (
                <div>
                  <div className="text-[10px] font-semibold uppercase text-slate-400 mb-1.5">
                    Preserved Record Data Snapshot
                  </div>
                  <pre className="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto max-h-72 leading-relaxed">
                    {JSON.stringify(
                      inspectingEntry.parsedSnapshot || inspectingEntry.parsedChanges,
                      null,
                      2
                    )}
                  </pre>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                type="button"
                onClick={() => setInspectingEntry(null)}
                className="px-4 py-2 bg-[#115e38] hover:bg-[#0d4a2c] text-white rounded-xl text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
