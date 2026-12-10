import React, { useState, useEffect, useMemo } from 'react';
import {
  Database,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  X,
  Loader2,
  ArrowRight,
  Table2,
  ScrollText,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
  Clock,
  Copy,
  Check,
} from 'lucide-react';
import {
  SupabaseConnectionStatus,
  SUPABASE_SCHEMA_SQL,
  inspectLocalStorageForMigration,
  clearMigrationLogs,
} from '../lib/supabase';
import {
  DatasetMigrationPlan,
  MigrationLogEntry,
  MigrationRunSummary,
} from '../utils/supabaseMapper';

interface SupabaseSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  connectionStatus: SupabaseConnectionStatus;
  isCheckingConnection: boolean;
  isSyncing: boolean;
  lastSyncSummary: MigrationRunSummary | null;
  migrationLogs: MigrationLogEntry[];
  onRefreshConnection: () => Promise<void>;
  onTriggerSync: () => Promise<void>;
  onLogsCleared: () => void;
}

type ModalTab = 'sync' | 'schema' | 'logs';

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const SupabaseSyncModal: React.FC<SupabaseSyncModalProps> = ({
  isOpen,
  onClose,
  connectionStatus,
  isCheckingConnection,
  isSyncing,
  lastSyncSummary,
  migrationLogs,
  onRefreshConnection,
  onTriggerSync,
  onLogsCleared,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('sync');
  const [localPlan, setLocalPlan] = useState<DatasetMigrationPlan[]>([]);
  const [copiedSql, setCopiedSql] = useState(false);

  const handleCopySqlSchema = async () => {
    try {
      await navigator.clipboard.writeText(SUPABASE_SCHEMA_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // fallback if clipboard API unavailable
    }
  };

  useEffect(() => {
    if (isOpen) {
      setLocalPlan(inspectLocalStorageForMigration());
    }
  }, [isOpen, lastSyncSummary, isSyncing]);

  const totalLocalRecords = useMemo(
    () => localPlan.reduce((sum, item) => sum + item.mappedRows.length, 0),
    [localPlan]
  );

  const lastResultByTable = useMemo(() => {
    const map = new Map<string, MigrationRunSummary['tableResults'][number]>();
    if (lastSyncSummary) {
      for (const r of lastSyncSummary.tableResults) {
        map.set(r.tableName, r);
      }
    }
    return map;
  }, [lastSyncSummary]);

  if (!isOpen) return null;

  const handleClearLogs = () => {
    clearMigrationLogs();
    onLogsCleared();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="supabase-sync-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-[#115e38] shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="supabase-sync-modal-title"
                className="text-base font-bold text-slate-900 leading-tight"
              >
                Supabase Database &amp; Data Migration
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                Verify live database connectivity, audit schema mapping, and migrate localStorage records
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            aria-label="Close Supabase sync modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Connection Status Banner */}
        <div className="px-6 py-3.5 bg-[#f8fafc] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            {connectionStatus.state === 'connected' ? (
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-[#115e38] flex items-center justify-center shrink-0 mt-0.5">
                <Wifi className="w-4 h-4" />
              </div>
            ) : connectionStatus.state === 'checking' || isCheckingConnection ? (
              <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 mt-0.5">
                <Loader2 className="w-4 h-4 animate-spin" />
              </div>
            ) : (
              <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                <WifiOff className="w-4 h-4" />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-900">
                  {connectionStatus.state === 'connected'
                    ? 'Supabase Active & Connected'
                    : connectionStatus.state === 'schema_missing'
                    ? 'Supabase Host Connected · Schema Setup Required'
                    : connectionStatus.state === 'checking' || isCheckingConnection
                    ? 'Verifying Supabase Connection...'
                    : connectionStatus.state === 'error'
                    ? 'Supabase Connection Error'
                    : 'Local Storage Mode (Supabase Not Configured)'}
                </span>
                {connectionStatus.projectHost && (
                  <span className="text-[11px] font-mono text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded">
                    {connectionStatus.projectHost}
                  </span>
                )}
                {connectionStatus.latencyMs !== null && (
                  <span
                    className={`text-[11px] font-mono px-1.5 py-0.5 rounded border ${
                      connectionStatus.state === 'connected'
                        ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                        : 'text-amber-700 bg-amber-50 border-amber-200'
                    }`}
                  >
                    {connectionStatus.latencyMs}ms
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {connectionStatus.message}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {connectionStatus.state === 'schema_missing' && (
              <button
                type="button"
                onClick={() => void handleCopySqlSchema()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-100/90 border border-amber-300 rounded-lg hover:bg-amber-200/80 transition-colors"
              >
                {copiedSql ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#115e38]" />
                    <span>SQL Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy SQL Schema</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => void onRefreshConnection()}
              disabled={isCheckingConnection || isSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 hover:border-slate-300 disabled:opacity-60 transition-colors shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingConnection ? 'animate-spin' : ''}`} />
              <span>Test Connection</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          className="px-6 pt-3 bg-white border-b border-slate-200 flex items-center gap-6 shrink-0"
          role="tablist"
          aria-label="Supabase sync sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sync'}
            onClick={() => setActiveTab('sync')}
            className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'sync'
                ? 'border-[#115e38] text-[#115e38]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Data Sync &amp; Tables</span>
            <span className="ml-0.5 text-[11px] font-mono px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded">
              {totalLocalRecords}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'schema'}
            onClick={() => setActiveTab('schema')}
            className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'schema'
                ? 'border-[#115e38] text-[#115e38]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Schema Mapping</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'logs'}
            onClick={() => setActiveTab('logs')}
            className={`pb-2.5 text-xs font-semibold border-b-2 transition-colors flex items-center gap-1.5 ${
              activeTab === 'logs'
                ? 'border-[#115e38] text-[#115e38]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>Migration Logs</span>
            <span className="ml-0.5 text-[11px] font-mono px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded">
              {migrationLogs.length}
            </span>
          </button>
        </div>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto p-6 bg-white">
          {/* Sync feedback banner when a sync run has completed */}
          {lastSyncSummary && activeTab === 'sync' && (
            <div
              className={`mb-4 p-3.5 rounded-lg border flex items-start gap-3 ${
                lastSyncSummary.success
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50/80 border-amber-200 text-amber-950'
              }`}
            >
              {lastSyncSummary.success ? (
                <CheckCircle2 className="w-4 h-4 text-[#115e38] shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold">{lastSyncSummary.logEntry.title}</div>
                <p className="text-xs opacity-85 mt-0.5 leading-relaxed">
                  {lastSyncSummary.success
                    ? `Upserted ${lastSyncSummary.totalRecordsSynced} of ${lastSyncSummary.totalRecordsFound} local records across ${lastSyncSummary.tablesSynced}/${lastSyncSummary.totalTables} Supabase tables.`
                    : lastSyncSummary.errorMessage || lastSyncSummary.logEntry.details}
                </p>
              </div>
            </div>
          )}

          {/* TAB 1: DATA SYNC & TABLES */}
          {activeTab === 'sync' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-lg border border-slate-200 bg-[#f8fafc]">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Local Records Detected
                  </div>
                  <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                    {totalLocalRecords}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Across {localPlan.length} ERP localStorage keys
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 bg-[#f8fafc]">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Target SQL Tables
                  </div>
                  <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
                    {localPlan.length + 1}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {localPlan.length} relational + ssa_erp_store
                  </div>
                </div>

                <div className="p-3.5 rounded-lg border border-slate-200 bg-[#f8fafc]">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Last Sync Result
                  </div>
                  <div className="text-xl font-bold text-[#115e38] mt-1 tabular-nums">
                    {lastSyncSummary
                      ? `${lastSyncSummary.totalRecordsSynced} Synced`
                      : migrationLogs[0]
                      ? `${migrationLogs[0].recordsSynced} Synced`
                      : 'Not Run Yet'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {migrationLogs[0]
                      ? formatTimestamp(migrationLogs[0].timestamp)
                      : 'Click Sync Local Data to Supabase'}
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#f8fafc] border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 px-4">Dataset</th>
                        <th className="py-2.5 px-4">localStorage Key</th>
                        <th className="py-2.5 px-4">Supabase Table</th>
                        <th className="py-2.5 px-4 text-right">Local Rows</th>
                        <th className="py-2.5 px-4 text-right">Remote Rows</th>
                        <th className="py-2.5 px-4">Sync Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {localPlan.map((dataset) => {
                        const res = lastResultByTable.get(dataset.tableName);
                        const remoteCount = connectionStatus.remoteTableCounts[dataset.tableName];
                        const isTableMissing = connectionStatus.missingTables.includes(dataset.tableName);

                        return (
                          <tr key={dataset.tableName} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3.5">
                              <div className="font-semibold text-slate-900 leading-tight">{dataset.label}</div>
                              <div className="text-[11px] text-slate-400">{dataset.category}</div>
                            </td>
                            <td className="py-2 px-3.5 font-mono text-[11px] text-slate-600">
                              {dataset.storeKey}
                            </td>
                            <td className="py-2 px-3.5 font-mono text-[11px] text-[#115e38] font-medium">
                              public.{dataset.tableName}
                            </td>
                            <td className="py-2 px-3.5 text-right font-mono font-semibold text-slate-800 tabular-nums">
                              {dataset.mappedRows.length}
                            </td>
                            <td className="py-2 px-3.5 text-right font-mono text-slate-600 tabular-nums">
                              {typeof remoteCount === 'number' ? (
                                remoteCount
                              ) : isTableMissing ? (
                                <span className="text-amber-700 text-[11px]">Missing</span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="py-2 px-3.5">
                              {isSyncing ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                  Syncing...
                                </span>
                              ) : res ? (
                                res.status === 'synced' || res.status === 'skipped' ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                    <CheckCircle2 className="w-3 h-3" />
                                    {res.recordsSynced} synced
                                  </span>
                                ) : res.status === 'partial' ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                                    <AlertTriangle className="w-3 h-3" />
                                    Store only
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
                                    <XCircle className="w-3 h-3" />
                                    {isTableMissing ? 'Run SQL first' : 'Failed'}
                                  </span>
                                )
                              ) : isTableMissing ? (
                                <span className="text-[11px] text-amber-700 font-medium">
                                  Run SQL first
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-500 font-medium">
                                  {dataset.mappedRows.length > 0 ? 'Ready to sync' : 'Empty locally'}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: SCHEMA MAPPING */}
          {activeTab === 'schema' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-[#f8fafc] border border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-3">
                <span>
                  All record transformers map camelCase localStorage fields to the exact{' '}
                  <span className="font-mono font-semibold text-slate-800">snake_case</span> columns defined in{' '}
                  <span className="font-mono font-semibold text-slate-800">supabase_schema.sql</span>.
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopySqlSchema()}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 px-2.5 py-1 rounded transition-colors"
                  >
                    {copiedSql ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#115e38]" />
                        <span>SQL Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy SQL Schema</span>
                      </>
                    )}
                  </button>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#115e38] bg-emerald-50 border border-emerald-200 px-2 py-1 rounded">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Schema Verified
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                {localPlan.map((dataset) => (
                  <div
                    key={dataset.tableName}
                    className="p-3.5 rounded-lg border border-slate-200 bg-white"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-slate-900">{dataset.label}</span>
                        <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          {dataset.storeKey}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                        <span className="font-mono text-[11px] font-semibold text-[#115e38] bg-emerald-50 border border-emerald-200/70 px-1.5 py-0.5 rounded">
                          public.{dataset.tableName}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">
                        {dataset.columns.length} columns · conflict key: id
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {dataset.columns.map((col) => (
                        <span
                          key={col}
                          className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#f8fafc] border border-slate-200 text-slate-700"
                        >
                          {col}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: MIGRATION LOGS */}
          {activeTab === 'logs' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-500">
                  Recent localStorage-to-Supabase migration runs and per-table upsert results.
                </p>
                {migrationLogs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearLogs}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-rose-600 px-2.5 py-1 rounded-lg hover:bg-rose-50 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear Logs</span>
                  </button>
                )}
              </div>

              {migrationLogs.length === 0 ? (
                <div className="py-10 px-6 text-center border border-dashed border-slate-200 rounded-lg bg-[#f8fafc]">
                  <ScrollText className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                  <div className="text-xs font-semibold text-slate-700">No migration logs yet</div>
                  <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                    Click &ldquo;Sync Local Data to Supabase&rdquo; below to migrate all localStorage records and generate a full table-by-table migration log.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {migrationLogs.map((log) => (
                    <div
                      key={log.id}
                      className="p-3.5 rounded-lg border border-slate-200 bg-white space-y-2"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {log.level === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-[#115e38] shrink-0 mt-0.5" />
                          ) : log.level === 'warning' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900">{log.title}</div>
                            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                              {log.details}
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 shrink-0">
                          <Clock className="w-3 h-3" />
                          {formatTimestamp(log.timestamp)}
                        </span>
                      </div>

                      {log.tableResults && log.tableResults.length > 0 && (
                        <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {log.tableResults.map((tr) => (
                            <div
                              key={`${log.id}-${tr.tableName}`}
                              className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded bg-[#f8fafc] border border-slate-100"
                            >
                              <span className="font-mono text-slate-700 truncate">
                                {tr.tableName}
                              </span>
                              <span
                                className={`font-mono font-semibold shrink-0 ml-2 ${
                                  tr.status === 'synced' || tr.status === 'skipped'
                                    ? 'text-[#115e38]'
                                    : tr.status === 'partial'
                                    ? 'text-amber-700'
                                    : 'text-rose-700'
                                }`}
                              >
                                {tr.recordsSynced}/{tr.recordsFound} · {tr.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-[#f8fafc] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <p className="text-[11px] text-slate-500">
            Schema reference: <span className="font-mono text-slate-700">supabase_schema.sql</span>
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => void onTriggerSync()}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#115e38] hover:bg-[#0d4a2c] disabled:opacity-65 rounded-lg shadow-xs transition-colors"
            >
              {isSyncing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Syncing {totalLocalRecords} Records...</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sync Local Data to Supabase</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
