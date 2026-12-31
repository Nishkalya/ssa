import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Boxes,
  Download,
  ExternalLink,
  FolderTree,
  History,
  Landmark,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Scale,
  ScrollText,
  Search,
  Server,
  SlidersHorizontal,
  Warehouse,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { CloudErpConnectionConfig, TallyConnectionDiagnostic } from '../types/billingTally';
import { SearchablePicker } from './SearchablePicker';
import {
  TallyDataFilterCriteria,
  TallyDataSnapshot,
  TallyDataTab,
  TallyLedgerItem,
  TallySyncFrequency,
  TallyVoucherTypeFilter,
} from '../types/tallyDataView';
import {
  createEmptyTallyDataSnapshot,
  deriveGodownStockRows,
  deriveGstReportRows,
  deriveTrialBalanceRows,
  exportTallyTabToCsv,
  filterTallyCostCenters,
  filterTallyDayBookVouchers,
  filterTallyGodownStock,
  filterTallyGstReports,
  filterTallyLedgers,
  filterTallyOutstandingBills,
  filterTallyStockSummary,
  filterTallyTrialBalance,
  mergePreservingLastGoodSnapshot,
  resolveSystemConnectivityDisplay,
  SYNC_FREQUENCY_MS,
  TALLY_DATA_MODULES,
  TALLY_DATA_SNAPSHOT_STORAGE_KEY,
  TALLY_DATA_SYNC_FREQ_STORAGE_KEY,
} from '../utils/tallyDataView';
import { computeAajKaHisabSummary } from '../utils/aajKaHisab';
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
import {
  formatInr,
  LedgerStatementDrawer,
  TallyDataTableContent,
} from './TallyDataTables';
import { TallyHistoryChangesTab } from './TallyHistoryChangesTab';
import { TallyDashboardTab } from './TallyDashboardTab';
import { TallyChangeRecord } from '../types/tallyHistory';
import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';

interface TallyDataViewProps {
  cloudConfig: CloudErpConnectionConfig;
  currentUser?: ERPUser | null;
  saleOrders?: any[];
  vendorBills?: any[];
  purchaseOrders?: any[];
  paymentTransactions?: any[];
  partyList?: any[];
  itemsList?: any[];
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

const SYNC_FREQ_OPTIONS: { value: TallySyncFrequency; label: string }[] = [
  { value: 'manual', label: 'Manual Sync' },
  { value: '30s', label: 'Auto · 30s' },
  { value: '60s', label: 'Auto · 1 min' },
  { value: '300s', label: 'Auto · 5 min' },
];

const MODULE_ICONS: Record<TallyDataTab, React.FC<{ className?: string }>> = {
  ledgers: BookOpen,
  'outstanding-bills': ReceiptText,
  'stock-summary': Boxes,
  'cost-centers': FolderTree,
  'day-book': ScrollText,
  'trial-balance': Scale,
  'godown-stock': Warehouse,
  'gst-reports': Landmark,
  'history-changes': History,
  dashboard: Activity,
};

type BillScopeFilter = 'ALL' | 'Receivable' | 'Payable' | 'Overdue';
type GstCategoryFilter = 'ALL' | 'Tax Ledger' | 'GSTIN Party';

function formatSyncTime(iso: string): string {
  if (!iso) return 'Not synced yet';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const TallyDataView: React.FC<TallyDataViewProps> = ({
  cloudConfig,
  currentUser,
  saleOrders = [],
  vendorBills = [],
  purchaseOrders = [],
  paymentTransactions = [],
  partyList = [],
  itemsList = [],
  onNotify,
  onOpenConnector,
}) => {
  const canDownloadTallyData = currentUser
    ? hasPermission(currentUser, 'tally_data_view.data.download')
    : true;
  const canManualSyncTally = currentUser
    ? hasPermission(currentUser, 'tally_data_view.data.import')
    : true;
  const canConfigureConnector = currentUser
    ? hasPermission(currentUser, 'billing_tally.connector.configure')
    : false;

  const [initialHistoryChangeId] = useState<string | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('changeId');
    } catch {
      return null;
    }
  });
  const [activeTab, setActiveTab] = useState<TallyDataTab>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'history-changes' || params.get('changeId')) {
        return 'history-changes';
      }
    } catch {
      // ignore URL parse errors
    }
    return 'ledgers';
  });
  const [historyChangeCount, setHistoryChangeCount] = useState<number>(0);
  const [proxyInfo, setProxyInfo] = useState<ServerProxyInfo | null>(null);
  const [billScope, setBillScope] = useState<BillScopeFilter>('ALL');
  const [selectedGodown, setSelectedGodown] = useState<string>('ALL');
  const [gstCategory, setGstCategory] = useState<GstCategoryFilter>('ALL');
  const [focusedRowIndex, setFocusedRowIndex] = useState<number>(-1);
  const [selectedLedger, setSelectedLedger] = useState<TallyLedgerItem | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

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
            vouchers: Array.isArray(parsed.vouchers) ? parsed.vouchers : [],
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
          if (!silent) onNotify?.('warning', diag.summary);
        } else {
          setLiveStatus('offline');
          setLiveLatencyMs(typeof diag.elapsedMs === 'number' ? diag.elapsedMs : null);
          if (!silent) onNotify?.('warning', diag.summary);
        }
      } finally {
        isCheckingRef.current = false;
        setIsCheckingLink(false);
      }
    },
    [activeCompanyName, activeServerUrl, effectiveCloudConfig, onNotify]
  );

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
          const incomingSnapshot: TallyDataSnapshot = {
            ...result.snapshot,
            companyName: result.snapshot.companyName || activeCompanyName,
            serverName: result.snapshot.serverName || activeServerName,
            serverUrl: result.snapshot.serverUrl || activeServerUrl,
            vouchers: Array.isArray(result.snapshot.vouchers) ? result.snapshot.vouchers : [],
          };
          let savedSnapshot = incomingSnapshot;
          setSnapshot((prev) => {
            savedSnapshot = mergePreservingLastGoodSnapshot(prev, incomingSnapshot);
            try {
              localStorage.setItem(TALLY_DATA_SNAPSHOT_STORAGE_KEY, JSON.stringify(savedSnapshot));
            } catch {
              // ignore storage quota errors
            }
            return savedSnapshot;
          });
          setLiveStatus(savedSnapshot.connectivity === 'degraded' ? 'degraded' : 'online');
          setLiveLatencyMs(savedSnapshot.latencyMs || result.diagnostic.latencyMs || null);
          if (!silent) {
            onNotify?.(
              savedSnapshot.connectivity === 'degraded' ? 'warning' : 'success',
              savedSnapshot.connectivity === 'degraded' && savedSnapshot.partialWarnings?.length
                ? `Synced ${savedSnapshot.ledgers.length} ledgers (partial: ${savedSnapshot.partialWarnings[0]}).`
                : `Synced ${savedSnapshot.ledgers.length} ledgers, ${savedSnapshot.outstandingBills.length} bills, ${savedSnapshot.stockSummary.length} stock items, and ${savedSnapshot.vouchers?.length || 0} vouchers from TallyPrime.`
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
          if (!silent) onNotify?.('warning', result.diagnostic.summary);
        } else {
          setLiveStatus('offline');
          setLiveLatencyMs(
            result.diagnostic.latencyMs ?? result.diagnostic.elapsedMs ?? null
          );
          setSnapshot((prev) => ({
            ...prev,
            serverUrl: activeServerUrl,
            connectivity: 'offline',
          }));
          if (!silent) onNotify?.('warning', result.diagnostic.summary);
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [activeCompanyName, activeServerName, activeServerUrl, filters.fromDate, filters.toDate, onNotify]
  );

  useEffect(() => {
    const intervalMs = SYNC_FREQUENCY_MS[syncFrequency];
    if (!intervalMs) return;
    const timer = window.setInterval(() => {
      void handleSyncNow(true);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [syncFrequency, handleSyncNow]);

  // Derived & filtered datasets across all 8 Tally data modules
  const allTrialBalance = useMemo(
    () => deriveTrialBalanceRows(snapshot.ledgers),
    [snapshot.ledgers]
  );
  const allGodownStock = useMemo(
    () => deriveGodownStockRows(snapshot.stockSummary),
    [snapshot.stockSummary]
  );
  const allGstReports = useMemo(
    () => deriveGstReportRows(snapshot.ledgers),
    [snapshot.ledgers]
  );
  const allDayBook = useMemo(() => snapshot.vouchers || [], [snapshot.vouchers]);

  const godownOptions = useMemo(() => {
    const set = new Set<string>();
    for (const row of allGodownStock) set.add(row.godownName);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allGodownStock]);

  const filteredLedgers = useMemo(
    () => filterTallyLedgers(snapshot.ledgers, filters),
    [snapshot.ledgers, filters]
  );
  const filteredBills = useMemo(() => {
    const base = filterTallyOutstandingBills(snapshot.outstandingBills, filters);
    if (billScope === 'Receivable') return base.filter((b) => b.billType === 'Receivable');
    if (billScope === 'Payable') return base.filter((b) => b.billType === 'Payable');
    if (billScope === 'Overdue') return base.filter((b) => b.status === 'Overdue');
    return base;
  }, [snapshot.outstandingBills, filters, billScope]);
  const filteredStock = useMemo(
    () => filterTallyStockSummary(snapshot.stockSummary, filters),
    [snapshot.stockSummary, filters]
  );
  const filteredCostCenters = useMemo(
    () => filterTallyCostCenters(snapshot.costCenters, filters),
    [snapshot.costCenters, filters]
  );
  const filteredDayBook = useMemo(
    () => filterTallyDayBookVouchers(allDayBook, filters),
    [allDayBook, filters]
  );
  const filteredTrialBalance = useMemo(
    () => filterTallyTrialBalance(allTrialBalance, filters),
    [allTrialBalance, filters]
  );
  const filteredGodownStock = useMemo(
    () => filterTallyGodownStock(allGodownStock, filters, selectedGodown),
    [allGodownStock, filters, selectedGodown]
  );
  const filteredGstReports = useMemo(() => {
    const base = filterTallyGstReports(allGstReports, filters);
    if (gstCategory === 'ALL') return base;
    return base.filter((r) => r.category === gstCategory);
  }, [allGstReports, filters, gstCategory]);

  const todayAajKaHisabCount = useMemo(
    () => computeAajKaHisabSummary({ vouchers: allDayBook, day: 'today' }).totalCount,
    [allDayBook]
  );

  const moduleCounts: Record<TallyDataTab, number> = useMemo(
    () => ({
      ledgers: filteredLedgers.length,
      'outstanding-bills': filteredBills.length,
      'stock-summary': filteredStock.length,
      'cost-centers': filteredCostCenters.length,
      'day-book': filteredDayBook.length,
      'trial-balance': filteredTrialBalance.length,
      'godown-stock': filteredGodownStock.length,
      'gst-reports': filteredGstReports.length,
      'history-changes': historyChangeCount,
      dashboard: todayAajKaHisabCount,
    }),
    [
      filteredLedgers.length,
      filteredBills.length,
      filteredStock.length,
      filteredCostCenters.length,
      filteredDayBook.length,
      filteredTrialBalance.length,
      filteredGodownStock.length,
      filteredGstReports.length,
      historyChangeCount,
      todayAajKaHisabCount,
    ]
  );

  const activeModule = useMemo(
    () => TALLY_DATA_MODULES.find((m) => m.id === activeTab) || TALLY_DATA_MODULES[0],
    [activeTab]
  );

  const activeRowCount = moduleCounts[activeTab];

  const hasActiveFilters = Boolean(
    filters.searchQuery.trim() ||
      filters.fromDate ||
      filters.toDate ||
      filters.voucherType !== 'ALL' ||
      billScope !== 'ALL' ||
      selectedGodown !== 'ALL' ||
      gstCategory !== 'ALL'
  );

  const handleResetFilters = useCallback(() => {
    setFilters({
      searchQuery: '',
      fromDate: '',
      toDate: '',
      voucherType: 'ALL',
    });
    setBillScope('ALL');
    setSelectedGodown('ALL');
    setGstCategory('ALL');
    setFocusedRowIndex(-1);
  }, []);

  const handleSelectModule = useCallback((tabId: TallyDataTab) => {
    setActiveTab(tabId);
    setFocusedRowIndex(-1);
  }, []);

  const handleOpenHistoryRecordInTallyView = useCallback(
    (rec: TallyChangeRecord) => {
      if (rec.voucherType === 'Party Master') {
        setActiveTab('ledgers');
        setFilters((prev) => ({ ...prev, searchQuery: rec.partyName }));
      } else if (rec.voucherType === 'Stock Item Master') {
        setActiveTab('stock-summary');
        setFilters((prev) => ({ ...prev, searchQuery: rec.partyName }));
      } else {
        setActiveTab('day-book');
        setFilters((prev) => ({ ...prev, searchQuery: rec.voucherNumber || rec.partyName }));
      }
      onNotify?.(
        'info',
        `Opened ${rec.voucherType} #${rec.voucherNumber} in Tally Data View.`
      );
    },
    [onNotify]
  );

  // Keyboard navigation: 1-8 module switch, / search, Alt+R sync, ↑↓ row focus, Enter statement, Esc clear/close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.altKey && (e.key === 'r' || e.key === 'R')) {
        if (canManualSyncTally) {
          e.preventDefault();
          void handleSyncNow(false);
        }
        return;
      }

      if (e.key === 'Escape') {
        if (selectedLedger) {
          e.preventDefault();
          setSelectedLedger(null);
          return;
        }
        if (filters.searchQuery) {
          e.preventDefault();
          setFilters((prev) => ({ ...prev, searchQuery: '' }));
          return;
        }
        if (isEditable && target) {
          target.blur();
        }
        return;
      }

      if (isEditable || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      const matchedModule = TALLY_DATA_MODULES.find((m) => m.shortcutKey === e.key);
      if (matchedModule) {
        e.preventDefault();
        handleSelectModule(matchedModule.id);
        return;
      }

      if (e.key === 'ArrowDown' && activeRowCount > 0) {
        e.preventDefault();
        setFocusedRowIndex((prev) => (prev < activeRowCount - 1 ? prev + 1 : 0));
        return;
      }

      if (e.key === 'ArrowUp' && activeRowCount > 0) {
        e.preventDefault();
        setFocusedRowIndex((prev) => (prev > 0 ? prev - 1 : activeRowCount - 1));
        return;
      }

      if (e.key === 'Enter' && activeTab === 'ledgers' && focusedRowIndex >= 0) {
        const chosen = filteredLedgers[focusedRowIndex];
        if (chosen) {
          e.preventDefault();
          setSelectedLedger(chosen);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeRowCount,
    activeTab,
    filteredLedgers,
    filters.searchQuery,
    focusedRowIndex,
    handleSelectModule,
    handleSyncNow,
    selectedLedger,
  ]);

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
      dayBookVouchers: filteredDayBook,
      trialBalance: filteredTrialBalance,
      godownStock: filteredGodownStock,
      gstReports: filteredGstReports,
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
    onNotify?.('info', `Exported ${activeModule.label} CSV.`);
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

  const statusTone = useMemo(() => {
    switch (connectivityDisplay.state) {
      case 'online':
        return {
          text: 'text-[#115e38]',
          bg: 'bg-emerald-50 border-emerald-200',
          dot: 'bg-emerald-600',
        };
      case 'syncing':
      case 'checking':
      case 'degraded':
        return {
          text: 'text-amber-800',
          bg: 'bg-amber-50 border-amber-200',
          dot: 'bg-amber-500',
        };
      case 'offline':
        return {
          text: 'text-rose-700',
          bg: 'bg-rose-50 border-rose-200',
          dot: 'bg-rose-600',
        };
      default:
        return {
          text: 'text-slate-700',
          bg: 'bg-slate-100 border-slate-200',
          dot: 'bg-slate-400',
        };
    }
  }, [connectivityDisplay.state]);

  return (
    <div className="space-y-4 w-full min-w-0" data-testid="tally-data-view">
      {/* Compact Command Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#115e38] text-white flex items-center justify-center shrink-0">
            <Server className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                Tally Data View
              </h1>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusTone.bg} ${statusTone.text}`}
                data-testid="connectivity-status-badge"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusTone.dot}`} />
                <span>{connectivityDisplay.label}</span>
                <span
                  data-testid="connectivity-latency"
                  className="font-mono tabular-nums opacity-80"
                >
                  · {connectivityDisplay.latencyLabel}
                </span>
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
              <span className="font-semibold text-slate-800">{activeCompanyName}</span>
              <span>·</span>
              <span className="font-mono text-[11px]">{activeServerName}</span>
              <span>·</span>
              <span className="font-mono text-[11px]">
                {activeServerUrl.replace(/^https?:\/\//, '')}
              </span>
              <span>·</span>
              <span className="text-[11px]" data-testid="last-sync-timestamp">
                Synced {formatSyncTime(snapshot.fetchedAt)}
              </span>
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
            data-testid="tally-check-link-btn"
            onClick={() => void handleCheckConnectivity(false)}
            disabled={isCheckingLink || isSyncing}
            className="h-9 inline-flex items-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
            title="Check TallyPrime XML port 9472 & company loaded state"
          >
            <Activity className={`w-3.5 h-3.5 text-[#115e38] ${isCheckingLink ? 'animate-pulse' : ''}`} />
            <span>{isCheckingLink ? 'Checking' : 'Check Link'}</span>
          </button>

          {activeTab !== 'history-changes' && activeTab !== 'dashboard' && canDownloadTallyData && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={activeRowCount === 0}
              className="h-9 inline-flex items-center gap-1.5 px-3 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}

          {canManualSyncTally && (
            <button
              type="button"
              data-testid="tally-sync-now-btn"
              onClick={() => void handleSyncNow(false)}
              disabled={isSyncing}
              className="h-9 inline-flex items-center gap-1.5 px-4 bg-[#115e38] hover:bg-[#0d4d2e] disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              title="Sync all TallyPrime modules now (Alt+R)"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Unified 1-Row Operational Summary Bar */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-4 py-3 flex items-center justify-between gap-2" data-testid="kpi-connectivity">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-slate-500">Tally XML & Gateway</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs font-bold font-mono text-slate-900 truncate">
              {connectivityDisplay.isReachable ? (
                <Wifi className="w-3.5 h-3.5 text-[#115e38] shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              )}
              <span className="truncate">{activeServerUrl.replace(/^https?:\/\//, '')}</span>
            </div>
            <div
              className="mt-0.5 text-[11px] font-mono text-slate-500 truncate"
              title={`Gateway ${activeGatewayAddress} via ${TALLY_DATA_PROXY_ENDPOINT}`}
            >
              GW {activeGatewayAddress}
            </div>
          </div>
          <a
            href={activePortalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50 shrink-0"
            title="Open TallyCloud browser portal in a new tab"
          >
            <span>Portal</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="px-4 py-3" data-testid="kpi-total-vouchers">
          <div className="text-[11px] font-medium text-slate-500">Vouchers & Ledgers</div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span
              className="text-base font-bold font-mono tabular-nums text-slate-900"
              data-testid="total-vouchers-count"
            >
              {snapshot.voucherStats.totalVouchers.toLocaleString('en-IN')}
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              vouchers · {snapshot.ledgers.length} ledgers
            </span>
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
            S:{snapshot.voucherStats.sales} · P:{snapshot.voucherStats.purchase} · Rc:
            {snapshot.voucherStats.receipt} · Py:{snapshot.voucherStats.payment}
          </div>
        </div>

        <div className="px-4 py-3" data-testid="kpi-outstanding-summary">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-slate-500">Receivables & Payables</span>
            {financialTotals.overdueCount > 0 && (
              <span className="text-[11px] font-semibold font-mono text-rose-700">
                {financialTotals.overdueCount} overdue
              </span>
            )}
          </div>
          <div className="mt-0.5 text-sm font-bold font-mono tabular-nums text-[#115e38]">
            Rec {formatInr(financialTotals.receivableTotal)}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-rose-700">
            Pay {formatInr(financialTotals.payableTotal)}
          </div>
        </div>

        <div className="px-4 py-3" data-testid="kpi-financial-totals">
          <div className="text-[11px] font-medium text-slate-500">Closing Stock Valuation</div>
          <div className="mt-0.5 text-base font-bold font-mono tabular-nums text-slate-900">
            {formatInr(financialTotals.stockValuation)}
          </div>
          <div className="mt-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
            {snapshot.stockSummary.length} stock items · {snapshot.costCenters.length} cost centres
          </div>
        </div>
      </div>

      {/* Compact Actionable Diagnostic Alert */}
      {syncDiagnostic && !syncDiagnostic.ok && (
        <div
          role="alert"
          data-testid="tally-data-diagnostic"
          className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-amber-950">{syncDiagnostic.summary}</span>
                <span className="font-mono text-[10px] font-semibold text-amber-800">
                  [{syncDiagnostic.code}]
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-amber-800 leading-snug">
                {syncDiagnostic.actionHint}
              </p>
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
            {onOpenConnector && canConfigureConnector && (
              <button
                type="button"
                onClick={onOpenConnector}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Connector</span>
              </button>
            )}
            {canManualSyncTally && (
              <button
                type="button"
                onClick={() => void handleSyncNow(false)}
                disabled={isSyncing}
                className="inline-flex items-center gap-1 rounded-lg bg-[#115e38] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0d4d2e] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Retry</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSyncDiagnostic(null)}
              aria-label="Dismiss diagnostic"
              className="rounded-lg p-1 text-amber-700 hover:bg-amber-100 cursor-pointer"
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
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-2 text-xs text-amber-950"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="text-[11px] truncate">
                <strong className="font-semibold">Partial sync:</strong>{' '}
                {snapshot.partialWarnings.join(' · ')}
              </span>
            </div>
            {canManualSyncTally && (
              <button
                type="button"
                onClick={() => void handleSyncNow(false)}
                disabled={isSyncing}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Retry Full Sync</span>
              </button>
            )}
          </div>
        )}

      {/* Prominent Quick-Action Tally Data Modules Grid (1-9 Keyboard Shortcuts) */}
      <nav aria-label="Tally Data Modules" data-testid="tally-modules-grid">
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2">
          {TALLY_DATA_MODULES.map((mod) => {
            const Icon = MODULE_ICONS[mod.id];
            const isActive = activeTab === mod.id;
            const count = moduleCounts[mod.id];
            return (
              <button
                key={mod.id}
                type="button"
                data-testid={`tally-tab-${mod.id}`}
                aria-pressed={isActive}
                onClick={() => handleSelectModule(mod.id)}
                className={`group text-left rounded-xl border px-3 py-2.5 transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                  isActive
                    ? 'bg-emerald-50/80 border-[#115e38] text-[#115e38]'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-[#115e38] text-white'
                        : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200/70'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{mod.label}</div>
                    <div
                      className={`text-[10px] font-mono tabular-nums ${
                        isActive ? 'text-[#115e38]/80' : 'text-slate-400'
                      }`}
                    >
                      {count.toLocaleString('en-IN')} {count === 1 ? 'record' : 'records'}
                    </div>
                  </div>
                </div>
                <kbd
                  className={`hidden sm:inline-flex items-center justify-center w-5 h-5 rounded border text-[10px] font-mono shrink-0 ${
                    isActive
                      ? 'border-emerald-300 bg-white text-[#115e38]'
                      : 'border-slate-200 bg-slate-50 text-slate-400'
                  }`}
                >
                  {mod.shortcutKey}
                </kbd>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Main Data Workspace */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Active Module Context Header */}
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900">{activeModule.label}</h2>
            <p className="text-[11px] text-slate-500">{activeModule.description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 shrink-0">
            <span className="font-mono tabular-nums font-semibold text-slate-700">
              {activeRowCount.toLocaleString('en-IN')} shown
            </span>
            <span className="hidden md:inline text-slate-300">|</span>
            <span className="hidden md:inline font-mono text-[10px] text-slate-400">
              {canManualSyncTally
                ? '1-9 switch · / search · ↑↓ navigate · Alt+R sync'
                : '1-9 switch · / search · ↑↓ navigate'}
            </span>
          </div>
        </div>

        {activeTab === 'dashboard' ? (
          <TallyDashboardTab
            snapshot={snapshot}
            vouchers={allDayBook}
            connectivityState={liveStatus}
            isSyncing={isSyncing}
            saleOrders={saleOrders}
            vendorBills={vendorBills}
            purchaseOrders={purchaseOrders}
            paymentTransactions={paymentTransactions}
            partyList={partyList}
            itemsList={itemsList}
            formatSyncTime={formatSyncTime}
            onSyncNow={canManualSyncTally ? () => void handleSyncNow(false) : undefined}
            onNotify={onNotify}
          />
        ) : activeTab === 'history-changes' ? (
          <TallyHistoryChangesTab
            currentUser={currentUser}
            initialChangeId={initialHistoryChangeId}
            onOpenInTallyView={handleOpenHistoryRecordInTallyView}
            onNotify={onNotify}
            onCountChange={setHistoryChangeCount}
          />
        ) : (
          <>
        {/* Streamlined Search & Contextual Filter Row */}
        <div className="p-3 bg-slate-50/70 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              data-testid="tally-filter-search"
              aria-label={`Search ${activeModule.label}`}
              value={filters.searchQuery}
              onChange={(e) => setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))}
              placeholder={`Search ${activeModule.label.toLowerCase()}... (press /)`}
              className="w-full h-9 pl-8 pr-8 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
            {filters.searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setFilters((prev) => ({ ...prev, searchQuery: '' }))}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Context-aware secondary filter */}
          {activeTab === 'outstanding-bills' ? (
            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shrink-0"
              role="group"
              aria-label="Bill status filter"
            >
              {(['ALL', 'Receivable', 'Payable', 'Overdue'] as BillScopeFilter[]).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => setBillScope(scope)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    billScope === scope
                      ? 'bg-[#115e38] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {scope === 'ALL' ? 'All' : scope}
                </button>
              ))}
            </div>
          ) : activeTab === 'godown-stock' ? (
            <SearchablePicker
              id="tally-filter-godown"
              ariaLabel="Filter by godown"
              dataTestId="tally-filter-godown"
              value={selectedGodown}
              onChange={(val) => setSelectedGodown(val || 'ALL')}
              options={[
                { value: 'ALL', label: `All Godowns (${godownOptions.length})` },
                ...godownOptions.map((g) => ({ value: g, label: g, group: 'Godown' })),
              ]}
              searchPlaceholder="Search godown..."
              headerLabel="Filter by Godown"
              size="sm"
              className="min-w-[180px]"
            />
          ) : activeTab === 'gst-reports' ? (
            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 shrink-0"
              role="group"
              aria-label="GST group filter"
            >
              {(['ALL', 'Tax Ledger', 'GSTIN Party'] as GstCategoryFilter[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setGstCategory(cat)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    gstCategory === cat
                      ? 'bg-[#115e38] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat === 'ALL' ? 'All' : cat === 'Tax Ledger' ? 'Tax Ledgers' : 'GSTIN Parties'}
                </button>
              ))}
            </div>
          ) : activeTab !== 'trial-balance' ? (
            <SearchablePicker
              id="tally-filter-voucher-type"
              ariaLabel="Filter by voucher type"
              dataTestId="tally-filter-voucher-type"
              value={filters.voucherType}
              onChange={(val) =>
                setFilters((prev) => ({
                  ...prev,
                  voucherType: (val || 'ALL') as TallyVoucherTypeFilter,
                }))
              }
              options={VOUCHER_TYPE_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
              searchPlaceholder="Search voucher type..."
              headerLabel="Filter by Voucher Type"
              size="sm"
              className="min-w-[160px]"
            />
          ) : null}

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="date"
              aria-label="From date"
              data-testid="tally-filter-from-date"
              value={filters.fromDate}
              onChange={(e) => setFilters((prev) => ({ ...prev, fromDate: e.target.value }))}
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 font-mono focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              aria-label="To date"
              data-testid="tally-filter-to-date"
              value={filters.toDate}
              onChange={(e) => setFilters((prev) => ({ ...prev, toDate: e.target.value }))}
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 font-mono focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
            />
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={!hasActiveFilters}
              className="h-9 inline-flex items-center gap-1 px-2.5 bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-40 text-slate-700 rounded-lg text-xs font-medium cursor-pointer disabled:cursor-not-allowed"
              title="Reset all filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>
        </div>

        {/* High-Contrast Tabular Content / Loading Skeleton / Empty State */}
        <TallyDataTableContent
          activeTab={activeTab}
          activeModuleLabel={activeModule.label}
          isSyncing={isSyncing}
          hasActiveFilters={hasActiveFilters}
          isOnline={connectivityDisplay.state === 'online'}
          activeCompanyName={activeCompanyName}
          activeServerUrl={activeServerUrl}
          focusedRowIndex={focusedRowIndex}
          onFocusRow={setFocusedRowIndex}
          onSelectLedger={setSelectedLedger}
          onResetFilters={handleResetFilters}
          onSyncNow={canManualSyncTally ? () => void handleSyncNow(false) : undefined}
          ledgers={filteredLedgers}
          bills={filteredBills}
          stock={filteredStock}
          costCenters={filteredCostCenters}
          dayBook={filteredDayBook}
          trialBalance={filteredTrialBalance}
          godownStock={filteredGodownStock}
          gstReports={filteredGstReports}
        />
          </>
        )}
      </div>

      {/* Ledger Statement Inspection Drawer */}
      <LedgerStatementDrawer
        ledger={selectedLedger}
        vouchers={allDayBook}
        bills={snapshot.outstandingBills}
        onClose={() => setSelectedLedger(null)}
      />
    </div>
  );
};
