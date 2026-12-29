import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Boxes,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderTree,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { CloudErpConnectionConfig, TallyConnectionDiagnostic } from '../types/billingTally';
import {
  TallyDataFilterCriteria,
  TallyDataSnapshot,
  TallyDataTab,
  TallySyncFrequency,
  TallyVoucherTypeFilter,
} from '../types/tallyDataView';
import {
  createEmptyTallyDataSnapshot,
  exportTallyTabToCsv,
  filterTallyCostCenters,
  filterTallyLedgers,
  filterTallyOutstandingBills,
  filterTallyStockSummary,
  resolveSystemConnectivityDisplay,
  SYNC_FREQUENCY_MS,
  TALLY_DATA_SNAPSHOT_STORAGE_KEY,
  TALLY_DATA_SYNC_FREQ_STORAGE_KEY,
} from '../utils/tallyDataView';
import {
  isLegacyShobhitEndpoint,
  migrateLegacyShobhitConfig,
  normalizeConnectorUrlInput,
  SHOBHIT_ENTERPRISES_TALLY_PROFILE,
} from '../utils/tallyConnector';
import {
  fetchServerProxyInfo,
  fetchTallyFinancialData,
  ServerProxyInfo,
  TALLY_DATA_PROXY_ENDPOINT,
  testTallyConnection,
} from '../utils/tallySyncClient';

interface TallyDataViewProps {
  cloudConfig: CloudErpConnectionConfig;
  onNotify?: (type: 'success' | 'warning' | 'info', message: string) => void;
  onOpenConnector?: () => void;
}

const VOUCHER_TYPE_OPTIONS: { value: TallyVoucherTypeFilter; label: string }[] = [
  { value: 'ALL', label: 'All Voucher Types' },
  { value: 'Purchase', label: 'Purchase' },
  { value: 'Sales', label: 'Sales' },
  { value: 'Payment', label: 'Payment' },
  { value: 'Receipt', label: 'Receipt' },
  { value: 'Debit Note', label: 'Debit Note' },
  { value: 'Credit Note', label: 'Credit Note' },
  { value: 'Journal', label: 'Journal' },
];

const SYNC_FREQ_OPTIONS: { value: TallySyncFrequency; label: string; shortLabel: string }[] = [
  { value: 'manual', label: 'Manual Sync', shortLabel: 'Manual' },
  { value: '30s', label: 'Auto · 30s', shortLabel: 'Every 30s' },
  { value: '60s', label: 'Auto · 1 min', shortLabel: 'Every 1m' },
  { value: '300s', label: 'Auto · 5 min', shortLabel: 'Every 5m' },
];

function formatInr(amount: number): string {
  const num = Number.isFinite(amount) ? amount : 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatQty(qty: number): string {
  const num = Number.isFinite(qty) ? qty : 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function formatSyncTime(iso: string): string {
  if (!iso) return 'Never synced';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const TallyDataView: React.FC<TallyDataViewProps> = ({
  cloudConfig,
  onNotify,
  onOpenConnector,
}) => {
  const [activeTab, setActiveTab] = useState<TallyDataTab>('ledgers');
  const [proxyInfo, setProxyInfo] = useState<ServerProxyInfo | null>(null);

  const effectiveCloudConfig = useMemo(
    () => migrateLegacyShobhitConfig(cloudConfig).config,
    [cloudConfig]
  );

  const activeServerUrl = useMemo(() => {
    const raw = (
      effectiveCloudConfig.tallyEndpointUrl ||
      proxyInfo?.profile?.tallyEndpointUrl ||
      SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl ||
      'http://103.49.124.156:9472'
    ).trim();
    if (!raw || isLegacyShobhitEndpoint(raw)) {
      return 'http://103.49.124.156:9472';
    }
    return raw;
  }, [effectiveCloudConfig.tallyEndpointUrl, proxyInfo?.profile?.tallyEndpointUrl]);

  const activeGatewayAddress = useMemo(() => {
    const raw = (
      effectiveCloudConfig.gatewayAddress ||
      proxyInfo?.profile?.gatewayAddress ||
      SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress ||
      '103.49.124.155:20210'
    ).trim();
    if (!raw || raw === '103.49.124.156:20210') {
      return '103.49.124.155:20210';
    }
    return raw;
  }, [effectiveCloudConfig.gatewayAddress, proxyInfo?.profile?.gatewayAddress]);

  const activeCompanyName = useMemo(
    () =>
      (
        effectiveCloudConfig.tallyCompanyName ||
        proxyInfo?.profile?.tallyCompanyName ||
        SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyCompanyName ||
        'Shobhit Enterprises'
      ).trim(),
    [effectiveCloudConfig.tallyCompanyName, proxyInfo?.profile?.tallyCompanyName]
  );

  const activeServerName = useMemo(
    () =>
      (
        effectiveCloudConfig.serverName ||
        proxyInfo?.profile?.serverName ||
        SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverName ||
        'WIN-1RM12NA6Q6E'
      ).trim(),
    [effectiveCloudConfig.serverName, proxyInfo?.profile?.serverName]
  );

  const activePortalUrl = useMemo(
    () =>
      normalizeConnectorUrlInput(
        effectiveCloudConfig.endpointUrl ||
          proxyInfo?.profile?.endpointUrl ||
          SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl,
        'https:'
      ) || 'https://shobhit.tallycloud.in',
    [effectiveCloudConfig.endpointUrl, proxyInfo?.profile?.endpointUrl]
  );

  const [snapshot, setSnapshot] = useState<TallyDataSnapshot>(() => {
    try {
      const saved = localStorage.getItem(TALLY_DATA_SNAPSHOT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<TallyDataSnapshot>;
        if (parsed && Array.isArray(parsed.ledgers)) {
          const merged: TallyDataSnapshot = {
            ...createEmptyTallyDataSnapshot(),
            ...parsed,
          };
          let migrated = false;
          if (!merged.serverUrl || isLegacyShobhitEndpoint(merged.serverUrl)) {
            merged.serverUrl = 'http://103.49.124.156:9472';
            migrated = true;
          }
          if (!merged.fetchedAt && merged.latencyMs > 0) {
            merged.latencyMs = 0;
            migrated = true;
          }
          if (migrated) {
            try {
              localStorage.setItem(TALLY_DATA_SNAPSHOT_STORAGE_KEY, JSON.stringify(merged));
            } catch {
              // ignore storage quota errors
            }
          }
          return merged;
        }
      }
    } catch {
      // ignore invalid storage payload
    }
    return createEmptyTallyDataSnapshot();
  });

  const [syncFrequency, setSyncFrequency] = useState<TallySyncFrequency>(() => {
    try {
      const saved = localStorage.getItem(TALLY_DATA_SYNC_FREQ_STORAGE_KEY) as TallySyncFrequency | null;
      if (saved && saved in SYNC_FREQUENCY_MS) return saved;
    } catch {
      // ignore storage errors
    }
    return 'manual';
  });

  const [filters, setFilters] = useState<TallyDataFilterCriteria>({
    searchQuery: '',
    fromDate: '',
    toDate: '',
    voucherType: 'ALL',
  });

  const [isSyncing, setIsSyncing] = useState(false);
  const [isCheckingLink, setIsCheckingLink] = useState(false);
  const [liveStatus, setLiveStatus] = useState<
    'checking' | 'online' | 'degraded' | 'offline' | 'standby'
  >('checking');
  const [liveLatencyMs, setLiveLatencyMs] = useState<number | null>(null);
  const [syncDiagnostic, setSyncDiagnostic] = useState<
    (TallyConnectionDiagnostic & { latencyMs?: number }) | null
  >(null);

  const isSyncingRef = useRef(false);
  const isCheckingRef = useRef(false);

  const handleCheckConnectivity = useCallback(
    async (silent = false) => {
      if (isCheckingRef.current || isSyncingRef.current) return;
      isCheckingRef.current = true;
      setIsCheckingLink(true);
      setLiveStatus('checking');
      try {
        const diag = await testTallyConnection({
          ...effectiveCloudConfig,
          tallyEndpointUrl: activeServerUrl,
          tallyCompanyName: activeCompanyName,
          syncSource: 'tally-xml-9000',
          routingMode: 'server-proxy',
        });
        setSyncDiagnostic(diag);
        if (diag.ok) {
          setLiveStatus('online');
          setLiveLatencyMs(typeof diag.elapsedMs === 'number' ? diag.elapsedMs : null);
          if (!silent) {
            onNotify?.(
              'success',
              `TallyPrime XML Server online (${activeServerUrl.replace(/^https?:\/\//, '')}${
                typeof diag.elapsedMs === 'number' ? ` · ${diag.elapsedMs} ms` : ''
              }).`
            );
          }
        } else if (
          diag.code === 'TALLY_MODAL_BLOCKED' ||
          diag.code === 'TALLY_COMPANY_NOT_LOADED'
        ) {
          setLiveStatus('degraded');
          setLiveLatencyMs(typeof diag.elapsedMs === 'number' ? diag.elapsedMs : null);
          if (!silent) {
            onNotify?.('warning', diag.summary);
          }
        } else {
          setLiveStatus('offline');
          setLiveLatencyMs(typeof diag.elapsedMs === 'number' ? diag.elapsedMs : null);
          if (!silent) {
            onNotify?.('warning', diag.summary);
          }
        }
      } finally {
        isCheckingRef.current = false;
        setIsCheckingLink(false);
      }
    },
    [activeCompanyName, activeServerUrl, effectiveCloudConfig, onNotify]
  );

  // Load non-secret proxy config metadata & verify live System Connectivity on mount
  useEffect(() => {
    let mounted = true;
    void fetchServerProxyInfo().then((info) => {
      if (mounted && info) setProxyInfo(info);
    });
    void handleCheckConnectivity(true);
    return () => {
      mounted = false;
    };
  }, [handleCheckConnectivity]);

  const handleFrequencyChange = (next: TallySyncFrequency) => {
    setSyncFrequency(next);
    try {
      localStorage.setItem(TALLY_DATA_SYNC_FREQ_STORAGE_KEY, next);
    } catch {
      // ignore storage quota errors
    }
  };

  const handleSyncNow = useCallback(
    async (silent = false) => {
      if (isSyncingRef.current) return;
      isSyncingRef.current = true;
      setIsSyncing(true);

      try {
        const result = await fetchTallyFinancialData({
          targetUrl: activeServerUrl,
          companyName: activeCompanyName,
          fromDate: filters.fromDate || undefined,
          toDate: filters.toDate || undefined,
        });

        setSyncDiagnostic(result.diagnostic);

        if (result.diagnostic.ok && result.snapshot) {
          const nextSnapshot: TallyDataSnapshot = {
            ...result.snapshot,
            companyName: result.snapshot.companyName || activeCompanyName,
            serverName: result.snapshot.serverName || activeServerName,
            serverUrl: result.snapshot.serverUrl || activeServerUrl,
          };
          setSnapshot(nextSnapshot);
          setLiveStatus(nextSnapshot.connectivity === 'degraded' ? 'degraded' : 'online');
          setLiveLatencyMs(nextSnapshot.latencyMs || result.diagnostic.latencyMs || null);
          try {
            localStorage.setItem(TALLY_DATA_SNAPSHOT_STORAGE_KEY, JSON.stringify(nextSnapshot));
          } catch {
            // ignore storage quota errors
          }
          if (!silent) {
            onNotify?.(
              nextSnapshot.connectivity === 'degraded' ? 'warning' : 'success',
              nextSnapshot.connectivity === 'degraded' && nextSnapshot.partialWarnings?.length
                ? `Synced ${nextSnapshot.ledgers.length} ledgers (partial: ${nextSnapshot.partialWarnings[0]}).`
                : `Synced ${nextSnapshot.ledgers.length} ledgers, ${nextSnapshot.outstandingBills.length} bills, and ${nextSnapshot.stockSummary.length} stock items from TallyPrime.`
            );
          }
        } else if (
          result.diagnostic.code === 'TALLY_MODAL_BLOCKED' ||
          result.diagnostic.code === 'TALLY_COMPANY_NOT_LOADED'
        ) {
          setLiveStatus('degraded');
          setLiveLatencyMs(
            result.diagnostic.latencyMs ?? result.diagnostic.elapsedMs ?? null
          );
          setSnapshot((prev) => ({
            ...prev,
            serverUrl: activeServerUrl,
            connectivity: 'degraded',
          }));
          if (!silent) {
            onNotify?.('warning', result.diagnostic.summary);
          }
        } else {
          // Preserve cached snapshot while accurately updating live connectivity status
          setLiveStatus('offline');
          setLiveLatencyMs(
            result.diagnostic.latencyMs ?? result.diagnostic.elapsedMs ?? null
          );
          setSnapshot((prev) => ({
            ...prev,
            serverUrl: activeServerUrl,
            connectivity: 'offline',
          }));
          if (!silent) {
            onNotify?.('warning', result.diagnostic.summary);
          }
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [activeCompanyName, activeServerName, activeServerUrl, filters.fromDate, filters.toDate, onNotify]
  );

  // Scheduled auto-sync timer
  useEffect(() => {
    const intervalMs = SYNC_FREQUENCY_MS[syncFrequency];
    if (!intervalMs) return;
    const timer = window.setInterval(() => {
      void handleSyncNow(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [syncFrequency, handleSyncNow]);

  // Filtered datasets across all 4 tabs
  const filteredLedgers = useMemo(
    () => filterTallyLedgers(snapshot.ledgers, filters),
    [snapshot.ledgers, filters]
  );
  const filteredBills = useMemo(
    () => filterTallyOutstandingBills(snapshot.outstandingBills, filters),
    [snapshot.outstandingBills, filters]
  );
  const filteredStock = useMemo(
    () => filterTallyStockSummary(snapshot.stockSummary, filters),
    [snapshot.stockSummary, filters]
  );
  const filteredCostCenters = useMemo(
    () => filterTallyCostCenters(snapshot.costCenters, filters),
    [snapshot.costCenters, filters]
  );

  const hasActiveFilters = Boolean(
    filters.searchQuery.trim() ||
      filters.fromDate ||
      filters.toDate ||
      filters.voucherType !== 'ALL'
  );

  const handleResetFilters = () => {
    setFilters({
      searchQuery: '',
      fromDate: '',
      toDate: '',
      voucherType: 'ALL',
    });
  };

  // Summary metrics
  const financialTotals = useMemo(() => {
    let receivableTotal = 0;
    let payableTotal = 0;
    let overdueCount = 0;
    for (const bill of snapshot.outstandingBills) {
      if (bill.billType === 'Receivable') receivableTotal += bill.pendingAmount;
      else payableTotal += bill.pendingAmount;
      if (bill.status === 'Overdue') overdueCount += 1;
    }
    const stockValuation = snapshot.stockSummary.reduce((sum, s) => sum + s.closingValue, 0);
    return {
      receivableTotal,
      payableTotal,
      overdueCount,
      stockValuation,
    };
  }, [snapshot.outstandingBills, snapshot.stockSummary]);

  const handleExportCsv = () => {
    const csv = exportTallyTabToCsv(activeTab, {
      ledgers: filteredLedgers,
      outstandingBills: filteredBills,
      stockSummary: filteredStock,
      costCenters: filteredCostCenters,
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tally-${activeTab}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify?.('info', `Exported ${activeTab.replace('-', ' ')} CSV.`);
  };

  const timeoutCapSec = proxyInfo ? Math.round(proxyInfo.timeoutMs / 1000) : 8;

  const connectivityDisplay = useMemo(
    () =>
      resolveSystemConnectivityDisplay({
        isSyncing,
        isCheckingLink,
        liveStatus,
        liveLatencyMs,
        diagnosticCode: syncDiagnostic?.code,
        timeoutSec: timeoutCapSec,
      }),
    [isSyncing, isCheckingLink, liveStatus, liveLatencyMs, syncDiagnostic?.code, timeoutCapSec]
  );

  const connectivityBadge = useMemo(() => {
    switch (connectivityDisplay.state) {
      case 'syncing':
      case 'checking':
        return {
          label: connectivityDisplay.label,
          cls: 'bg-amber-50 text-amber-800 border-amber-200',
          dot: 'bg-amber-500 animate-pulse',
        };
      case 'online':
        return {
          label: connectivityDisplay.label,
          cls: 'bg-emerald-50 text-[#115e38] border-emerald-200',
          dot: 'bg-emerald-600',
        };
      case 'degraded':
        return {
          label: connectivityDisplay.label,
          cls: 'bg-amber-50 text-amber-800 border-amber-200',
          dot: 'bg-amber-500',
        };
      case 'offline':
        return {
          label: connectivityDisplay.label,
          cls: 'bg-rose-50 text-rose-700 border-rose-200',
          dot: 'bg-rose-600',
        };
      default:
        return {
          label: connectivityDisplay.label,
          cls: 'bg-slate-100 text-slate-700 border-slate-200',
          dot: 'bg-slate-400',
        };
    }
  }, [connectivityDisplay]);

  const activeFreqLabel =
    SYNC_FREQ_OPTIONS.find((f) => f.value === syncFrequency)?.shortLabel || 'Manual';

  const tabs: {
    id: TallyDataTab;
    label: string;
    count: number;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'ledgers', label: 'Ledgers', count: filteredLedgers.length, icon: BookOpen },
    {
      id: 'outstanding-bills',
      label: 'Outstanding Bills',
      count: filteredBills.length,
      icon: ReceiptText,
    },
    { id: 'stock-summary', label: 'Stock Summary', count: filteredStock.length, icon: Boxes },
    {
      id: 'cost-centers',
      label: 'Cost Centers',
      count: filteredCostCenters.length,
      icon: FolderTree,
    },
  ];

  const activeRowCount =
    activeTab === 'ledgers'
      ? filteredLedgers.length
      : activeTab === 'outstanding-bills'
      ? filteredBills.length
      : activeTab === 'stock-summary'
      ? filteredStock.length
      : filteredCostCenters.length;

  return (
    <div className="space-y-4 w-full min-w-0" data-testid="tally-data-view">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#115e38] text-white flex items-center justify-center shrink-0">
            <Server className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight truncate">
              Tally Data View
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
              <span className="font-semibold text-slate-700">{activeCompanyName}</span>
              <span>·</span>
              <span className="font-mono">{activeServerName}</span>
              <span>·</span>
              <span className="font-mono">{activeServerUrl}</span>
              <span>·</span>
              <span className="font-mono">GW {activeGatewayAddress}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Sync frequency"
            data-testid="tally-sync-frequency"
            value={syncFrequency}
            onChange={(e) => handleFrequencyChange(e.target.value as TallySyncFrequency)}
            className="h-9 px-2.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38] cursor-pointer"
          >
            {SYNC_FREQ_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={activeRowCount === 0}
            className="h-9 inline-flex items-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            data-testid="tally-sync-now-btn"
            onClick={() => void handleSyncNow(false)}
            disabled={isSyncing}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 bg-[#115e38] hover:bg-[#0d4d2e] disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{isSyncing ? 'Syncing...' : 'Sync Tally Data'}</span>
          </button>
        </div>
      </div>

      {/* 4-Card Connectivity, Sync Frequency, Vouchers & Financial Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {/* Card 1: System Connectivity */}
        <div
          className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-2"
          data-testid="kpi-connectivity"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              System Connectivity
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${connectivityBadge.cls}`}
              data-testid="connectivity-status-badge"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${connectivityBadge.dot}`} />
              {connectivityBadge.label}
            </span>
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[13px] font-bold text-slate-900 font-mono">
              {connectivityDisplay.isReachable ? (
                <Wifi className="w-4 h-4 text-[#115e38] shrink-0" />
              ) : (
                <WifiOff
                  className={`w-4 h-4 shrink-0 ${
                    connectivityDisplay.state === 'offline' ? 'text-rose-500' : 'text-slate-400'
                  }`}
                />
              )}
              <span className="break-all" title={activeServerUrl}>
                {activeServerUrl.replace(/^https?:\/\//, '')}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-mono text-slate-500 whitespace-nowrap"
                title={`Host ${activeServerName} · Gateway ${activeGatewayAddress}`}
              >
                GW {activeGatewayAddress}
              </span>
              <span
                data-testid="connectivity-latency"
                className={`text-[11px] font-mono font-semibold tabular-nums shrink-0 ${
                  connectivityDisplay.state === 'online'
                    ? 'text-[#115e38]'
                    : connectivityDisplay.state === 'offline'
                    ? 'text-rose-700'
                    : 'text-slate-600'
                }`}
              >
                {connectivityDisplay.latencyLabel}
              </span>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            <span className="inline-flex items-center gap-1 text-[#115e38] font-medium truncate">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{TALLY_DATA_PROXY_ENDPOINT}</span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[10px] text-slate-400">{timeoutCapSec}s cap</span>
              <button
                type="button"
                data-testid="tally-check-link-btn"
                onClick={() => void handleCheckConnectivity(false)}
                disabled={isCheckingLink || isSyncing}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-semibold text-slate-700 disabled:opacity-50 cursor-pointer"
                title="Ping TallyPrime XML Server (Port 9472)"
              >
                <Activity className={`w-3 h-3 text-[#115e38] ${isCheckingLink ? 'animate-pulse' : ''}`} />
                <span>{isCheckingLink ? 'Checking' : 'Check'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Card 2: Sync Frequency & Timestamp */}
        <div
          className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-2"
          data-testid="kpi-sync-frequency"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Sync Frequency
            </span>
            <Clock className="w-4 h-4 text-slate-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-bold text-slate-900 tracking-tight">
              {activeFreqLabel}
            </span>
            <span className="text-[11px] font-medium text-slate-500 truncate">
              {activeServerName}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100 pt-2">
            <span>Last Sync</span>
            <span className="font-mono text-slate-700" data-testid="last-sync-timestamp">
              {formatSyncTime(snapshot.fetchedAt)}
            </span>
          </div>
        </div>

        {/* Card 3: Total Voucher Counts */}
        <div
          className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-2"
          data-testid="kpi-total-vouchers"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Total Vouchers
            </span>
            <Activity className="w-4 h-4 text-[#115e38]" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span
              className="text-2xl font-bold text-slate-900 font-mono tabular-nums leading-none"
              data-testid="total-vouchers-count"
            >
              {snapshot.voucherStats.totalVouchers.toLocaleString('en-IN')}
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              {snapshot.ledgers.length} ledgers
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 border-t border-slate-100 pt-2 tabular-nums">
            <span>S:{snapshot.voucherStats.sales}</span>
            <span>P:{snapshot.voucherStats.purchase}</span>
            <span>Rc:{snapshot.voucherStats.receipt}</span>
            <span>Py:{snapshot.voucherStats.payment}</span>
            <span>J:{snapshot.voucherStats.journal}</span>
          </div>
        </div>

        {/* Card 4: Live Financial Totals */}
        <div
          className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col justify-between gap-2"
          data-testid="kpi-financial-totals"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Closing Stock & Bills
            </span>
            <FileSpreadsheet className="w-4 h-4 text-slate-400" />
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-bold text-slate-900 font-mono tabular-nums">
              {formatInr(financialTotals.stockValuation)}
            </span>
            {financialTotals.overdueCount > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                {financialTotals.overdueCount} Overdue
              </span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] border-t border-slate-100 pt-2 font-mono tabular-nums">
            <span className="text-emerald-700">
              Rec: {formatInr(financialTotals.receivableTotal)}
            </span>
            <span className="text-rose-700">
              Pay: {formatInr(financialTotals.payableTotal)}
            </span>
          </div>
        </div>
      </div>

      {/* Actionable Diagnostic Banner (on error/timeout/firewall/offline or partial degraded sync) */}
      {syncDiagnostic && !syncDiagnostic.ok && (
        <div
          role="alert"
          data-testid="tally-data-diagnostic"
          className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-amber-900">{syncDiagnostic.summary}</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 font-mono text-[10px] font-semibold text-amber-900">
                  {syncDiagnostic.code}
                </span>
                {typeof syncDiagnostic.listenerAlive === 'boolean' && (
                  <span
                    className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-semibold ${
                      syncDiagnostic.listenerAlive
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    Port 9472: {syncDiagnostic.listenerAlive ? 'Running' : 'Unreachable'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-amber-800 leading-snug">{syncDiagnostic.actionHint}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={activePortalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
            >
              <ExternalLink className="w-3 h-3" />
              <span>TallyCloud</span>
            </a>
            {onOpenConnector && (
              <button
                type="button"
                onClick={onOpenConnector}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Connector</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCheckConnectivity(false)}
              disabled={isCheckingLink || isSyncing}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
            >
              <Activity className="w-3 h-3" />
              <span>Check Link</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSyncNow(false)}
              disabled={isSyncing}
              className="inline-flex items-center gap-1 rounded-lg bg-[#115e38] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0d4d2e] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Retry Sync</span>
            </button>
            <button
              type="button"
              onClick={() => setSyncDiagnostic(null)}
              aria-label="Dismiss diagnostic"
              className="rounded-lg p-1.5 text-amber-700 hover:bg-amber-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {liveStatus === 'degraded' &&
        snapshot.partialWarnings &&
        snapshot.partialWarnings.length > 0 &&
        (!syncDiagnostic || syncDiagnostic.ok) && (
          <div
            role="status"
            data-testid="tally-data-degraded-banner"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-950"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-[11px] leading-snug">
                <span className="font-bold">Partial TallyPrime sync:</span>{' '}
                {snapshot.partialWarnings.join(' · ')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleSyncNow(false)}
              disabled={isSyncing}
              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Retry Full Sync</span>
            </button>
          </div>
        )}

      {/* Main Data Panel: Tabs + Search/Date/Voucher Filter Bar + High-Density Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Category Tabs */}
        <div className="border-b border-slate-200 px-3 pt-2.5 flex items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                data-testid={`tally-tab-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'border-[#115e38] text-[#115e38]'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono tabular-nums ${
                    isActive
                      ? 'bg-emerald-50 text-[#115e38]'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search, Date Range & Voucher Type Filters */}
        <div className="p-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
          <div className="relative lg:col-span-4">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="tally-filter-search"
              value={filters.searchQuery}
              onChange={(e) => setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))}
              placeholder={`Search ${activeTab.replace('-', ' ')}...`}
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Filter by voucher type"
              data-testid="tally-filter-voucher-type"
              value={filters.voucherType}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  voucherType: e.target.value as TallyVoucherTypeFilter,
                }))
              }
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38] cursor-pointer"
            >
              {VOUCHER_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:col-span-2 lg:col-span-4">
            <input
              type="date"
              aria-label="From date"
              data-testid="tally-filter-from-date"
              value={filters.fromDate}
              onChange={(e) => setFilters((prev) => ({ ...prev, fromDate: e.target.value }))}
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 font-mono focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
            <input
              type="date"
              aria-label="To date"
              data-testid="tally-filter-to-date"
              value={filters.toDate}
              onChange={(e) => setFilters((prev) => ({ ...prev, toDate: e.target.value }))}
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 font-mono focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
          </div>

          <div className="lg:col-span-1 flex justify-end">
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={!hasActiveFilters}
              className="h-9 w-full lg:w-auto inline-flex items-center justify-center gap-1 px-2.5 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 text-slate-700 rounded-lg text-xs font-medium cursor-pointer disabled:cursor-not-allowed"
              title="Reset filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="lg:hidden">Reset</span>
            </button>
          </div>
        </div>

        {/* Table Content */}
        {activeRowCount === 0 ? (
          <div className="py-12 px-4 text-center" data-testid="tally-empty-state">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Server className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-slate-800">
              {hasActiveFilters
                ? 'No matching Tally records for active filters'
                : connectivityDisplay.state === 'online'
                ? `Connected to ${activeCompanyName} (${activeServerUrl.replace(/^https?:\/\//, '')}) — ready to sync`
                : 'No TallyPrime records synced yet'}
            </p>
            <div className="mt-3 flex items-center justify-center gap-2">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear Filters
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSyncNow(false)}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#115e38] hover:bg-[#0d4d2e] text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                  Sync Tally Data
                </button>
              )}
            </div>
          </div>
        ) : activeTab === 'ledgers' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" data-testid="table-ledgers">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Ledger Name</th>
                  <th className="py-2.5 px-3">Parent Group</th>
                  <th className="py-2.5 px-3">GSTIN</th>
                  <th className="py-2.5 px-3 text-right">Opening</th>
                  <th className="py-2.5 px-3 text-right">Total Debit</th>
                  <th className="py-2.5 px-3 text-right">Total Credit</th>
                  <th className="py-2.5 px-3 text-right">Closing Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredLedgers.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{item.name}</td>
                    <td className="py-2.5 px-3 text-slate-600">{item.parentGroup}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                      {item.gstin || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatInr(item.openingBalance)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatInr(item.debitTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatInr(item.creditTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                      <span className="text-slate-900">{formatInr(item.closingBalance)}</span>
                      <span
                        className={`ml-1.5 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          item.balanceType === 'Dr'
                            ? 'bg-emerald-50 text-[#115e38]'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {item.balanceType}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : activeTab === 'outstanding-bills' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" data-testid="table-outstanding-bills">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Bill Ref</th>
                  <th className="py-2.5 px-3">Party Name</th>
                  <th className="py-2.5 px-3">Voucher Type</th>
                  <th className="py-2.5 px-3">Bill Date</th>
                  <th className="py-2.5 px-3">Due Date</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Opening</th>
                  <th className="py-2.5 px-3 text-right">Pending Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredBills.map((bill) => (
                  <tr key={bill.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">
                      {bill.billRef}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-800">{bill.partyName}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                        {bill.voucherType}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 tabular-nums">
                      {bill.billDate}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 tabular-nums">
                      {bill.dueDate}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          bill.status === 'Overdue'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : 'bg-emerald-50 text-[#115e38] border border-emerald-200'
                        }`}
                      >
                        {bill.status === 'Overdue' ? `Overdue · ${bill.overdueDays}d` : 'Current'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {formatInr(bill.openingAmount)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                      <span
                        className={
                          bill.billType === 'Receivable' ? 'text-[#115e38]' : 'text-rose-700'
                        }
                      >
                        {formatInr(bill.pendingAmount)}
                      </span>
                      <span className="ml-1.5 text-[10px] text-slate-500 uppercase">
                        {bill.billType === 'Receivable' ? 'Rec' : 'Pay'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : activeTab === 'stock-summary' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" data-testid="table-stock-summary">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Stock Item</th>
                  <th className="py-2.5 px-3">Group</th>
                  <th className="py-2.5 px-3">Unit</th>
                  <th className="py-2.5 px-3 text-right">Opening</th>
                  <th className="py-2.5 px-3 text-right">Inward</th>
                  <th className="py-2.5 px-3 text-right">Outward</th>
                  <th className="py-2.5 px-3 text-right">Closing Qty</th>
                  <th className="py-2.5 px-3 text-right">Rate</th>
                  <th className="py-2.5 px-3 text-right">Closing Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredStock.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{item.itemName}</td>
                    <td className="py-2.5 px-3 text-slate-600">{item.itemGroup}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 uppercase">
                      {item.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {formatQty(item.openingQty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#115e38]">
                      +{formatQty(item.inwardQty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700">
                      -{formatQty(item.outwardQty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatQty(item.closingQty)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                      {formatInr(item.closingRate)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatInr(item.closingValue)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse" data-testid="table-cost-centers">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Cost Center</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Parent Center</th>
                  <th className="py-2.5 px-3 text-right">Vouchers</th>
                  <th className="py-2.5 px-3 text-right">Revenue</th>
                  <th className="py-2.5 px-3 text-right">Expense</th>
                  <th className="py-2.5 px-3 text-right">Net Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredCostCenters.map((cc) => (
                  <tr key={cc.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{cc.name}</td>
                    <td className="py-2.5 px-3 text-slate-600">{cc.category}</td>
                    <td className="py-2.5 px-3 text-slate-600">{cc.parentCenter}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {cc.voucherCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#115e38]">
                      {formatInr(cc.allocatedRevenue)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-rose-700">
                      {formatInr(cc.allocatedExpense)}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                        cc.netMargin >= 0 ? 'text-[#115e38]' : 'text-rose-700'
                      }`}
                    >
                      {formatInr(cc.netMargin)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
