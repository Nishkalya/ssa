import React, { useMemo, useState } from 'react';
import {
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
  ShieldCheck,
  SlidersHorizontal,
  Unlink,
  X,
} from 'lucide-react';
import {
  BillingReconciliationRow,
  CloudErpConnectionConfig,
  CloudErpVoucherRecord,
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
  normalizeCloudErpPayload,
  reconcileLocalWithCloudErp,
} from '../utils/billingTally';
import { formatINR } from '../utils/purchaseOrders';
import { formatAttributionTimestamp } from '../utils/auditTrail';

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

  // Cloud ERP Connector Modal state
  const [showConnectorModal, setShowConnectorModal] = useState(false);
  const [providerInput, setProviderInput] = useState(cloudConfig.providerName || '');
  const [endpointInput, setEndpointInput] = useState(cloudConfig.endpointUrl || '');
  const [companyInput, setCompanyInput] = useState(
    cloudConfig.tallyCompanyName || 'Shobhit Sales Agencies'
  );
  const [tallyEndpointInput, setTallyEndpointInput] = useState(
    cloudConfig.tallyEndpointUrl || 'http://localhost:9000'
  );
  const [cloudJsonInput, setCloudJsonInput] = useState('');
  const [connectorError, setConnectorError] = useState<string | null>(null);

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

  // Refresh Local + Pull External Cloud ERP Endpoint if configured
  const handleSyncCloudErp = async () => {
    if (isSyncingCloud) return;
    setIsSyncingCloud(true);
    try {
      await onRefreshData();
      if (cloudConfig.connected && cloudConfig.endpointUrl.trim()) {
        try {
          const resp = await fetch(cloudConfig.endpointUrl.trim(), {
            headers: { Accept: 'application/json' },
          });
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          const json = await resp.json();
          const parsed = normalizeCloudErpPayload(json);
          onUpdateCloudRecords(parsed);
          onUpdateCloudConfig({
            ...cloudConfig,
            lastSyncedAt: new Date().toISOString(),
          });
          onNotify?.(
            'success',
            `Synced ${parsed.length} voucher(s) from ${cloudConfig.providerName || 'Cloud ERP'}.`
          );
        } catch (err) {
          onNotify?.(
            'warning',
            `Cloud ERP endpoint could not be reached (${
              err instanceof Error ? err.message : 'network error'
            }). Showing last synced cloud snapshot.`
          );
        }
      } else {
        onNotify?.('info', 'Refreshed finalized local bills and reconciliation status.');
      }
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleOpenConnector = () => {
    setProviderInput(cloudConfig.providerName || 'External Cloud ERP');
    setEndpointInput(cloudConfig.endpointUrl || '');
    setCompanyInput(cloudConfig.tallyCompanyName || 'Shobhit Sales Agencies');
    setTallyEndpointInput(cloudConfig.tallyEndpointUrl || 'http://localhost:9000');
    setCloudJsonInput('');
    setConnectorError(null);
    setShowConnectorModal(true);
  };

  const handleSaveCloudConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnectorError(null);

    const trimmedProvider = providerInput.trim() || 'External Cloud ERP';
    const trimmedUrl = endpointInput.trim();
    const trimmedCompany = companyInput.trim() || 'Shobhit Sales Agencies';
    const trimmedTallyUrl = tallyEndpointInput.trim() || 'http://localhost:9000';

    let nextRecords: CloudErpVoucherRecord[] | null = null;

    if (cloudJsonInput.trim()) {
      try {
        const parsedRaw = JSON.parse(cloudJsonInput.trim());
        const normalized = normalizeCloudErpPayload(parsedRaw);
        if (normalized.length === 0) {
          setConnectorError(
            'Provided JSON did not contain valid voucher records (expected voucherNo/billNumber & amounts).'
          );
          return;
        }
        nextRecords = normalized;
      } catch {
        setConnectorError('Invalid JSON format in Cloud ERP voucher feed.');
        return;
      }
    } else if (trimmedUrl) {
      setIsSyncingCloud(true);
      try {
        const resp = await fetch(trimmedUrl, { headers: { Accept: 'application/json' } });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const json = await resp.json();
        nextRecords = normalizeCloudErpPayload(json);
      } catch {
        // Still allow saving the connection endpoint cleanly without blocking
        nextRecords = cloudRecords;
      } finally {
        setIsSyncingCloud(false);
      }
    }

    onUpdateCloudConfig({
      connected: true,
      providerName: trimmedProvider,
      endpointUrl: trimmedUrl,
      tallyCompanyName: trimmedCompany,
      tallyEndpointUrl: trimmedTallyUrl,
      lastSyncedAt: new Date().toISOString(),
    });
    if (nextRecords) {
      onUpdateCloudRecords(nextRecords);
    }
    setShowConnectorModal(false);
    onNotify?.(
      'success',
      `Connected to ${trimmedProvider}${
        nextRecords ? ` (${nextRecords.length} cloud voucher(s) reconciled)` : ''
      }.`
    );
  };

  const handleDisconnectCloud = () => {
    onUpdateCloudConfig({
      ...cloudConfig,
      connected: false,
    });
    setShowConnectorModal(false);
    onNotify?.('info', 'Disconnected external Cloud ERP feed.');
  };

  const handlePunchSingle = (row: BillingReconciliationRow, format: 'xml' | 'json' = 'xml') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'xml') {
      const xml = generateTallyPrimeXml([row], cloudConfig.tallyCompanyName);
      triggerFileDownload(
        `tally-${row.local.voucherNo.toLowerCase()}-${stamp}.xml`,
        xml,
        'application/xml;charset=utf-8;'
      );
    } else {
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
    }
    onPunchVouchers([row], format);
  };

  const handlePunchAllVerified = () => {
    if (verifiedReadyRows.length === 0) {
      onNotify?.('warning', 'Verify at least one voucher before bulk punching to Tally.');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    const xml = generateTallyPrimeXml(verifiedReadyRows, cloudConfig.tallyCompanyName);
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
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold shadow-2xs disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
            <span>Refresh Sync</span>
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
            onClick={handlePunchAllVerified}
            disabled={verifiedReadyRows.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#115e38] hover:bg-[#0d4a2c] disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Punch All Verified ({verifiedReadyRows.length})</span>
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

      {/* 3. CLOUD-CONNECTED ERP CONNECTOR BAR */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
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
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900">
                {cloudConfig.connected
                  ? cloudConfig.providerName || 'Cloud ERP Connected'
                  : 'Cloud-Connected ERP'}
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
                {cloudConfig.connected ? 'Connected' : 'Not Connected'}
              </span>
              {cloudConfig.connected && (
                <span className="text-[11px] font-mono text-slate-500">
                  {cloudRecords.length} cloud voucher(s)
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {cloudConfig.connected
                ? `${cloudConfig.endpointUrl || 'Cloud Snapshot Feed'}${
                    cloudConfig.lastSyncedAt
                      ? ` · Last synced ${formatAttributionTimestamp(cloudConfig.lastSyncedAt)}`
                      : ''
                  }`
                : 'Link an external Cloud ERP endpoint or import a Cloud ERP JSON feed for dual-column reconciliation.'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleOpenConnector}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer shadow-2xs"
          >
            {cloudConfig.connected ? (
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600" />
            ) : (
              <Link2 className="w-3.5 h-3.5 text-[#115e38]" />
            )}
            <span>{cloudConfig.connected ? 'Configure Connector' : 'Connect Cloud ERP'}</span>
          </button>
        </div>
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
              type="date"
              aria-label="Filter from date"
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
                {filteredRows.map((row) => {
                  const isMismatch =
                    row.matchState === 'Mismatch' || row.matchState === 'Missing in Cloud';
                  const isPunched = row.syncStatus === 'Punched to Tally';
                  const isVerified = row.syncStatus === 'Verified';

                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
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
                            onClick={() => handlePunchSingle(row, 'xml')}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer shadow-2xs transition-colors ${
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

      {/* CLOUD ERP CONNECTOR CONFIGURATION MODAL */}
      {showConnectorModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cloud-connector-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50/70">
              <div className="flex items-center gap-2">
                <Cloud className="w-4 h-4 text-[#115e38]" />
                <h2 id="cloud-connector-title" className="text-sm font-bold text-slate-900">
                  Cloud ERP &amp; TallyPrime Connector
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close connector settings"
                onClick={() => setShowConnectorModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveCloudConnector(e)} className="p-5 space-y-4">
              {connectorError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {connectorError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Cloud ERP Provider Name
                  </label>
                  <input
                    type="text"
                    value={providerInput}
                    onChange={(e) => setProviderInput(e.target.value)}
                    placeholder="e.g. Zoho Books / Busy Cloud"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    TallyPrime Company Name
                  </label>
                  <input
                    type="text"
                    value={companyInput}
                    onChange={(e) => setCompanyInput(e.target.value)}
                    placeholder="Shobhit Sales Agencies"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  External Cloud ERP Sync Endpoint URL (JSON)
                </label>
                <input
                  type="url"
                  value={endpointInput}
                  onChange={(e) => setEndpointInput(e.target.value)}
                  placeholder="https://api.your-cloud-erp.com/v1/vouchers"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  TallyPrime XML Server URL (Optional)
                </label>
                <input
                  type="text"
                  value={tallyEndpointInput}
                  onChange={(e) => setTallyEndpointInput(e.target.value)}
                  placeholder="http://localhost:9000"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Import Cloud ERP JSON Feed (Optional Direct Paste)
                </label>
                <textarea
                  rows={4}
                  value={cloudJsonInput}
                  onChange={(e) => setCloudJsonInput(e.target.value)}
                  placeholder='[{"voucherNo":"BILL-001","partyName":"Shree Masala","date":"2026-12-11","subtotal":10000,"gstAmount":500,"totalAmount":10500}]'
                  className="w-full px-3 py-2 text-[11px] font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                {cloudConfig.connected ? (
                  <button
                    type="button"
                    onClick={handleDisconnectCloud}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Disconnect</span>
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowConnectorModal(false)}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#115e38] hover:bg-[#0d4a2c] text-white text-xs font-semibold shadow-xs cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Save &amp; Reconcile</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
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
                className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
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
