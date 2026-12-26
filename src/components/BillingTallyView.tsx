import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Code2,
  Download,
  FileCode2,
  Link2,
  RefreshCw,
  Search,
  Send,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  BillingReconciliationRow,
  CloudErpConnectionConfig,
  CloudErpVoucherRecord,
  TallyConnectionDiagnostic,
  TallyPunchRecord,
  TallySyncStatus,
  TallyVoucherCategory,
} from '../types/billingTally';
import { PaymentTransaction } from '../types/payment';
import { SaleOrder } from '../types/saleOrders';
import { PartyRecord } from '../types/partyManagement';
import { DebitCreditNoteRecord } from '../types/debitCredit';
import type { VendorBillRecord } from './PurchaseReceivingView';
import {
  buildLocalBillingVouchers,
  calculateBillingTallyMetrics,
  generateTallyJsonPackage,
  generateTallyPrimeXml,
  reconcileLocalWithCloudErp,
} from '../utils/billingTally';
import { SHOBHIT_ENTERPRISES_TALLY_PROFILE } from '../utils/tallyConnector';
import {
  pushXmlToTallyServer,
  syncCloudOrTallyVouchers,
  TALLY_PROXY_ENDPOINT,
  testTallyConnection,
} from '../utils/tallySyncClient';
import { TallyConnectorPanel } from './TallyConnectorPanel';
import { formatINR } from '../utils/purchaseOrders';
import { formatAttributionTimestamp } from '../utils/auditTrail';
import {
  ERP_SHORTCUT_EVENT,
  ErpShortcutEventDetail,
  getNextRowIndex,
  isEditableElement,
} from '../utils/keyboardShortcuts';

interface BillingTallyViewProps {
  vendorBills: VendorBillRecord[];
  saleOrders: SaleOrder[];
  debitCreditNotes: DebitCreditNoteRecord[];
  partyList: PartyRecord[];
  paymentTransactions: PaymentTransaction[];
  cloudConfig: CloudErpConnectionConfig;
  cloudRecords: CloudErpVoucherRecord[];
  punchRecords: TallyPunchRecord[];
  currentUser: { id: string; name: string; role: string };
  onUpdateCloudConfig: (next: CloudErpConnectionConfig) => void;
  onUpdateCloudRecords: (records: CloudErpVoucherRecord[]) => void;
  onVerifyVoucher: (row: BillingReconciliationRow) => void;
  onPunchVouchers: (rows: BillingReconciliationRow[], exportFormat: 'xml' | 'json') => void;
  onRefreshData: () => Promise<void> | void;
  onNotify?: (type: 'success' | 'warning' | 'info', message: string) => void;
}

const CATEGORY_TABS: Array<'ALL' | TallyVoucherCategory> = [
  'ALL',
  'Purchase Bill',
  'Sales Invoice',
  'Debit Note',
];

const STATUS_FILTERS: Array<'ALL' | TallySyncStatus> = [
  'ALL',
  'Pending',
  'Verified',
  'Mismatch',
  'Punched to Tally',
];

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function getSyncBadgeClass(status: TallySyncStatus): string {
  switch (status) {
    case 'Punched to Tally':
      return 'bg-emerald-50 text-[#115e38] border-emerald-200';
    case 'Verified':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'Mismatch':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Pending':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

function getCategoryBadgeClass(cat: TallyVoucherCategory): string {
  switch (cat) {
    case 'Purchase Bill':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Sales Invoice':
      return 'bg-emerald-50 text-[#115e38] border-emerald-200';
    case 'Debit Note':
      return 'bg-rose-50 text-rose-700 border-rose-200';
  }
}

export const BillingTallyView: React.FC<BillingTallyViewProps> = ({
  vendorBills,
  saleOrders,
  debitCreditNotes,
  partyList,
  paymentTransactions,
  cloudConfig,
  cloudRecords,
  punchRecords,
  currentUser,
  onUpdateCloudConfig,
  onUpdateCloudRecords,
  onVerifyVoucher,
  onPunchVouchers,
  onRefreshData,
  onNotify,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | TallyVoucherCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TallySyncStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [isPushingTally, setIsPushingTally] = useState(false);
  const [syncDiagnostic, setSyncDiagnostic] = useState<TallyConnectionDiagnostic | null>(null);
  const [activeRowIndex, setActiveRowIndex] = useState<number>(-1);
  const fromDateInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const isSyncingRef = useRef(false);
  const isPushingRef = useRef(false);
  const isTestingRef = useRef(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);

  // Cloud ERP & TallyPrime Connector panel
  const [showConnectorModal, setShowConnectorModal] = useState(false);

  // Tally XML / JSON Preview Modal state
  const [previewPayload, setPreviewPayload] = useState<{
    title: string;
    format: 'xml' | 'json';
    content: string;
    filename: string;
  } | null>(null);

  // 1. Build finalized Local ERP vouchers
  const localVouchers = useMemo(
    () =>
      buildLocalBillingVouchers({
        vendorBills,
        saleOrders,
        debitCreditNotes,
        partyList,
        paymentTransactions,
      }),
    [vendorBills, saleOrders, debitCreditNotes, partyList, paymentTransactions]
  );

  // 2. Side-by-side Dual-Column Reconciliation with Cloud-Connected ERP Data
  const allRows = useMemo(
    () =>
      reconcileLocalWithCloudErp(
        localVouchers,
        cloudRecords,
        cloudConfig.connected,
        punchRecords
      ),
    [localVouchers, cloudRecords, cloudConfig.connected, punchRecords]
  );

  const metrics = useMemo(() => calculateBillingTallyMetrics(allRows), [allRows]);

  // 3. Apply Toolbar Filters
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRows.filter((row) => {
      if (categoryFilter !== 'ALL' && row.local.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && row.syncStatus !== statusFilter) return false;
      if (fromDate && row.local.date < fromDate) return false;
      if (toDate && row.local.date > toDate) return false;
      if (q) {
        const hay = [
          row.local.voucherNo,
          row.local.partyName,
          row.local.partyGstin || '',
          row.local.sourceRef,
          row.local.category,
          row.syncStatus,
          row.cloud?.voucherNo || '',
          row.cloud?.partyName || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, categoryFilter, statusFilter, fromDate, toDate, searchQuery]);

  const verifiedReadyRows = useMemo(
    () => allRows.filter((r) => r.syncStatus === 'Verified'),
    [allRows]
  );

  // Refresh Local + Pull TallyPrime Port 9000 or Cloud ERP Endpoint via Server Proxy / Direct Browser
  const handleSyncCloudErp = async () => {
    if (isSyncingCloud || isSyncingRef.current) return;
    isSyncingRef.current = true;
    setIsSyncingCloud(true);
    try {
      await onRefreshData();
      const hasConfiguredTarget = Boolean(
        cloudConfig.tallyEndpointUrl?.trim() || cloudConfig.endpointUrl?.trim()
      );
      if (cloudConfig.connected && hasConfiguredTarget) {
        const result = await syncCloudOrTallyVouchers(cloudConfig);
        setSyncDiagnostic(result.diagnostic);
        if (result.diagnostic.ok && result.vouchers) {
          onUpdateCloudRecords(result.vouchers);
          onUpdateCloudConfig({
            ...cloudConfig,
            lastSyncedAt: new Date().toISOString(),
            lastError: null,
            lastDiagnosticCode: 'OK',
          });
          onNotify?.('success', result.diagnostic.summary);
        } else {
          // Preserve cached cloud snapshot without wiping existing records
          onUpdateCloudConfig({
            ...cloudConfig,
            lastError: result.diagnostic.summary,
            lastDiagnosticCode: result.diagnostic.code,
          });
          onNotify?.(
            'warning',
            `${result.diagnostic.summary} Preserving cached snapshot (${cloudRecords.length} voucher(s)).`
          );
        }
      } else {
        onNotify?.('info', 'Refreshed finalized local bills and reconciliation status.');
      }
    } finally {
      isSyncingRef.current = false;
      setIsSyncingCloud(false);
    }
  };

  const handleQuickTestBarConnection = async () => {
    if (isTestingConnection || isTestingRef.current) return;
    isTestingRef.current = true;
    setIsTestingConnection(true);
    try {
      const diag = await testTallyConnection(cloudConfig);
      setSyncDiagnostic(diag);
      onUpdateCloudConfig({
        ...cloudConfig,
        lastError: diag.ok ? null : diag.summary,
        lastDiagnosticCode: diag.code,
      });
      onNotify?.(diag.ok ? 'success' : 'warning', diag.summary);
    } finally {
      isTestingRef.current = false;
      setIsTestingConnection(false);
    }
  };

  const handleOpenConnector = () => setShowConnectorModal(true);

  const handlePunchSingle = async (
    row: BillingReconciliationRow,
    format: 'xml' | 'json' = 'xml'
  ) => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      const json = generateTallyJsonPackage(
        [row],
        cloudConfig.tallyCompanyName,
        currentUser.name
      );
      triggerFileDownload(
        `tally-${row.local.voucherNo.toLowerCase()}-${stamp}.json`,
        json,
        'application/json;charset=utf-8;'
      );
      onPunchVouchers([row], 'json');
      return;
    }

    const xml = generateTallyPrimeXml([row], cloudConfig.tallyCompanyName);
    const shouldTryLivePush =
      cloudConfig.connected &&
      Boolean(
        cloudConfig.tallyEndpointUrl?.trim()
      );

    if (shouldTryLivePush) {
      if (isPushingRef.current) return;
      isPushingRef.current = true;
      setIsPushingTally(true);
      try {
        const pushResult = await pushXmlToTallyServer(cloudConfig, xml);
        setSyncDiagnostic(pushResult);
        if (pushResult.ok) {
          onPunchVouchers([row], 'xml');
          onNotify?.('success', pushResult.summary);
          return;
        }
        // Seamless TallyPrime XML file download fallback
        triggerFileDownload(
          `tally-${row.local.voucherNo.toLowerCase()}-${stamp}.xml`,
          xml,
          'application/xml;charset=utf-8;'
        );
        onPunchVouchers([row], 'xml');
        onNotify?.(
          'warning',
          `${pushResult.summary} Downloaded TallyPrime XML fallback for manual import.`
        );
        return;
      } finally {
        isPushingRef.current = false;
        setIsPushingTally(false);
      }
    }

    triggerFileDownload(
      `tally-${row.local.voucherNo.toLowerCase()}-${stamp}.xml`,
      xml,
      'application/xml;charset=utf-8;'
    );
    onPunchVouchers([row], 'xml');
  };

  const handlePunchAllVerified = async () => {
    if (verifiedReadyRows.length === 0) {
      onNotify?.('warning', 'Verify at least one voucher before bulk punching to Tally.');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const xml = generateTallyPrimeXml(verifiedReadyRows, cloudConfig.tallyCompanyName);

    const shouldTryLivePush =
      cloudConfig.connected &&
      Boolean(
        cloudConfig.tallyEndpointUrl?.trim()
      );

    if (shouldTryLivePush) {
      if (isPushingRef.current) return;
      isPushingRef.current = true;
      setIsPushingTally(true);
      try {
        const pushResult = await pushXmlToTallyServer(cloudConfig, xml);
        setSyncDiagnostic(pushResult);
        if (pushResult.ok) {
          onPunchVouchers(verifiedReadyRows, 'xml');
          onNotify?.('success', pushResult.summary);
          return;
        }
        triggerFileDownload(
          `tally-bulk-verified-${stamp}.xml`,
          xml,
          'application/xml;charset=utf-8;'
        );
        onPunchVouchers(verifiedReadyRows, 'xml');
        onNotify?.(
          'warning',
          `${pushResult.summary} Downloaded bulk TallyPrime XML fallback (${verifiedReadyRows.length} vouchers).`
        );
        return;
      } finally {
        isPushingRef.current = false;
        setIsPushingTally(false);
      }
    }

    triggerFileDownload(
      `tally-bulk-verified-${stamp}.xml`,
      xml,
      'application/xml;charset=utf-8;'
    );
    onPunchVouchers(verifiedReadyRows, 'xml');
  };

  const handleExportFiltered = (format: 'xml' | 'json') => {
    if (filteredRows.length === 0) {
      onNotify?.('warning', 'No vouchers match the current filters.');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'xml') {
      const xml = generateTallyPrimeXml(filteredRows, cloudConfig.tallyCompanyName);
      triggerFileDownload(
        `tallyprime-vouchers-${stamp}.xml`,
        xml,
        'application/xml;charset=utf-8;'
      );
      onNotify?.(
        'success',
        `Downloaded TallyPrime XML for ${filteredRows.length} voucher(s) & linked payments.`
      );
    } else {
      const json = generateTallyJsonPackage(
        filteredRows,
        cloudConfig.tallyCompanyName,
        currentUser.name
      );
      triggerFileDownload(
        `tallyprime-vouchers-${stamp}.json`,
        json,
        'application/json;charset=utf-8;'
      );
      onNotify?.(
        'success',
        `Downloaded Tally JSON package for ${filteredRows.length} voucher(s).`
      );
    }
  };

  const handlePreviewRowXml = (row: BillingReconciliationRow) => {
    const xml = generateTallyPrimeXml([row], cloudConfig.tallyCompanyName);
    setPreviewPayload({
      title: `TallyPrime XML · ${row.local.voucherNo}`,
      format: 'xml',
      content: xml,
      filename: `tally-${row.local.voucherNo.toLowerCase()}.xml`,
    });
  };

  // Clamp active table row index when filter changes
  useEffect(() => {
    setActiveRowIndex((prev) => {
      if (filteredRows.length === 0) return -1;
      if (prev >= filteredRows.length) return filteredRows.length - 1;
      return prev;
    });
  }, [filteredRows.length]);

  // Contextual TallyPrime shortcuts for Billing & Punch to Tally
  useEffect(() => {
    const onShortcut = (evt: Event) => {
      const custom = evt as CustomEvent<ErpShortcutEventDetail>;
      const action = custom.detail?.action;
      if (!action) return;

      switch (action) {
        case 'configure':
          custom.preventDefault();
          handleOpenConnector();
          break;
        case 'refresh-sync':
          custom.preventDefault();
          void handleSyncCloudErp();
          break;
        case 'punch-or-print':
          custom.preventDefault();
          if (verifiedReadyRows.length > 0) {
            void handlePunchAllVerified();
          } else if (activeRowIndex >= 0 && filteredRows[activeRowIndex]) {
            handlePreviewRowXml(filteredRows[activeRowIndex]);
          } else if (filteredRows.length > 0) {
            handlePreviewRowXml(filteredRows[0]);
          } else {
            onNotify?.('warning', 'No vouchers available to punch or preview.');
          }
          break;
        case 'focus-date':
          if (fromDateInputRef.current) {
            custom.preventDefault();
            fromDateInputRef.current.focus();
            fromDateInputRef.current.scrollIntoView({ block: 'nearest' });
          }
          break;
        case 'escape':
          if (previewPayload) {
            custom.preventDefault();
            setPreviewPayload(null);
          } else if (showConnectorModal) {
            custom.preventDefault();
            setShowConnectorModal(false);
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener(ERP_SHORTCUT_EVENT, onShortcut);
    return () => window.removeEventListener(ERP_SHORTCUT_EVENT, onShortcut);
  });

  // ArrowUp / ArrowDown / Enter navigation for the reconciliation voucher table
  useEffect(() => {
    const handleRowNav = (e: KeyboardEvent) => {
      if (showConnectorModal || previewPayload) return;
      if (filteredRows.length === 0) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (isEditableElement(target)) return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const nextIdx = getNextRowIndex(
          activeRowIndex,
          filteredRows.length,
          e.key === 'ArrowDown' ? 'down' : 'up'
        );
        setActiveRowIndex(nextIdx);
        const rowEl = rowRefs.current[nextIdx];
        rowEl?.focus({ preventScroll: true });
        rowEl?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && activeRowIndex >= 0 && target?.tagName === 'TR') {
        const row = filteredRows[activeRowIndex];
        if (row) {
          e.preventDefault();
          handlePreviewRowXml(row);
        }
      }
    };

    window.addEventListener('keydown', handleRowNav);
    return () => window.removeEventListener('keydown', handleRowNav);
  });

  return (
    <div className="space-y-5 pb-6 max-w-[1440px] mx-auto">
      {/* 1. HEADER & PRIMARY ACTIONS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            Billing &amp; Punch to Tally
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSyncCloudErp()}
            disabled={isSyncingCloud}
            title="Refresh Sync (Alt+R / Ctrl+R)"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
            <span>Refresh Sync</span>
            <kbd className="erp-kbd hidden sm:inline-flex">Alt+R</kbd>
          </button>

          <button
            type="button"
            onClick={() => handleExportFiltered('json')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => handleExportFiltered('xml')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>TallyPrime XML</span>
          </button>

          <button
            type="button"
            onClick={() => void handlePunchAllVerified()}
            disabled={verifiedReadyRows.length === 0 || isPushingTally}
            title="Punch All Verified (Ctrl+P / Alt+P)"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#115e38] hover:bg-[#0d4a2c] disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Punch All Verified ({verifiedReadyRows.length})</span>
            <kbd className="erp-kbd erp-kbd-dark hidden sm:inline-flex">Ctrl+P</kbd>
          </button>
        </div>
      </div>

      {/* 2. COMPACT 4-CARD KPI STRIP */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Finalized Bills
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {metrics.totalBills}
          </div>
          <div className="text-[11px] text-slate-500 mt-1 font-mono">
            {metrics.purchaseCount} PO · {metrics.salesCount} SO · {metrics.debitNoteCount} DN
          </div>
        </div>

        <div className="bg-sky-50/50 border border-sky-200 rounded-xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-sky-700">
            Verified &amp; Ready
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-sky-800 mt-1">
            {metrics.verifiedCount}
          </div>
          <div className="text-[11px] text-sky-700/80 mt-1">
            {metrics.pendingCount} pending review
          </div>
        </div>

        <div
          className={`border rounded-xl p-4 shadow-2xs ${
            metrics.mismatchCount > 0
              ? 'bg-rose-50/60 border-rose-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div
            className={`text-[11px] font-semibold uppercase tracking-wide ${
              metrics.mismatchCount > 0 ? 'text-rose-700' : 'text-slate-500'
            }`}
          >
            Mismatches / Missing
          </div>
          <div
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              metrics.mismatchCount > 0 ? 'text-rose-700' : 'text-slate-900'
            }`}
          >
            {metrics.mismatchCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Local {formatINR(metrics.totalLocalValue)}
          </div>
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 shadow-2xs">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#115e38]">
            Punched to Tally
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#115e38] mt-1">
            {metrics.punchedCount}
          </div>
          <div className="text-[11px] text-emerald-800/80 mt-1 truncate">
            {cloudConfig.tallyCompanyName || 'Shobhit Sales Agencies'}
          </div>
        </div>
      </div>

      {/* 3. CLOUD-CONNECTED ERP & TALLYPRIME SERVER CONNECTOR BAR */}
      <div className="space-y-2.5">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
                cloudConfig.connected
                  ? 'bg-emerald-50 border-emerald-200 text-[#115e38]'
                  : 'bg-slate-100 border-slate-200 text-slate-500'
              }`}
            >
              {cloudConfig.connected ? (
                <Cloud className="w-4 h-4" />
              ) : (
                <CloudOff className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-900">
                  {cloudConfig.providerName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.providerName}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    cloudConfig.connected
                      ? 'bg-emerald-50 text-[#115e38] border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      cloudConfig.connected ? 'bg-emerald-600' : 'bg-amber-500'
                    }`}
                  />
                  {cloudConfig.connected ? 'Configured' : 'Not Connected'}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-mono text-[#115e38]">
                  <ShieldCheck className="w-3 h-3" />
                  {TALLY_PROXY_ENDPOINT}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-mono text-slate-700">
                  {(cloudConfig.syncSource || 'tally-xml-9000') === 'tally-xml-9000'
                    ? 'Tally XML :9000'
                    : 'Cloud JSON API'}
                </span>
                {cloudConfig.connected && (
                  <span className="text-[11px] font-mono text-slate-500">
                    {cloudRecords.length} cached voucher(s)
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 mt-1">
                <span className="inline-flex items-center gap-1 font-mono text-slate-700">
                  <Server className="w-3 h-3 text-slate-400" />
                  {cloudConfig.serverName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverName}
                </span>
                <span className="font-mono">
                  {cloudConfig.tallyEndpointUrl ||
                    SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl}
                </span>
                <span className="font-mono text-slate-500">
                  GW {cloudConfig.gatewayAddress || SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress}
                </span>
                <span className="truncate max-w-[260px]">
                  {cloudConfig.endpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl}
                </span>
                {cloudConfig.lastSyncedAt && (
                  <span className="text-slate-400">
                    · Synced {formatAttributionTimestamp(cloudConfig.lastSyncedAt)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleQuickTestBarConnection()}
              disabled={isTestingConnection}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer shadow-2xs disabled:opacity-60"
            >
              <Activity className={`w-3.5 h-3.5 ${isTestingConnection ? 'animate-pulse' : ''}`} />
              <span>{isTestingConnection ? 'Testing...' : 'Test Link'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenConnector}
              title="Configure Connector (F12)"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer shadow-2xs"
            >
              {cloudConfig.connected ? (
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600" />
              ) : (
                <Link2 className="w-3.5 h-3.5 text-[#115e38]" />
              )}
              <span>{cloudConfig.connected ? 'Configure Connector' : 'Connect Cloud ERP'}</span>
              <kbd className="erp-kbd hidden sm:inline-flex">F12</kbd>
            </button>
          </div>
        </div>

        {/* Inline Actionable Sync Diagnostic Banner (preserves cached snapshot + XML/JSON export) */}
        {syncDiagnostic && !syncDiagnostic.ok && (
          <div
            role="status"
            data-testid="tally-sync-diagnostic"
            className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-3 flex flex-col md:flex-row md:items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-amber-950">
                    {syncDiagnostic.summary}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-[10px] font-mono font-semibold text-amber-900">
                    {syncDiagnostic.code}
                  </span>
                </div>
                <div className="text-[11px] text-amber-900/90 leading-snug">
                  {syncDiagnostic.actionHint}
                </div>
                <div className="text-[11px] text-amber-800/80 font-mono">
                  Cached snapshot preserved ({cloudRecords.length} voucher(s)) · Instant Export JSON &amp; TallyPrime XML ready.
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOpenConnector}
                className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100/60 text-[11px] font-semibold cursor-pointer"
              >
                Configure
              </button>
              <button
                type="button"
                aria-label="Dismiss sync diagnostic"
                onClick={() => setSyncDiagnostic(null)}
                className="p-1 rounded-lg text-amber-700 hover:bg-amber-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4. FILTER & SEARCH TOOLBAR */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Category Filter */}
            <div
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
              role="group"
              aria-label="Voucher category filter"
            >
              {CATEGORY_TABS.map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#115e38] text-white font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 font-medium'
                    }`}
                  >
                    {cat === 'ALL' ? 'All Bills' : cat}
                  </button>
                );
              })}
            </div>

            {/* Sync Status Filter */}
            <div
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
              role="group"
              aria-label="Sync status filter"
            >
              {STATUS_FILTERS.map((st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-slate-900 text-white font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 font-medium'
                    }`}
                  >
                    {st === 'ALL' ? 'All Statuses' : st}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search & Dates */}
          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            <input
              ref={fromDateInputRef}
              type="date"
              data-kb-date="true"
              aria-label="Filter from date"
              title="Filter from date (F2)"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
            />
            <span className="text-slate-400 text-xs">–</span>
            <input
              type="date"
              aria-label="Filter to date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700"
            />
            <div className="relative flex-1 sm:w-60">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search billing vouchers"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search voucher, PO/SO/DN, party..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 5. DUAL-COLUMN RECONCILIATION WORKSPACE TABLE */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        {filteredRows.length > 0 ? (
          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[1120px] text-xs text-left border-collapse">
              <thead>
                {/* Dual-Column Group Header */}
                <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider">
                  <th
                    colSpan={3}
                    className="py-2.5 px-4 bg-emerald-50/70 text-[#115e38] border-r border-slate-200"
                  >
                    Column 1 · Local ERP Data (Finalized Bills &amp; Payments)
                  </th>
                  <th
                    colSpan={2}
                    className="py-2.5 px-4 bg-sky-50/70 text-sky-900 border-r border-slate-200"
                  >
                    Column 2 · Cloud-Connected ERP Data (Reconciliation)
                  </th>
                  <th colSpan={2} className="py-2.5 px-4 bg-slate-50 text-slate-700 text-center">
                    TallyPrime Sync &amp; Actions
                  </th>
                </tr>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500">
                  <th className="py-2.5 px-4 whitespace-nowrap">Voucher / Ref Tags</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Party &amp; Date</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap border-r border-slate-200">
                    GST &amp; Local Amount
                  </th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Cloud Voucher &amp; Party</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap border-r border-slate-200">
                    Cloud Amount / Diff
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Sync Status</th>
                  <th className="py-2.5 px-4 text-center whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row, rowIdx) => {
                  const isMismatch =
                    row.matchState === 'Mismatch' || row.matchState === 'Missing in Cloud';
                  const isPunched = row.syncStatus === 'Punched to Tally';
                  const isVerified = row.syncStatus === 'Verified';
                  const isKbActive = rowIdx === activeRowIndex;

                  return (
                    <tr
                      key={row.id}
                      ref={(el) => {
                        rowRefs.current[rowIdx] = el;
                      }}
                      data-kb-row="true"
                      tabIndex={0}
                      onClick={() => setActiveRowIndex(rowIdx)}
                      onFocus={() => setActiveRowIndex(rowIdx)}
                      aria-selected={isKbActive}
                      className={`transition-colors cursor-pointer ${
                        isKbActive ? 'kb-row-active' : ''
                      } ${
                        isMismatch
                          ? 'bg-rose-50/25 hover:bg-rose-50/45'
                          : isPunched
                          ? 'bg-emerald-50/15 hover:bg-slate-50/80'
                          : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {/* COL 1A: Local Voucher + Reference Tags */}
                      <td className="py-3 px-4 align-top">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-bold text-slate-900">
                            {row.local.voucherNo}
                          </span>
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${getCategoryBadgeClass(
                              row.local.category
                            )}`}
                          >
                            {row.local.category}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {row.local.referenceTags.map((t, i) => (
                            <span
                              key={`${t.label}-${t.value}-${i}`}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] text-slate-700"
                            >
                              <span className="font-bold text-slate-500">{t.label}:</span>
                              <span>{t.value}</span>
                            </span>
                          ))}
                        </div>
                      </td>

                      {/* COL 1B: Local Party & Date */}
                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-slate-900 leading-snug">
                          {row.local.partyName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {row.local.date}
                          {row.local.partyGstin ? ` · ${row.local.partyGstin}` : ''}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1">
                          Payment:{' '}
                          <span
                            className={`font-semibold ${
                              row.local.paymentStatus === 'Paid'
                                ? 'text-[#115e38]'
                                : row.local.paymentStatus === 'Partial Paid'
                                ? 'text-sky-700'
                                : 'text-amber-700'
                            }`}
                          >
                            {row.local.paymentStatus}
                          </span>
                          {row.local.paidAmount > 0 && (
                            <span className="font-mono text-slate-500">
                              {' '}
                              ({formatINR(row.local.paidAmount)})
                            </span>
                          )}
                        </div>
                      </td>

                      {/* COL 1C: Local GST & Amount */}
                      <td className="py-3 px-3 text-right align-top border-r border-slate-200 whitespace-nowrap">
                        <div className="font-mono tabular-nums font-bold text-slate-900">
                          {formatINR(row.local.totalAmount)}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-500 mt-0.5">
                          Base {formatINR(row.local.subtotal)}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-500">
                          GST {formatINR(row.local.gstAmount)} ({row.local.gstPercent}%)
                        </div>
                      </td>

                      {/* COL 2A: Cloud-Connected ERP Voucher & Match State */}
                      <td className="py-3 px-4 align-top">
                        {!cloudConfig.connected ? (
                          <div className="flex items-center gap-2 text-slate-400">
                            <CloudOff className="w-3.5 h-3.5 shrink-0" />
                            <div>
                              <div className="text-[11px] font-medium text-slate-500">
                                Cloud ERP not linked
                              </div>
                              <button
                                type="button"
                                onClick={handleOpenConnector}
                                className="text-[10px] font-semibold text-[#115e38] hover:underline cursor-pointer"
                              >
                                Connect feed
                              </button>
                            </div>
                          </div>
                        ) : row.cloud ? (
                          <div>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-bold text-slate-900">
                                {row.cloud.voucherNo}
                              </span>
                              {row.matchState === 'Matched' ? (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-50 text-[#115e38] border border-emerald-200 text-[10px] font-semibold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Matched
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-semibold">
                                  <AlertTriangle className="w-3 h-3" />
                                  Mismatch
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600 mt-0.5">
                              {row.cloud.partyName} ·{' '}
                              <span className="font-mono">{row.cloud.date}</span>
                            </div>
                            {row.diffs.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {row.diffs.map((d, idx) => (
                                  <span
                                    key={`${d.field}-${idx}`}
                                    className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-100/80 text-rose-800 border border-rose-200 text-[10px] font-mono font-semibold"
                                  >
                                    {d.field}
                                    {d.delta !== undefined
                                      ? ` Δ ${d.delta > 0 ? '+' : ''}₹${d.delta.toFixed(2)}`
                                      : `: ${d.cloudValue}`}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-start gap-1.5 text-rose-700">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <div>
                              <div className="text-[11px] font-semibold">Missing in Cloud ERP</div>
                              <div className="text-[10px] text-rose-600/80">
                                Not found in {cloudConfig.providerName || 'Cloud feed'}
                              </div>
                            </div>
                          </div>
                        )}
                      </td>

                      {/* COL 2B: Cloud ERP Amount */}
                      <td className="py-3 px-3 text-right align-top border-r border-slate-200 whitespace-nowrap">
                        {cloudConfig.connected && row.cloud ? (
                          <>
                            <div
                              className={`font-mono tabular-nums font-bold ${
                                row.diffs.some((d) => d.field === 'Amount')
                                  ? 'text-rose-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {formatINR(row.cloud.totalAmount)}
                            </div>
                            <div
                              className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                                row.diffs.some((d) => d.field === 'GST')
                                  ? 'text-rose-700 font-semibold'
                                  : 'text-slate-500'
                              }`}
                            >
                              GST {formatINR(row.cloud.gstAmount)}
                            </div>
                          </>
                        ) : (
                          <span className="font-mono text-slate-300">—</span>
                        )}
                      </td>

                      {/* COL 3A: Sync Status + Attribution */}
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getSyncBadgeClass(
                            row.syncStatus
                          )}`}
                        >
                          {row.syncStatus}
                        </span>
                        {row.punchRecord?.punchedAt ? (
                          <div className="text-[10px] text-slate-500 mt-1">
                            By {row.punchRecord.punchedBy} ·{' '}
                            <span className="font-mono">
                              {formatAttributionTimestamp(row.punchRecord.punchedAt)}
                            </span>
                          </div>
                        ) : row.punchRecord?.verifiedAt ? (
                          <div className="text-[10px] text-slate-500 mt-1">
                            Verified by {row.punchRecord.verifiedBy}
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400 mt-1">Awaiting sync</div>
                        )}
                      </td>

                      {/* COL 3B: Actions */}
                      <td className="py-3 px-4 align-top text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {!isVerified && !isPunched && (
                            <button
                              type="button"
                              onClick={() => onVerifyVoucher(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-sky-300 text-sky-700 hover:bg-sky-50 text-[11px] font-semibold cursor-pointer shadow-2xs"
                            >
                              <ShieldCheck className="w-3 h-3" />
                              <span>{isMismatch ? 'Accept' : 'Verify'}</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isPushingTally}
                            onClick={() => void handlePunchSingle(row, 'xml')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer shadow-2xs transition-colors disabled:opacity-60 ${
                              isPunched
                                ? 'bg-white border border-emerald-300 text-[#115e38] hover:bg-emerald-50'
                                : 'bg-[#115e38] hover:bg-[#0d4a2c] text-white'
                            }`}
                          >
                            <Send className="w-3 h-3" />
                            <span>{isPunched ? 'Re-Punch' : 'Punch to Tally'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handlePreviewRowXml(row)}
                            aria-label={`Inspect Tally XML for ${row.local.voucherNo}`}
                            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
                            title="Inspect TallyPrime XML"
                          >
                            <FileCode2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 px-4 text-center">
            <div className="text-sm font-semibold text-slate-700">
              No finalized bills found for reconciliation
            </div>
            <div className="text-xs text-slate-400 mt-1">
              Finalized Purchase Bills, fulfilled Sales Invoices, and posted Debit Notes route here automatically.
            </div>
          </div>
        )}
      </section>

      {showConnectorModal && (
        <TallyConnectorPanel
          config={cloudConfig}
          onConfigChange={onUpdateCloudConfig}
          onRecords={onUpdateCloudRecords}
          onClose={() => setShowConnectorModal(false)}
        />
      )}

      {/* TALLYPRIME XML PREVIEW MODAL */}
      {previewPayload && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <div className="text-sm font-bold text-slate-900">{previewPayload.title}</div>
              <button
                type="button"
                onClick={() => setPreviewPayload(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              <pre className="bg-slate-950 text-emerald-300 p-4 rounded-xl text-[11px] font-mono overflow-x-auto leading-relaxed">
                {previewPayload.content}
              </pre>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setPreviewPayload(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
              >
                <span>Close</span>
                <kbd className="erp-kbd hidden sm:inline-flex">Esc</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerFileDownload(
                    previewPayload.filename,
                    previewPayload.content,
                    'application/xml;charset=utf-8;'
                  );
                }}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#115e38] hover:bg-[#0d4a2c] text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download XML</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
