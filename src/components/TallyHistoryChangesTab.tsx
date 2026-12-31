import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  History,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { SearchablePicker } from './SearchablePicker';
import {
  EDIT_LOG_OFF_LABEL,
  TALLY_CHANGE_TYPES,
  TALLY_HISTORY_RECORD_TYPES,
  TallyChangeRecord,
  TallyChangeType,
  TallyHistoryFilterCriteria,
  TallyHistoryRecordType,
  TallyHistoryStateResponse,
} from '../types/tallyHistory';
import {
  computeHistorySummaryStats,
  computeUserChangeReport,
  createDefaultHistoryFilters,
  displayChangedBy,
  extractDistinctUsers,
  filterHistoryChanges,
  formatAlertTimestamp,
  formatIndianCurrency,
  getRecordTimeline,
} from '../utils/tallyHistoryEngine';
import {
  fetchTallyHistoryState,
  triggerTallyHistoryReconcile,
  triggerTallyHistorySync,
} from '../utils/tallyHistoryClient';
import {
  exportHistoryListToExcel,
  exportHistoryListToPdf,
} from '../utils/tallyHistoryExport';
import { hasPermission } from '../utils/permissions';
import { ERPUser } from '../types/erp';
import { TallyHistoryDetailPanel } from './TallyHistoryDetailPanel';
import { TallyHistorySettingsPanel } from './TallyHistorySettingsPanel';

interface TallyHistoryChangesTabProps {
  currentUser?: ERPUser | null;
  initialChangeId?: string | null;
  onOpenInTallyView: (record: TallyChangeRecord) => void;
  onNotify?: (type: 'success' | 'warning' | 'info', message: string) => void;
  onCountChange?: (count: number) => void;
}

type HistorySubTab = 'changes' | 'user-report' | 'logs' | 'settings';

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return 'Not synced yet';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function getChangeBadgeStyle(type: TallyChangeType): string {
  if (type === 'NEW') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (type === 'EDIT') return 'bg-amber-100 text-amber-800 border-amber-200';
  return 'bg-rose-100 text-rose-800 border-rose-200';
}

function getChangeLabel(type: TallyChangeType): string {
  if (type === 'NEW') return 'New';
  if (type === 'EDIT') return 'Edit';
  return 'Delete';
}

export const TallyHistoryChangesTab: React.FC<TallyHistoryChangesTabProps> = ({
  currentUser,
  initialChangeId,
  onOpenInTallyView,
  onNotify,
  onCountChange,
}) => {
  const isAdmin = hasPermission(currentUser, 'tally_data_view.history_changes.settings');
  const canSyncHistory = hasPermission(currentUser, 'tally_data_view.history_changes.sync');
  const canDownloadHistory = hasPermission(
    currentUser,
    'tally_data_view.history_changes.download'
  );
  const [subTab, setSubTab] = useState<HistorySubTab>('changes');
  const [state, setState] = useState<TallyHistoryStateResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);

  const [filters, setFilters] = useState<TallyHistoryFilterCriteria>(() =>
    createDefaultHistoryFilters()
  );
  const [voucherMenuOpen, setVoucherMenuOpen] = useState(false);
  const voucherMenuRef = useRef<HTMLDivElement>(null);

  const [selectedRecord, setSelectedRecord] = useState<TallyChangeRecord | null>(null);
  const deepLinkAppliedRef = useRef(false);

  const loadState = useCallback(async () => {
    try {
      setLoadError(null);
      const data = await fetchTallyHistoryState(currentUser);
      setState(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load Tally History.');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    void loadState();
    const timer = window.setInterval(() => {
      void loadState();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [loadState]);

  // Apply deep link (?tab=history-changes&changeId=...) once state loads
  useEffect(() => {
    if (!initialChangeId || deepLinkAppliedRef.current || !state?.changes.length) return;
    const match = state.changes.find((c) => c.id === initialChangeId);
    if (match) {
      deepLinkAppliedRef.current = true;
      setSelectedRecord(match);
    }
  }, [initialChangeId, state]);

  // Close voucher type multi-select dropdown when clicking outside
  useEffect(() => {
    if (!voucherMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (voucherMenuRef.current && !voucherMenuRef.current.contains(e.target as Node)) {
        setVoucherMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [voucherMenuOpen]);

  const allChanges = useMemo(() => state?.changes || [], [state]);

  const filteredChanges = useMemo(
    () => filterHistoryChanges(allChanges, filters),
    [allChanges, filters]
  );

  // Date-range only slice for User Report and Summary clarity
  const dateRangeChanges = useMemo(
    () =>
      filterHistoryChanges(allChanges, {
        ...createDefaultHistoryFilters(),
        fromDate: filters.fromDate,
        toDate: filters.toDate,
      }),
    [allChanges, filters.fromDate, filters.toDate]
  );

  const summaryStats = useMemo(
    () => computeHistorySummaryStats(filteredChanges),
    [filteredChanges]
  );

  const userReportRows = useMemo(
    () => computeUserChangeReport(dateRangeChanges),
    [dateRangeChanges]
  );

  const distinctUsers = useMemo(() => extractDistinctUsers(allChanges), [allChanges]);
  const hasEditLogOffRecords = useMemo(
    () => allChanges.some((c) => c.changedBy.trim() === ''),
    [allChanges]
  );

  useEffect(() => {
    onCountChange?.(filteredChanges.length);
  }, [filteredChanges.length, onCountChange]);

  const selectedTimeline = useMemo(
    () => (selectedRecord ? getRecordTimeline(allChanges, selectedRecord.guid) : []),
    [allChanges, selectedRecord]
  );

  const handleManualSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const res = await triggerTallyHistorySync(currentUser);
      if (res.state) setState(res.state);
      if (res.ok && res.log) {
        onNotify?.('success', res.log.message);
      } else {
        onNotify?.(
          'warning',
          res.log?.message || res.error || 'Tally is currently offline. Will retry automatically.'
        );
      }
    } catch (err) {
      onNotify?.(
        'warning',
        err instanceof Error ? err.message : 'Unable to poll Tally right now.'
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleManualReconcile = async () => {
    if (isReconciling) return;
    setIsReconciling(true);
    try {
      const res = await triggerTallyHistoryReconcile(currentUser);
      if (res.state) setState(res.state);
      if (res.ok && res.log) {
        onNotify?.('info', res.log.message);
      } else {
        onNotify?.(
          'warning',
          res.log?.message || res.error || 'Could not reconcile GUIDs while Tally is offline.'
        );
      }
    } finally {
      setIsReconciling(false);
    }
  };

  const toggleVoucherType = (vType: TallyHistoryRecordType) => {
    setFilters((prev) => ({
      ...prev,
      voucherTypes: prev.voucherTypes.includes(vType)
        ? prev.voucherTypes.filter((t) => t !== vType)
        : [...prev.voucherTypes, vType],
    }));
  };

  const toggleChangeType = (cType: TallyChangeType) => {
    setFilters((prev) => ({
      ...prev,
      changeTypes: prev.changeTypes.includes(cType)
        ? prev.changeTypes.filter((t) => t !== cType)
        : [...prev.changeTypes, cType],
    }));
  };

  const handleResetFilters = () => {
    setFilters(createDefaultHistoryFilters());
  };

  const conn = state?.connection;
  const connLabel = conn?.online ? 'Online' : 'Offline';
  const lastSyncLabel = formatShortTime(conn?.lastSyncAt);

  return (
    <div className="divide-y divide-slate-200" data-testid="tally-history-changes-tab">
      {/* Top Status & Action Strip */}
      <div className="px-4 py-3 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <div
            data-testid="history-connection-status"
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-semibold ${
              conn?.online
                ? 'bg-emerald-50 border-emerald-200 text-[#115e38]'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {conn?.online ? (
              <Wifi className="w-3.5 h-3.5 text-[#115e38] shrink-0" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            )}
            <span>
              Tally connection: {connLabel} / Last sync: {lastSyncLabel}
            </span>
          </div>

          {conn && (
            <span className="text-[11px] font-mono text-slate-500">
              Alter ID #{conn.lastAlterId}
              {state?.settings ? ` · Poll every ${state.settings.syncIntervalMinutes}m` : ''}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canSyncHistory && (
            <>
              <button
                type="button"
                data-testid="history-sync-now-btn"
                disabled={isSyncing}
                onClick={() => void handleManualSync()}
                className="h-9 inline-flex items-center gap-1.5 px-3 bg-[#115e38] hover:bg-[#0d4d2e] disabled:opacity-60 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Syncing...' : 'Poll Changes'}</span>
              </button>

              <button
                type="button"
                data-testid="history-reconcile-btn"
                disabled={isReconciling}
                onClick={() => void handleManualReconcile()}
                className="h-9 inline-flex items-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-60 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                title="Compare Tally GUIDs against ERP to detect deleted vouchers & masters"
              >
                <ShieldCheck className={`w-3.5 h-3.5 text-[#115e38] ${isReconciling ? 'animate-pulse' : ''}`} />
                <span>{isReconciling ? 'Checking...' : 'Check Deletions'}</span>
              </button>
            </>
          )}

          {canDownloadHistory && (
            <>
              <button
                type="button"
                data-testid="history-export-excel-btn"
                disabled={filteredChanges.length === 0}
                onClick={() => {
                  exportHistoryListToExcel(filteredChanges);
                  onNotify?.('info', `Exported ${filteredChanges.length} change(s) to Excel.`);
                }}
                className="h-9 inline-flex items-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#115e38]" />
                <span>Excel</span>
              </button>

              <button
                type="button"
                data-testid="history-export-pdf-btn"
                disabled={filteredChanges.length === 0}
                onClick={() => {
                  exportHistoryListToPdf(filteredChanges);
                  onNotify?.('info', `Exported ${filteredChanges.length} change(s) to PDF.`);
                }}
                className="h-9 inline-flex items-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-rose-600" />
                <span>PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-Navigation Bar */}
      <div className="px-4 py-2 bg-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="History views">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'changes'}
            data-testid="history-subtab-changes"
            onClick={() => setSubTab('changes')}
            className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'changes'
                ? 'bg-[#115e38] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Changes ({filteredChanges.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'user-report'}
            data-testid="history-subtab-user-report"
            onClick={() => setSubTab('user-report')}
            className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'user-report'
                ? 'bg-[#115e38] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>User Report</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'logs'}
            data-testid="history-subtab-logs"
            onClick={() => setSubTab('logs')}
            className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              subTab === 'logs'
                ? 'bg-[#115e38] text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>
              Sync &amp; Email Logs
              {(state?.queuedEmailCount || 0) > 0 ? ` (${state?.queuedEmailCount} queued)` : ''}
            </span>
          </button>

          {isAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'settings'}
              data-testid="history-subtab-settings"
              onClick={() => setSubTab('settings')}
              className={`h-8 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                subTab === 'settings'
                  ? 'bg-[#115e38] text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Settings className="w-3.5 h-3.5" />
              <span>Alert &amp; SMTP Settings</span>
            </button>
          )}
        </div>

        {conn?.editLogDetected === false && (
          <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md font-medium">
            Tally Edit Log is off — Changed By shown as &ldquo;{EDIT_LOG_OFF_LABEL}&rdquo;
          </span>
        )}
      </div>

      {/* Main Sub-Tab Body */}
      {isLoading ? (
        <div className="p-6 space-y-3" data-testid="history-loading-state">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-12 rounded-lg bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : loadError ? (
        <div className="p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-rose-700">{loadError}</p>
          <button
            type="button"
            onClick={() => void loadState()}
            className="h-9 px-4 rounded-lg bg-[#115e38] text-white text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : subTab === 'settings' && state ? (
        <TallyHistorySettingsPanel
          settings={state.settings}
          archivedCount={state.archivedCount}
          queuedEmailCount={state.queuedEmailCount}
          pendingDigestCount={state.pendingDigestCount}
          isAdmin={isAdmin}
          currentUser={currentUser}
          onStateUpdated={(next) => setState(next)}
          onNotify={onNotify}
        />
      ) : subTab === 'user-report' ? (
        <div className="p-4 sm:p-5 space-y-4" data-testid="history-user-report">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">User Change Activity Report</h3>
              <p className="text-xs text-slate-500">
                Counts of New, Edited, and Deleted records per Tally user for{' '}
                <span className="font-mono font-semibold text-slate-700">
                  {filters.fromDate || 'Start'} to {filters.toDate || 'Today'}
                </span>
                .
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label="User report from date"
                value={filters.fromDate}
                onChange={(e) => setFilters((p) => ({ ...p, fromDate: e.target.value }))}
                className="h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-700"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                aria-label="User report to date"
                value={filters.toDate}
                onChange={(e) => setFilters((p) => ({ ...p, toDate: e.target.value }))}
                className="h-9 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-700"
              />
            </div>
          </div>

          {userReportRows.length === 0 ? (
            <div className="rounded-xl border border-slate-200 py-10 text-center text-sm text-slate-500">
              No changes found for the selected filters.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left">
                    <th className="px-4 py-2.5 font-semibold text-slate-600">Tally User</th>
                    <th className="px-4 py-2.5 font-semibold text-emerald-700 text-right">New</th>
                    <th className="px-4 py-2.5 font-semibold text-amber-700 text-right">Edited</th>
                    <th className="px-4 py-2.5 font-semibold text-rose-700 text-right">Deleted</th>
                    <th className="px-4 py-2.5 font-semibold text-rose-800 text-right">High Risk</th>
                    <th className="px-4 py-2.5 font-semibold text-slate-800 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {userReportRows.map((row) => (
                    <tr key={row.userLabel} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-semibold text-slate-900">
                        <span className={row.isEditLogOff ? 'italic text-slate-500 font-normal' : ''}>
                          {row.userLabel}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {row.newCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-amber-700">
                        {row.editedCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-rose-700">
                        {row.deletedCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-800">
                        {row.highRiskCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-bold text-slate-900">
                        {row.totalCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : subTab === 'logs' && state ? (
        <div className="p-4 sm:p-5 grid grid-cols-1 xl:grid-cols-2 gap-5" data-testid="history-logs-panel">
          {/* Sync Run Logs */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              Sync &amp; Reconciliation Runs ({state.syncLogs.length})
            </h3>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
              {state.syncLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">No sync runs logged yet.</div>
              ) : (
                state.syncLogs.map((log) => (
                  <div key={log.id} className="p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            log.status === 'success'
                              ? 'bg-emerald-100 text-emerald-800'
                              : log.status === 'offline'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {log.status}
                        </span>
                        <span className="font-semibold text-slate-800">{log.runType}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatAlertTimestamp(log.finishedAt)}
                      </span>
                    </div>
                    <p className="text-slate-700">{log.message}</p>
                    {log.error && <p className="text-[11px] text-rose-700 font-mono">{log.error}</p>}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Email Delivery Logs */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900">
              Email Alert Logs ({state.emailLogs.length})
            </h3>
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
              {state.emailLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  No email alerts dispatched yet. Configure SMTP in Alert &amp; SMTP Settings.
                </div>
              ) : (
                state.emailLogs.map((mail) => (
                  <div key={mail.id} className="p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            mail.status === 'sent'
                              ? 'bg-emerald-100 text-emerald-800'
                              : mail.status === 'queued'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {mail.status}
                        </span>
                        <span className="font-semibold text-slate-900">{mail.subject}</span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-400">
                        {formatAlertTimestamp(mail.sentAt || mail.createdAt)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      To: {mail.recipients.join(', ')} · Mode: {mail.mode} · Attempts: {mail.attempts}
                    </div>
                    {mail.lastError && (
                      <p className="text-[11px] text-rose-700 font-mono">{mail.lastError}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : (
        /* MAIN CHANGES VIEW: (A) Filter Bar, (B) Summary Cards, (C) Main List */
        <div className="divide-y divide-slate-200">
          {/* (A) Filter Bar */}
          <div className="p-3.5 bg-slate-50/50 space-y-2.5" data-testid="history-filter-bar">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              {/* Date Range */}
              <div className="sm:col-span-2 flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="History from date"
                  data-testid="history-filter-from-date"
                  value={filters.fromDate}
                  onChange={(e) => setFilters((p) => ({ ...p, fromDate: e.target.value }))}
                  className="flex-1 min-w-0 h-9 px-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-700"
                />
                <span className="text-[11px] text-slate-400 shrink-0">to</span>
                <input
                  type="date"
                  aria-label="History to date"
                  data-testid="history-filter-to-date"
                  value={filters.toDate}
                  onChange={(e) => setFilters((p) => ({ ...p, toDate: e.target.value }))}
                  className="flex-1 min-w-0 h-9 px-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-700"
                />
              </div>

              {/* Voucher Type Multi-Select */}
              <div className="relative" ref={voucherMenuRef}>
                <button
                  type="button"
                  data-testid="history-filter-voucher-type-btn"
                  onClick={() => setVoucherMenuOpen((o) => !o)}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer"
                >
                  <span className="truncate">
                    {filters.voucherTypes.length === 0
                      ? 'All Voucher Types'
                      : filters.voucherTypes.length === 1
                        ? filters.voucherTypes[0]
                        : `${filters.voucherTypes.length} types selected`}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
                {voucherMenuOpen && (
                  <div
                    className="absolute left-0 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-lg z-30 p-1.5 max-h-64 overflow-y-auto"
                    data-testid="history-voucher-type-menu"
                  >
                    <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100 mb-1">
                      <span className="text-[10px] font-bold uppercase text-slate-400">
                        Voucher / Master Types
                      </span>
                      {filters.voucherTypes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFilters((p) => ({ ...p, voucherTypes: [] }))}
                          className="text-[10px] font-semibold text-[#115e38] hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    {TALLY_HISTORY_RECORD_TYPES.map((vt) => {
                      const active = filters.voucherTypes.includes(vt);
                      return (
                        <button
                          key={vt}
                          type="button"
                          onClick={() => toggleVoucherType(vt)}
                          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer ${
                            active
                              ? 'bg-emerald-50 text-[#115e38] font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{vt}</span>
                          {active && <Check className="w-3.5 h-3.5 text-[#115e38]" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Changed By Dropdown */}
              <SearchablePicker
                ariaLabel="Filter by changed by user"
                dataTestId="history-filter-changed-by"
                value={filters.changedBy}
                onChange={(val) => setFilters((p) => ({ ...p, changedBy: val }))}
                options={[
                  ...distinctUsers.map((u) => ({ value: u, label: u, group: 'User' })),
                  ...(hasEditLogOffRecords
                    ? [{ value: '__EDIT_LOG_OFF__', label: EDIT_LOG_OFF_LABEL, group: 'System' }]
                    : []),
                ]}
                emptyOptionLabel="All Users (Changed By)"
                placeholder="All Users (Changed By)"
                searchPlaceholder="Search user..."
                headerLabel="Filter by User"
                allowClear
                size="sm"
              />

              {/* Party Name Search */}
              <div className="sm:col-span-2 relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  aria-label="Search party or voucher"
                  data-testid="history-filter-party-search"
                  value={filters.partySearch}
                  onChange={(e) => setFilters((p) => ({ ...p, partySearch: e.target.value }))}
                  placeholder="Search party name or voucher no..."
                  className="w-full h-9 pl-8 pr-7 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400"
                />
                {filters.partySearch && (
                  <button
                    type="button"
                    aria-label="Clear party search"
                    onClick={() => setFilters((p) => ({ ...p, partySearch: '' }))}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Second filter row: Change type multi-select + Amount range + Reset */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 mr-1">Change type:</span>
                {TALLY_CHANGE_TYPES.map((ct) => {
                  const active = filters.changeTypes.includes(ct);
                  const activeClasses =
                    ct === 'NEW'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : ct === 'EDIT'
                        ? 'bg-amber-500 text-white border-amber-500'
                        : 'bg-rose-600 text-white border-rose-600';
                  return (
                    <button
                      key={ct}
                      type="button"
                      data-testid={`history-change-type-${ct.toLowerCase()}`}
                      aria-pressed={active}
                      onClick={() => toggleChangeType(ct)}
                      className={`h-8 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? activeClasses
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {getChangeLabel(ct)}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="number"
                  min={0}
                  aria-label="Minimum amount"
                  data-testid="history-filter-min-amount"
                  value={filters.minAmount}
                  onChange={(e) => setFilters((p) => ({ ...p, minAmount: e.target.value }))}
                  placeholder="Min ₹"
                  className="w-28 h-8 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800"
                />
                <span className="text-xs text-slate-400">–</span>
                <input
                  type="number"
                  min={0}
                  aria-label="Maximum amount"
                  data-testid="history-filter-max-amount"
                  value={filters.maxAmount}
                  onChange={(e) => setFilters((p) => ({ ...p, maxAmount: e.target.value }))}
                  placeholder="Max ₹"
                  className="w-28 h-8 px-2.5 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-800"
                />
                <button
                  type="button"
                  data-testid="history-filter-reset-btn"
                  onClick={handleResetFilters}
                  className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>
          </div>

          {/* (B) 4 Summary Cards */}
          <div
            className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-slate-200 bg-white"
            data-testid="history-summary-cards"
          >
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">New Records</div>
              <div
                className="mt-0.5 text-lg font-bold font-mono tabular-nums text-emerald-700"
                data-testid="summary-new-count"
              >
                {summaryStats.newCount}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Edited Records</div>
              <div
                className="mt-0.5 text-lg font-bold font-mono tabular-nums text-amber-700"
                data-testid="summary-edited-count"
              >
                {summaryStats.editedCount}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Deleted Records</div>
              <div
                className="mt-0.5 text-lg font-bold font-mono tabular-nums text-rose-700"
                data-testid="summary-deleted-count"
              >
                {summaryStats.deletedCount}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[11px] font-medium text-slate-500">Total Amount Changed</div>
              <div
                className="mt-0.5 text-lg font-bold font-mono tabular-nums text-slate-900"
                data-testid="summary-amount-changed"
              >
                {formatIndianCurrency(summaryStats.totalAmountChanged)}
              </div>
            </div>
          </div>

          {/* (C) Main Changes List / (G) Exact Empty State */}
          {filteredChanges.length === 0 ? (
            <div
              className="py-12 px-4 text-center"
              data-testid="history-empty-state"
            >
              <History className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-700">
                No changes found for the selected filters.
              </p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-3 h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <>
              {/* Desktop / Tablet High-Contrast Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs border-collapse" data-testid="history-changes-table">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-left">
                      <th className="px-4 py-2.5 font-semibold text-slate-600">Time</th>
                      <th className="px-3 py-2.5 font-semibold text-slate-600">Type</th>
                      <th className="px-3 py-2.5 font-semibold text-slate-600">Voucher / No.</th>
                      <th className="px-3 py-2.5 font-semibold text-slate-600">Party</th>
                      <th className="px-3 py-2.5 font-semibold text-slate-600">Changed By</th>
                      <th className="px-4 py-2.5 font-semibold text-slate-600">Summary &amp; Flags</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredChanges.map((rec) => (
                      <tr
                        key={rec.id}
                        tabIndex={0}
                        data-testid={`history-row-${rec.id}`}
                        onClick={() => setSelectedRecord(rec)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedRecord(rec);
                          }
                        }}
                        className="hover:bg-emerald-50/40 focus:bg-emerald-50/60 focus:outline-none transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap align-top">
                          {formatShortTime(rec.timestamp)}
                        </td>
                        <td className="px-3 py-3 align-top whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase ${getChangeBadgeStyle(
                              rec.changeType
                            )}`}
                          >
                            {getChangeLabel(rec.changeType)}
                          </span>
                        </td>
                        <td className="px-3 py-3 align-top whitespace-nowrap">
                          <div className="font-semibold text-slate-900">{rec.voucherType}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            #{rec.voucherNumber} · {rec.voucherDate}
                          </div>
                        </td>
                        <td className="px-3 py-3 align-top font-medium text-slate-900 max-w-[200px] truncate">
                          {rec.partyName}
                        </td>
                        <td className="px-3 py-3 align-top whitespace-nowrap">
                          <span
                            className={
                              rec.changedBy
                                ? 'font-medium text-slate-800'
                                : 'italic text-slate-400 text-[11px]'
                            }
                          >
                            {displayChangedBy(rec.changedBy)}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-slate-900">{rec.shortSummary}</span>
                            {rec.isHighRisk && (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase"
                                title={rec.highRiskReasons.join(' · ')}
                                data-testid={`high-risk-badge-${rec.id}`}
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>High Risk</span>
                              </span>
                            )}
                          </div>
                          {rec.tags.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {rec.tags.map((tag) => (
                                <span
                                  key={tag}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-medium text-slate-600"
                                >
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile-First Stacked Card List (Zero Horizontal Overflow) */}
              <div className="md:hidden divide-y divide-slate-200" data-testid="history-changes-mobile-list">
                {filteredChanges.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => setSelectedRecord(rec)}
                    className="w-full text-left p-3.5 hover:bg-slate-50 active:bg-emerald-50/40 transition-colors cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase shrink-0 ${getChangeBadgeStyle(
                            rec.changeType
                          )}`}
                        >
                          {getChangeLabel(rec.changeType)}
                        </span>
                        <span className="text-xs font-bold text-slate-900 truncate">
                          {rec.voucherType} #{rec.voucherNumber}
                        </span>
                      </div>
                      {rec.isHighRisk && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold uppercase shrink-0">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          <span>High Risk</span>
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-medium text-slate-800 truncate">{rec.partyName}</div>
                    <div className="text-xs font-semibold text-[#115e38]">{rec.shortSummary}</div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className={rec.changedBy ? '' : 'italic'}>
                        {displayChangedBy(rec.changedBy)}
                      </span>
                      <span className="font-mono">{formatShortTime(rec.timestamp)}</span>
                    </div>

                    {rec.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {rec.tags.map((tag) => (
                          <span
                            key={tag}
                            className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] text-slate-600"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* (D) Side Panel */}
      <TallyHistoryDetailPanel
        record={selectedRecord}
        timeline={selectedTimeline}
        canExport={canDownloadHistory}
        onClose={() => setSelectedRecord(null)}
        onSelectVersion={(ver) => setSelectedRecord(ver)}
        onOpenInTallyView={(rec) => {
          setSelectedRecord(null);
          onOpenInTallyView(rec);
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
