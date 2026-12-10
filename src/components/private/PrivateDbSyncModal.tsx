import React, { useState } from 'react';
import {
  Database,
  X,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  UploadCloud,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import {
  PRIVATE_MIGRATION_SQL,
  PRIVATE_SUPABASE_TABLES,
  PrivateDbStatus,
  PrivateSyncResult,
} from '../../lib/privateSupabase';

interface PrivateDbSyncModalProps {
  dbStatus: PrivateDbStatus;
  isSyncing: boolean;
  isChecking: boolean;
  lastSyncResult: PrivateSyncResult | null;
  onClose: () => void;
  onRefreshStatus: () => void;
  onSyncNow: () => void;
}

export const PrivateDbSyncModal: React.FC<PrivateDbSyncModalProps> = ({
  dbStatus,
  isSyncing,
  isChecking,
  lastSyncResult,
  onClose,
  onRefreshStatus,
  onSyncNow,
}) => {
  const [copiedSql, setCopiedSql] = useState(false);

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(PRIVATE_MIGRATION_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Private Database Isolation and Sync"
    >
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#115e38] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold">Private Database Sync &amp; Isolation</h3>
              <p className="text-[11px] text-emerald-100">
                15 dedicated <code className="font-mono">private_*</code> tables in your existing Supabase project
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close private database modal"
            className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Status Banner */}
          <div
            className={`rounded-lg border p-3.5 flex items-start gap-3 ${
              dbStatus.state === 'connected'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : dbStatus.state === 'migration_required'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-slate-50 border-slate-200 text-slate-800'
            }`}
          >
            {dbStatus.state === 'connected' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1">
              <div className="font-bold">
                {dbStatus.state === 'connected'
                  ? 'All 15 Private Tables Ready in Supabase'
                  : dbStatus.state === 'migration_required'
                  ? 'Migration SQL Needed in Supabase'
                  : dbStatus.state === 'unconfigured'
                  ? 'Operating in Isolated Local Storage Mode'
                  : 'Checking Private Database Status...'}
              </div>
              <p className="mt-0.5 opacity-90">{dbStatus.message}</p>
            </div>
          </div>

          {/* Isolation Guarantee */}
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-start gap-2.5 text-slate-700">
            <ShieldCheck className="w-4 h-4 text-[#115e38] shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold text-slate-900">Zero Cross-Module Coupling:</span>{' '}
              This sync only reads/writes the 15 <code className="font-mono">private_*</code> tables and
              never touches Main ERP Masters, Inventory, POs, GRNs, SOs, or Payments.
            </div>
          </div>

          {/* Table Checklist */}
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
              Dedicated Private Tables ({PRIVATE_SUPABASE_TABLES.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {PRIVATE_SUPABASE_TABLES.map((table) => {
                const count = dbStatus.tableCounts[table];
                const isMissing = dbStatus.missingTables.includes(table);
                const syncRow = lastSyncResult?.tableResults.find((r) => r.table === table);
                return (
                  <div
                    key={table}
                    className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 ${
                      isMissing
                        ? 'bg-amber-50/70 border-amber-200 text-amber-900'
                        : count !== null && count !== undefined
                        ? 'bg-emerald-50/40 border-emerald-200 text-slate-800'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <span className="font-mono text-[11px] truncate">{table}</span>
                    <span className="font-mono text-[10px] font-bold shrink-0">
                      {isMissing
                        ? 'Missing'
                        : syncRow && syncRow.ok && syncRow.rows > 0
                        ? `${syncRow.rows} synced`
                        : count !== null && count !== undefined
                        ? `${count} rows`
                        : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Last Sync Result */}
          {lastSyncResult && (
            <div
              className={`rounded-lg border p-3 ${
                lastSyncResult.success
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <div className="font-bold">
                {lastSyncResult.success ? 'Last Private Sync Successful' : 'Sync Incomplete'}
              </div>
              <div className="mt-0.5">{lastSyncResult.message}</div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold cursor-pointer"
            >
              {copiedSql ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Migration SQL Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy supabase_private_migration.sql</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onRefreshStatus}
              disabled={isChecking}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
              <span>Re-check Tables</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onSyncNow}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#115e38] hover:bg-[#0c4a2b] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {isSyncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UploadCloud className="w-3.5 h-3.5" />
            )}
            <span>{isSyncing ? 'Syncing Private Data...' : 'Sync Private Data to Supabase'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
