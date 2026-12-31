import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Cloud,
  CloudOff,
  Code2,
  Download,
  ExternalLink,
  Eye,
  Link2,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Unlink,
  X,
  Zap,
} from 'lucide-react';
import {
  BillingReconciliationRow,
  CloudErpConnectionConfig,
  CloudErpVoucherRecord,
  CloudSyncSourceMode,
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
  canPunchBillingRow,
  findExistingTallyVoucher,
  formatDisplayDateDMY,
  formatDuplicateTallyMessage,
  generateTallyJsonPackage,
  generateTallyPrimeXml,
  normalizeCloudErpPayload,
  normalizeVoucherNo,
  reconcileLocalWithCloudErp,
} from '../utils/billingTally';
import {
  isTallyCloudWebPortalUrl,
  migrateLegacyShobhitConfig,
  normalizeConnectorUrlInput,
  SHOBHIT_ENTERPRISES_TALLY_PROFILE,
} from '../utils/tallyConnector';
import {
  fetchServerProxyInfo,
  pushXmlToTallyServer,
  ServerProxyInfo,
  syncCloudOrTallyVouchers,
  TALLY_PROXY_ENDPOINT,
  testTallyConnection,
} from '../utils/tallySyncClient';
import { formatINR } from '../utils/purchaseOrders';
import { formatAttributionTimestamp } from '../utils/auditTrail';
import {
  ERP_SHORTCUT_EVENT,
  ErpShortcutEventDetail,
  getNextRowIndex,
  isEditableElement,
} from '../utils/keyboardShortcuts';
import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';
import {
  BillingInvoicePunchModal,
  ModalPunchFeedback,
} from './BillingInvoicePunchModal';

interface BillingTallyViewProps {
  vendorBills: VendorBillRecord[];
  saleOrders: SaleOrder[];
  debitCreditNotes: DebitCreditNoteRecord[];
  partyList: PartyRecord[];
  paymentTransactions: PaymentTransaction[];
  cloudConfig: CloudErpConnectionConfig;
  cloudRecords: CloudErpVoucherRecord[];
  punchRecords: TallyPunchRecord[];
  currentUser: ERPUser;
  onUpdateCloudConfig: (next: CloudErpConnectionConfig) => void;
  onUpdateCloudRecords: (records: CloudErpVoucherRecord[]) => void;
  onVerifyVoucher: (
    row: BillingReconciliationRow
  ) => Promise<{ ok: boolean; error?: string } | void> | { ok: boolean; error?: string } | void;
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

const WORKFLOW_STAGES: Array<{
  id: 'ALL' | TallySyncStatus;
  label: string;
  shortcut: string;
}> = [
  { id: 'ALL', label: 'All Bills', shortcut: '1' },
  { id: 'Pending', label: 'Pending Review', shortcut: '2' },
  { id: 'Mismatch', label: 'Mismatch', shortcut: '3' },
  { id: 'Verified', label: 'Verified · Ready', shortcut: '4' },
  { id: 'Punched to Tally', label: 'Punched to Tally', shortcut: '5' },
];

const IDLE_PUNCH_FEEDBACK: ModalPunchFeedback = {
  state: 'idle',
  message: '',
};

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
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'Mismatch':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Pending':
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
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
  const [inspectedRowId, setInspectedRowId] = useState<string | null>(null);
  const [modalPunchFeedback, setModalPunchFeedback] =
    useState<ModalPunchFeedback>(IDLE_PUNCH_FEEDBACK);
  const fromDateInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const isSyncingRef = useRef(false);
  const isPushingRef = useRef(false);
  const isTestingRef = useRef(false);

  const effectiveCloudConfig = useMemo(
    () => migrateLegacyShobhitConfig(cloudConfig).config,
    [cloudConfig]
  );
  const canConfigureDeveloperSettings = hasPermission(
    currentUser,
    'billing_tally.connector.configure'
  );
  const canEditBilling = hasPermission(currentUser, 'billing_tally.vouchers.edit');
  const canDownloadBilling = hasPermission(currentUser, 'billing_tally.vouchers.download');
  const canPunchBilling = hasPermission(currentUser, 'billing_tally.vouchers.punch');

  // Cloud ERP & TallyPrime Connector Modal state
  const [showConnectorModal, setShowConnectorModal] = useState(false);
  const [providerInput, setProviderInput] = useState(
    effectiveCloudConfig.providerName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.providerName
  );
  const [endpointInput, setEndpointInput] = useState(
    effectiveCloudConfig.endpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl
  );
  const [companyInput, setCompanyInput] = useState(
    effectiveCloudConfig.tallyCompanyName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyCompanyName
  );
  const [tallyEndpointInput, setTallyEndpointInput] = useState(
    effectiveCloudConfig.tallyEndpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl || ''
  );
  const [serverNameInput, setServerNameInput] = useState(
    effectiveCloudConfig.serverName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverName || ''
  );
  const [gatewayInput, setGatewayInput] = useState(
    effectiveCloudConfig.gatewayAddress || SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress || ''
  );
  const [dataPathInput, setDataPathInput] = useState(
    effectiveCloudConfig.dataPath || SHOBHIT_ENTERPRISES_TALLY_PROFILE.dataPath || ''
  );
  const [syncSourceInput, setSyncSourceInput] = useState<CloudSyncSourceMode>(
    effectiveCloudConfig.syncSource || 'tally-xml-9000'
  );
  const [cloudJsonInput, setCloudJsonInput] = useState('');
  const [connectorError, setConnectorError] = useState<string | null>(null);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [modalTestResult, setModalTestResult] = useState<TallyConnectionDiagnostic | null>(null);
  const [serverProxyInfo, setServerProxyInfo] = useState<ServerProxyInfo | null>(null);

  useEffect(() => {
    let active = true;
    void fetchServerProxyInfo().then((info) => {
      if (active && info) setServerProxyInfo(info);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (showConnectorModal) return;
    setProviderInput(
      effectiveCloudConfig.providerName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.providerName
    );
    setEndpointInput(
      effectiveCloudConfig.endpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl
    );
    setCompanyInput(
      effectiveCloudConfig.tallyCompanyName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyCompanyName
    );
    setTallyEndpointInput(
      effectiveCloudConfig.tallyEndpointUrl ||
        SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl ||
        ''
    );
    setServerNameInput(
      effectiveCloudConfig.serverName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverName || ''
    );
    setGatewayInput(
      effectiveCloudConfig.gatewayAddress || SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress || ''
    );
    setDataPathInput(
      effectiveCloudConfig.dataPath || SHOBHIT_ENTERPRISES_TALLY_PROFILE.dataPath || ''
    );
    setSyncSourceInput(effectiveCloudConfig.syncSource || 'tally-xml-9000');
  }, [effectiveCloudConfig, showConnectorModal]);

  // Modal state moved to BillingInvoicePunchModal (inspectedRowId + modalPunchFeedback)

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

  // 3. Apply Toolbar Filters (includes line-item name/code search)
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allRows.filter((row) => {
      if (categoryFilter !== 'ALL' && row.local.category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && row.syncStatus !== statusFilter) return false;
      if (fromDate && row.local.date < fromDate) return false;
      if (toDate && row.local.date > toDate) return false;
      if (q) {
        const lineItemHay = (row.local.lineItems || [])
          .map((li) => `${li.itemName} ${li.itemCode || ''}`)
          .join(' ');
        const hay = [
          row.local.voucherNo,
          row.local.partyName,
          row.local.partyGstin || '',
          row.local.sourceRef,
          row.local.category,
          row.syncStatus,
          row.cloud?.voucherNo || '',
          row.cloud?.partyName || '',
          lineItemHay,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, categoryFilter, statusFilter, fromDate, toDate, searchQuery]);

  const inspectedRow = useMemo(() => {
    if (!inspectedRowId) return null;
    return allRows.find((r) => r.id === inspectedRowId) || null;
  }, [allRows, inspectedRowId]);

  const inspectedNavList = useMemo(() => {
    if (!inspectedRowId) return filteredRows;
    return filteredRows.some((r) => r.id === inspectedRowId) ? filteredRows : allRows;
  }, [allRows, filteredRows, inspectedRowId]);

  const inspectedRowIndex = useMemo(() => {
    if (!inspectedRowId) return -1;
    return inspectedNavList.findIndex((r) => r.id === inspectedRowId);
  }, [inspectedNavList, inspectedRowId]);

  const hasActiveFilters = Boolean(
    categoryFilter !== 'ALL' ||
      statusFilter !== 'ALL' ||
      fromDate ||
      toDate ||
      searchQuery.trim()
  );

  const handleResetFilters = () => {
    setCategoryFilter('ALL');
    setStatusFilter('ALL');
    setFromDate('');
    setToDate('');
    setSearchQuery('');
    setActiveRowIndex(-1);
  };

  const buildDraftConfigFromInputs = (): CloudErpConnectionConfig => {
    const trimmedTallyUrl =
      normalizeConnectorUrlInput(tallyEndpointInput, 'http:') ||
      SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl ||
      '';
    const trimmedCloudUrl = normalizeConnectorUrlInput(endpointInput, 'https:');
    let parsedIp =
      effectiveCloudConfig.serverIp || SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverIp;
    let parsedPort =
      effectiveCloudConfig.odbcPort || SHOBHIT_ENTERPRISES_TALLY_PROFILE.odbcPort || 9472;
    try {
      const u = new URL(trimmedTallyUrl);
      parsedIp = u.hostname || parsedIp;
      parsedPort = u.port ? Number(u.port) || 9472 : u.protocol === 'https:' ? 443 : 80;
    } catch {
      // keep existing metadata
    }
    const rawDraft: CloudErpConnectionConfig = {
      ...effectiveCloudConfig,
      connected: true,
      providerName: providerInput.trim() || SHOBHIT_ENTERPRISES_TALLY_PROFILE.providerName,
      endpointUrl: trimmedCloudUrl,
      tallyCompanyName:
        companyInput.trim() || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyCompanyName,
      tallyEndpointUrl: trimmedTallyUrl,
      serverName: serverNameInput.trim() || SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverName,
      serverIp: parsedIp,
      odbcPort: parsedPort,
      gatewayAddress: gatewayInput.trim() || SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress,
      dataPath: dataPathInput.trim() || SHOBHIT_ENTERPRISES_TALLY_PROFILE.dataPath,
      routingMode: 'server-proxy',
      syncSource: syncSourceInput,
    };
    const { config: normalized } = migrateLegacyShobhitConfig(rawDraft);
    return normalized;
  };

  // Refresh Local + Pull TallyPrime Port 9472 or Cloud ERP Endpoint via Server Proxy
  const handleSyncCloudErp = async () => {
    if (isSyncingCloud || isSyncingRef.current) return;
    isSyncingRef.current = true;
    setIsSyncingCloud(true);
    try {
      await onRefreshData();
      const hasConfiguredTarget = Boolean(
        effectiveCloudConfig.tallyEndpointUrl?.trim() || effectiveCloudConfig.endpointUrl?.trim()
      );
      if (effectiveCloudConfig.connected && hasConfiguredTarget) {
        const result = await syncCloudOrTallyVouchers(effectiveCloudConfig);
        setSyncDiagnostic(result.diagnostic);
        if (result.diagnostic.ok && result.vouchers) {
          onUpdateCloudRecords(result.vouchers);
          if (canConfigureDeveloperSettings) {
            onUpdateCloudConfig({
              ...effectiveCloudConfig,
              lastSyncedAt: new Date().toISOString(),
              lastError: null,
              lastDiagnosticCode: 'OK',
            });
          }
          onNotify?.('success', result.diagnostic.summary);
        } else {
          // Preserve cached cloud snapshot without wiping existing records
          if (canConfigureDeveloperSettings) {
            onUpdateCloudConfig({
              ...effectiveCloudConfig,
              lastError: result.diagnostic.summary,
              lastDiagnosticCode: result.diagnostic.code,
            });
          }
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
    if (!canConfigureDeveloperSettings) {
      onNotify?.('warning', 'Developer configuration settings are restricted to Admin users only.');
      return;
    }
    if (isTestingConnection || isTestingRef.current) return;
    isTestingRef.current = true;
    setIsTestingConnection(true);
    try {
      const diag = await testTallyConnection(effectiveCloudConfig);
      setSyncDiagnostic(diag);
      onUpdateCloudConfig({
        ...effectiveCloudConfig,
        lastError: diag.ok ? null : diag.summary,
        lastDiagnosticCode: diag.code,
      });
      onNotify?.(diag.ok ? 'success' : 'warning', diag.summary);
    } finally {
      isTestingRef.current = false;
      setIsTestingConnection(false);
    }
  };

  const handleOpenConnector = () => {
    if (!canConfigureDeveloperSettings) {
      onNotify?.('warning', 'Developer configuration settings are restricted to Admin users only.');
      return;
    }
    setProviderInput(
      effectiveCloudConfig.providerName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.providerName
    );
    setEndpointInput(
      effectiveCloudConfig.endpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl
    );
    setCompanyInput(
      effectiveCloudConfig.tallyCompanyName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyCompanyName
    );
    setTallyEndpointInput(
      effectiveCloudConfig.tallyEndpointUrl ||
        SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl ||
        ''
    );
    setServerNameInput(
      effectiveCloudConfig.serverName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverName || ''
    );
    setGatewayInput(
      effectiveCloudConfig.gatewayAddress || SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress || ''
    );
    setDataPathInput(
      effectiveCloudConfig.dataPath || SHOBHIT_ENTERPRISES_TALLY_PROFILE.dataPath || ''
    );
    setSyncSourceInput(effectiveCloudConfig.syncSource || 'tally-xml-9000');
    setCloudJsonInput('');
    setConnectorError(null);
    setModalTestResult(null);
    setShowConnectorModal(true);
  };

  const handleApplyShobhitProfile = () => {
    const serverProfile = serverProxyInfo?.profile;
    setProviderInput(serverProfile?.providerName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.providerName);
    setEndpointInput(serverProfile?.endpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl);
    setCompanyInput(
      serverProfile?.tallyCompanyName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyCompanyName
    );
    setTallyEndpointInput(
      serverProfile?.tallyEndpointUrl || SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl || ''
    );
    setServerNameInput(
      serverProfile?.serverName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverName || ''
    );
    setGatewayInput(
      serverProfile?.gatewayAddress || SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress || ''
    );
    setDataPathInput(serverProfile?.dataPath || SHOBHIT_ENTERPRISES_TALLY_PROFILE.dataPath || '');
    setSyncSourceInput('tally-xml-9000');
    setConnectorError(null);
    setModalTestResult(null);
    onNotify?.(
      'info',
      `Loaded Shobhit Enterprises server profile (${serverProfile?.serverName || 'WIN-1RM12NA6Q6E'}) via ${TALLY_PROXY_ENDPOINT}.`
    );
  };

  const handleTestModalConnection = async () => {
    if (isTestingConnection || isTestingRef.current) return;
    isTestingRef.current = true;
    setIsTestingConnection(true);
    setConnectorError(null);
    try {
      const draft = buildDraftConfigFromInputs();
      if (draft.tallyEndpointUrl && draft.tallyEndpointUrl !== tallyEndpointInput.trim()) {
        setTallyEndpointInput(draft.tallyEndpointUrl);
      }
      if (draft.endpointUrl && draft.endpointUrl !== endpointInput.trim()) {
        setEndpointInput(draft.endpointUrl);
      }
      if (draft.gatewayAddress && draft.gatewayAddress !== gatewayInput.trim()) {
        setGatewayInput(draft.gatewayAddress);
      }
      const diag = await testTallyConnection(draft);
      setModalTestResult(diag);
    } finally {
      isTestingRef.current = false;
      setIsTestingConnection(false);
    }
  };

  const handleSaveCloudConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigureDeveloperSettings) {
      setShowConnectorModal(false);
      onNotify?.('warning', 'Developer configuration settings are restricted to Admin users only.');
      return;
    }
    if (isSyncingCloud || isSyncingRef.current) return;
    setConnectorError(null);

    const nextConfig = buildDraftConfigFromInputs();
    let nextRecords: CloudErpVoucherRecord[] | null = null;
    let latestDiagnostic: TallyConnectionDiagnostic | null = null;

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
    } else if (nextConfig.tallyEndpointUrl || nextConfig.endpointUrl) {
      isSyncingRef.current = true;
      setIsSyncingCloud(true);
      try {
        const result = await syncCloudOrTallyVouchers(nextConfig);
        latestDiagnostic = result.diagnostic;
        if (result.diagnostic.ok && result.vouchers) {
          nextRecords = result.vouchers;
        }
      } finally {
        isSyncingRef.current = false;
        setIsSyncingCloud(false);
      }
    }

    onUpdateCloudConfig({
      ...nextConfig,
      lastSyncedAt:
        nextRecords !== null ? new Date().toISOString() : effectiveCloudConfig.lastSyncedAt,
      lastError: latestDiagnostic && !latestDiagnostic.ok ? latestDiagnostic.summary : null,
      lastDiagnosticCode: latestDiagnostic ? latestDiagnostic.code : 'OK',
    });

    if (nextRecords) {
      onUpdateCloudRecords(nextRecords);
      setSyncDiagnostic(latestDiagnostic);
    } else if (latestDiagnostic && !latestDiagnostic.ok) {
      setSyncDiagnostic(latestDiagnostic);
    }

    setShowConnectorModal(false);
    if (nextRecords) {
      onNotify?.(
        'success',
        `Saved ${nextConfig.providerName} (${nextConfig.tallyCompanyName}) · ${nextRecords.length} voucher(s) reconciled.`
      );
    } else if (latestDiagnostic && !latestDiagnostic.ok) {
      onNotify?.(
        'warning',
        `Saved ${nextConfig.providerName} settings. ${latestDiagnostic.summary} Cached snapshot (${cloudRecords.length}) preserved.`
      );
    } else {
      onNotify?.(
        'success',
        `Saved ${nextConfig.providerName} connector settings for ${nextConfig.tallyCompanyName}.`
      );
    }
  };

  const handleDisconnectCloud = () => {
    if (!canConfigureDeveloperSettings) {
      setShowConnectorModal(false);
      onNotify?.('warning', 'Developer configuration settings are restricted to Admin users only.');
      return;
    }
    onUpdateCloudConfig({
      ...effectiveCloudConfig,
      connected: false,
      lastError: null,
      lastDiagnosticCode: null,
    });
    setSyncDiagnostic(null);
    setShowConnectorModal(false);
    onNotify?.('info', 'Disconnected external Cloud ERP feed.');
  };

  const handleOpenInvoiceModal = (row: BillingReconciliationRow) => {
    setInspectedRowId(row.id);
    setModalPunchFeedback(IDLE_PUNCH_FEEDBACK);
  };

  const handleCloseInvoiceModal = () => {
    if (isPushingRef.current) return;
    setInspectedRowId(null);
    setModalPunchFeedback(IDLE_PUNCH_FEEDBACK);
  };

  const handleNavigateModalRow = (direction: 'prev' | 'next') => {
    if (inspectedRowIndex < 0) return;
    const nextIdx = direction === 'prev' ? inspectedRowIndex - 1 : inspectedRowIndex + 1;
    const nextRow = inspectedNavList[nextIdx];
    if (nextRow) {
      setInspectedRowId(nextRow.id);
      setModalPunchFeedback(IDLE_PUNCH_FEEDBACK);
      const filteredIdx = filteredRows.findIndex((r) => r.id === nextRow.id);
      if (filteredIdx >= 0) setActiveRowIndex(filteredIdx);
    }
  };

  const handleDownloadRowFile = (row: BillingReconciliationRow, format: 'xml' | 'json') => {
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'json') {
      const json = generateTallyJsonPackage(
        [row],
        effectiveCloudConfig.tallyCompanyName,
        currentUser.name
      );
      triggerFileDownload(
        `tally-${row.local.voucherNo.toLowerCase()}-${stamp}.json`,
        json,
        'application/json;charset=utf-8;'
      );
      onNotify?.('info', `Downloaded JSON package for ${row.local.voucherNo}.`);
      return;
    }
    const xml = generateTallyPrimeXml([row], effectiveCloudConfig.tallyCompanyName);
    triggerFileDownload(
      `tally-${row.local.voucherNo.toLowerCase()}-${stamp}.xml`,
      xml,
      'application/xml;charset=utf-8;'
    );
    onNotify?.('info', `Downloaded TallyPrime XML for ${row.local.voucherNo}.`);
  };

  const handlePunchFromModal = async (row: BillingReconciliationRow) => {
    const duplicateVoucher =
      cloudRecords.length > 0 ? findExistingTallyVoucher(row.local, cloudRecords) : null;
    if (row.duplicateInTally || duplicateVoucher) {
      const dupMsg = formatDuplicateTallyMessage(
        duplicateVoucher?.voucherNo || row.cloud?.voucherNo || row.local.voucherNo,
        duplicateVoucher?.date || row.cloud?.date || row.local.date
      );
      setModalPunchFeedback({
        state: 'error',
        message: dupMsg,
        detail: 'A Tally voucher with the same normalized number and date already exists.',
      });
      onNotify?.('warning', dupMsg);
      return;
    }

    if (!canPunchBillingRow(row, cloudRecords)) {
      setModalPunchFeedback({
        state: 'error',
        message: 'Verification required before punching to Tally.',
        detail: 'Confirm invoice details and resolve any mismatch checks first.',
      });
      return;
    }

    const stamp = new Date().toISOString().slice(0, 10);
    const xml = generateTallyPrimeXml([row], effectiveCloudConfig.tallyCompanyName);
    const shouldTryLivePush =
      effectiveCloudConfig.connected &&
      Boolean(
        effectiveCloudConfig.tallyEndpointUrl?.trim() || serverProxyInfo?.profile?.tallyEndpointUrl
      );

    if (shouldTryLivePush) {
      if (isPushingRef.current) return;
      isPushingRef.current = true;
      setIsPushingTally(true);
      setModalPunchFeedback({
        state: 'loading',
        message: `Punching ${row.local.voucherNo} to TallyPrime (${effectiveCloudConfig.tallyCompanyName || 'Shobhit Enterprises'})...`,
        detail: `Sending XML voucher via ${TALLY_PROXY_ENDPOINT}. Please keep this window open until TallyPrime responds.`,
      });
      try {
        const pushResult = await pushXmlToTallyServer(effectiveCloudConfig, xml, {
          userRole: currentUser?.role,
          userId: currentUser?.id,
        });
        setSyncDiagnostic(pushResult);
        if (pushResult.ok) {
          onPunchVouchers([row], 'xml');
          setModalPunchFeedback({
            state: 'success',
            message: `Punched ${row.local.voucherNo} to TallyPrime successfully.`,
            detail: pushResult.summary,
            diagnostic: pushResult,
          });
          onNotify?.('success', pushResult.summary);
          return;
        }
        setModalPunchFeedback({
          state: 'error',
          message: pushResult.summary,
          detail: `${pushResult.actionHint} You can retry punching or download the TallyPrime XML file for manual import.`,
          code: pushResult.code,
          diagnostic: pushResult,
        });
        onNotify?.('warning', pushResult.summary);
        return;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Unexpected error while punching to Tally.';
        setModalPunchFeedback({
          state: 'error',
          message: `Failed to punch ${row.local.voucherNo} to TallyPrime.`,
          detail: errMsg,
        });
        onNotify?.('warning', errMsg);
        return;
      } finally {
        isPushingRef.current = false;
        setIsPushingTally(false);
      }
    }

    // Offline XML export punch path
    triggerFileDownload(
      `tally-${row.local.voucherNo.toLowerCase()}-${stamp}.xml`,
      xml,
      'application/xml;charset=utf-8;'
    );
    onPunchVouchers([row], 'xml');
    setModalPunchFeedback({
      state: 'success',
      message: `Downloaded TallyPrime XML & marked ${row.local.voucherNo} punched.`,
      detail: 'Import the downloaded XML file inside TallyPrime (Import → Vouchers).',
    });
  };

  const handleExportFiltered = (format: 'xml' | 'json') => {
    if (filteredRows.length === 0) {
      onNotify?.('warning', 'No vouchers match the current filters.');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === 'xml') {
      const xml = generateTallyPrimeXml(filteredRows, effectiveCloudConfig.tallyCompanyName);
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
        effectiveCloudConfig.tallyCompanyName,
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
          if (canConfigureDeveloperSettings) {
            handleOpenConnector();
          } else {
            onNotify?.('warning', 'Developer configuration settings are restricted to Admin users only.');
          }
          break;
        case 'refresh-sync':
          if (canEditBilling) {
            custom.preventDefault();
            void handleSyncCloudErp();
          }
          break;
        case 'punch-or-print':
          custom.preventDefault();
          if (activeRowIndex >= 0 && filteredRows[activeRowIndex]) {
            handleOpenInvoiceModal(filteredRows[activeRowIndex]);
          } else if (filteredRows.length > 0) {
            handleOpenInvoiceModal(filteredRows[0]);
          } else {
            onNotify?.('warning', 'No invoices available to review or punch.');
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
          if (inspectedRowId) {
            custom.preventDefault();
            handleCloseInvoiceModal();
          } else if (showConnectorModal) {
            custom.preventDefault();
            setShowConnectorModal(false);
          } else if (searchQuery) {
            custom.preventDefault();
            setSearchQuery('');
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener(ERP_SHORTCUT_EVENT, onShortcut);
    return () => window.removeEventListener(ERP_SHORTCUT_EVENT, onShortcut);
  });

  // Keyboard navigation: 1-5 workflow stage, / search, ArrowUp/ArrowDown row focus, Enter opens full-screen invoice modal
  useEffect(() => {
    const handleRowNav = (e: KeyboardEvent) => {
      if (showConnectorModal || inspectedRowId) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (isEditableElement(target)) return;

      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      const stageMatch = WORKFLOW_STAGES.find((s) => s.shortcut === e.key);
      if (stageMatch) {
        e.preventDefault();
        setStatusFilter(stageMatch.id);
        return;
      }

      if (filteredRows.length === 0) return;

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
      } else if (e.key === 'Enter' && activeRowIndex >= 0) {
        const row = filteredRows[activeRowIndex];
        if (row && (target?.tagName === 'TR' || target === document.body)) {
          e.preventDefault();
          handleOpenInvoiceModal(row);
        }
      }
    };

    window.addEventListener('keydown', handleRowNav);
    return () => window.removeEventListener('keydown', handleRowNav);
  });

  return (
    <div className="space-y-5 pb-6 max-w-[1440px] mx-auto">
      {/* 1. CLEAN HEADER & UTILITY ACTIONS (Punch to Tally lives exclusively inside the invoice modal) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight leading-tight">
            Billing &amp; Punch to Tally
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span className="font-semibold text-slate-700">
              {effectiveCloudConfig.tallyCompanyName || 'Shobhit Enterprises'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {metrics.totalBills} finalized bill{metrics.totalBills === 1 ? '' : 's'}
            </span>
            <span aria-hidden="true">·</span>
            <span>Open any invoice to verify line items and punch to Tally</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {canEditBilling && (
            <button
              type="button"
              onClick={() => void handleSyncCloudErp()}
              disabled={isSyncingCloud}
              title="Refresh Sync (Alt+R)"
              className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
              <span>{isSyncingCloud ? 'Refreshing...' : 'Refresh Sync'}</span>
              <kbd className="erp-kbd hidden sm:inline-flex">Alt+R</kbd>
            </button>
          )}

          {canDownloadBilling && (
            <button
              type="button"
              onClick={() => handleExportFiltered('json')}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Export JSON</span>
            </button>
          )}

          {canDownloadBilling && (
            <button
              type="button"
              onClick={() => handleExportFiltered('xml')}
              className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>TallyPrime XML</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. GUIDED WORKFLOW PIPELINE BAR (One-click stage filter & live counts) */}
      <nav
        aria-label="Billing verification workflow stages"
        data-testid="billing-workflow-stages"
        className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 overflow-hidden"
      >
        {[
          {
            id: 'ALL' as const,
            label: 'All Bills',
            count: metrics.totalBills,
            sub: `Local ${formatINR(metrics.totalLocalValue)}`,
            tone: 'text-slate-900',
            shortcut: '1',
          },
          {
            id: 'Pending' as const,
            label: 'Pending Review',
            count: metrics.pendingCount,
            sub: 'Awaiting check',
            tone: metrics.pendingCount > 0 ? 'text-amber-700' : 'text-slate-900',
            shortcut: '2',
          },
          {
            id: 'Mismatch' as const,
            label: 'Mismatch',
            count: metrics.mismatchCount,
            sub: metrics.mismatchCount > 0 ? 'Needs resolution' : 'No discrepancies',
            tone: metrics.mismatchCount > 0 ? 'text-rose-700' : 'text-slate-900',
            shortcut: '3',
          },
          {
            id: 'Verified' as const,
            label: 'Verified · Ready',
            count: metrics.verifiedCount,
            sub: canPunchBilling ? 'Open invoice to punch' : 'Ready for Manager/Admin',
            tone: 'text-sky-800',
            shortcut: '4',
          },
          {
            id: 'Punched to Tally' as const,
            label: 'Punched to Tally',
            count: metrics.punchedCount,
            sub: `${metrics.salesCount} SO · ${metrics.purchaseCount} PO · ${metrics.debitNoteCount} DN`,
            tone: 'text-[#115e38]',
            shortcut: '5',
          },
        ].map((stage) => {
          const isActive = statusFilter === stage.id;
          return (
            <button
              key={stage.id}
              type="button"
              data-testid={`billing-stage-${stage.id.toLowerCase().replace(/\s+/g, '-')}`}
              aria-pressed={isActive}
              onClick={() => setStatusFilter(stage.id)}
              className={`text-left px-4 py-3 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-emerald-50/70'
                  : 'bg-white hover:bg-slate-50/80'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={`text-xs font-semibold ${
                    isActive ? 'text-[#115e38]' : 'text-slate-600'
                  }`}
                >
                  {stage.label}
                </span>
                <kbd
                  className={`hidden sm:inline-flex items-center justify-center w-4 h-4 rounded border text-[10px] font-mono ${
                    isActive
                      ? 'border-emerald-300 bg-white text-[#115e38]'
                      : 'border-slate-200 bg-slate-50 text-slate-400'
                  }`}
                >
                  {stage.shortcut}
                </kbd>
              </div>
              <div className={`mt-1 text-xl font-bold font-mono tabular-nums ${stage.tone}`}>
                {stage.count}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 truncate">{stage.sub}</div>
            </button>
          );
        })}
      </nav>

      {/* 3. CLOUD-CONNECTED ERP & TALLYPRIME SERVER CONNECTOR BAR (Admin Only) */}
      {(canConfigureDeveloperSettings || (syncDiagnostic && !syncDiagnostic.ok)) && (
      <div className="space-y-2.5">
        {canConfigureDeveloperSettings && (
        <div
          data-testid="developer-connector-config-bar"
          className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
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
                    ? 'Tally XML :9472'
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
                  {effectiveCloudConfig.serverName || SHOBHIT_ENTERPRISES_TALLY_PROFILE.serverName}
                </span>
                <span className="font-mono">
                  {effectiveCloudConfig.tallyEndpointUrl ||
                    SHOBHIT_ENTERPRISES_TALLY_PROFILE.tallyEndpointUrl}
                </span>
                <span className="font-mono text-slate-500">
                  GW{' '}
                  {effectiveCloudConfig.gatewayAddress ||
                    SHOBHIT_ENTERPRISES_TALLY_PROFILE.gatewayAddress}
                </span>
                <span className="truncate max-w-[260px]">
                  {effectiveCloudConfig.endpointUrl ||
                    SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl}
                </span>
                {effectiveCloudConfig.lastSyncedAt && (
                  <span className="text-slate-400">
                    · Synced {formatAttributionTimestamp(effectiveCloudConfig.lastSyncedAt)}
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
        )}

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
              {canConfigureDeveloperSettings && (
                <button
                  type="button"
                  onClick={handleOpenConnector}
                  className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 hover:bg-amber-100/60 text-[11px] font-semibold cursor-pointer"
                >
                  Configure
                </button>
              )}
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
      )}

      {/* 4 & 5. UNIFIED BILLING WORKSPACE: CLEAN FILTERS + SCANNABLE INVOICE TABLE */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Streamlined Search & Filter Toolbar */}
        <div className="p-3 bg-slate-50/70 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {/* Document Category Filter */}
            <div
              className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-white border border-slate-200"
              role="group"
              aria-label="Voucher group filter"
            >
              {CATEGORY_TABS.map((cat) => {
                const active = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1.5 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#115e38] text-white font-semibold'
                        : 'text-slate-600 hover:text-slate-900 font-medium'
                    }`}
                  >
                    {cat === 'ALL' ? 'All Types' : cat}
                  </button>
                );
              })}
            </div>

            <span className="hidden md:inline text-[11px] font-mono text-slate-400">
              1-5 stages · / search · ↑↓ select · Enter open invoice
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                data-testid="billing-search-input"
                aria-label="Search billing vouchers"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoice, party, item..."
                className="w-full h-9 pl-8 pr-7 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#115e38] focus:border-[#115e38]"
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

            <input
              ref={fromDateInputRef}
              type="date"
              data-kb-date="true"
              aria-label="Filter from date"
              title="Filter from date (F2)"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 font-mono"
            />
            <span className="text-slate-400 text-xs">to</span>
            <input
              type="date"
              aria-label="Filter to date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 font-mono"
            />

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="h-9 inline-flex items-center gap-1 px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean High-Contrast Billing Table (Click any row to open full-screen invoice & punch modal) */}
        {filteredRows.length > 0 ? (
          <div className="overflow-x-auto w-full">
            <table
              className="w-full min-w-[920px] text-xs text-left border-collapse"
              data-testid="billing-vouchers-table"
            >
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th scope="col" className="py-2.5 px-4">Invoice / Voucher</th>
                  <th scope="col" className="py-2.5 px-3">Party &amp; Line Items</th>
                  <th scope="col" className="py-2.5 px-3 text-right">Amount &amp; GST</th>
                  <th scope="col" className="py-2.5 px-3">Reconciliation Check</th>
                  <th scope="col" className="py-2.5 px-3">Workflow Stage</th>
                  <th scope="col" className="py-2.5 px-4 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row, rowIdx) => {
                  const isMismatch =
                    row.syncStatus === 'Mismatch' ||
                    row.matchState === 'Mismatch' ||
                    row.matchState === 'Missing in Cloud';
                  const isPunched = row.syncStatus === 'Punched to Tally';
                  const isVerified = row.syncStatus === 'Verified';
                  const isKbActive = rowIdx === activeRowIndex;
                  const itemCount = row.local.lineItems?.length || 0;
                  const firstItemName = row.local.lineItems?.[0]?.itemName;

                  return (
                    <tr
                      key={row.id}
                      ref={(el) => {
                        rowRefs.current[rowIdx] = el;
                      }}
                      data-kb-row="true"
                      data-testid={`billing-row-${row.local.voucherNo}`}
                      tabIndex={0}
                      onClick={() => {
                        setActiveRowIndex(rowIdx);
                        handleOpenInvoiceModal(row);
                      }}
                      onFocus={() => setActiveRowIndex(rowIdx)}
                      aria-selected={isKbActive}
                      className={`transition-colors cursor-pointer ${
                        isKbActive
                          ? 'bg-emerald-50/70 outline outline-1 -outline-offset-1 outline-emerald-300'
                          : isMismatch && !isVerified && !isPunched
                          ? 'bg-rose-50/20 hover:bg-rose-50/45'
                          : 'hover:bg-slate-50/80'
                      }`}
                    >
                      {/* Invoice / Voucher */}
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono font-bold text-slate-900 text-[13px]">
                          {row.local.voucherNo}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-600 font-medium">
                          {row.local.category}
                          <span className="text-slate-400"> · </span>
                          <span className="font-mono text-slate-500">{row.local.date}</span>
                        </div>
                        {row.local.sourceRef && (
                          <div className="mt-0.5 text-[10px] font-mono text-slate-400 truncate max-w-[200px]">
                            {row.local.sourceRef}
                          </div>
                        )}
                      </td>

                      {/* Party & Line Items */}
                      <td className="py-3 px-3 align-top">
                        <div className="font-semibold text-slate-900 leading-snug">
                          {row.local.partyName}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {itemCount > 0 ? (
                            <span>
                              <span className="font-mono font-semibold text-slate-700">
                                {itemCount} {itemCount === 1 ? 'item' : 'items'}
                              </span>
                              {firstItemName ? ` · ${firstItemName}` : ''}
                              {itemCount > 1 ? ` +${itemCount - 1} more` : ''}
                            </span>
                          ) : (
                            <span>Click to inspect invoice details</span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-400">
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
                          {row.local.partyGstin && (
                            <span className="font-mono"> · {row.local.partyGstin}</span>
                          )}
                        </div>
                      </td>

                      {/* Amount & GST */}
                      <td className="py-3 px-3 text-right align-top whitespace-nowrap">
                        <div className="font-mono tabular-nums font-bold text-slate-900 text-[13px]">
                          {formatINR(row.local.totalAmount)}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                          Base {formatINR(row.local.subtotal)}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-400">
                          GST {formatINR(row.local.gstAmount)} ({row.local.gstPercent}%)
                        </div>
                      </td>

                      {/* Reconciliation Check */}
                      <td className="py-3 px-3 align-top">
                        {!cloudConfig.connected ? (
                          <div className="text-[11px] text-slate-600">
                            <div className="font-medium text-amber-800">
                              {effectiveCloudConfig.lastError &&
                              /timeout|timed out/i.test(effectiveCloudConfig.lastError)
                                ? 'Timeout'
                                : effectiveCloudConfig.lastError &&
                                  /company not loaded/i.test(effectiveCloudConfig.lastError)
                                ? 'Company not loaded'
                                : 'Tally not connected'}
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5 line-clamp-2 max-w-[230px]">
                              {syncDiagnostic && !syncDiagnostic.ok
                                ? syncDiagnostic.summary
                                : effectiveCloudConfig.lastError ||
                                  'Open invoice to review line items & verify'}
                            </div>
                          </div>
                        ) : row.duplicateInTally ? (
                          <div className="flex items-start gap-1.5 text-amber-800">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <div>
                              <div className="text-[11px] font-semibold">
                                {formatDuplicateTallyMessage(
                                  row.cloud?.voucherNo || row.local.voucherNo,
                                  row.cloud?.date || row.local.date
                                )}
                              </div>
                              <div className="text-[10px] text-amber-700/90 mt-0.5">
                                Duplicate punch blocked
                              </div>
                            </div>
                          </div>
                        ) : row.matchState === 'Matched' ? (
                          <div className="flex items-start gap-1.5 text-[#115e38]">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <div>
                              <div className="text-[11px] font-semibold">Matched with Tally</div>
                              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                                {row.cloud?.voucherNo} · {formatINR(row.cloud?.totalAmount || 0)}
                              </div>
                            </div>
                          </div>
                        ) : row.matchState === 'Missing in Cloud' ? (
                          <div className="flex items-start gap-1.5 text-rose-700">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <div>
                              <div className="text-[11px] font-semibold">
                                {row.diffs.length > 1
                                  ? `Partial match (${row.diffs.length - 1} diff${row.diffs.length - 1 === 1 ? '' : 's'})`
                                  : `Invoice ${normalizeVoucherNo(row.local.voucherNo) || row.local.voucherNo} not in Tally`}
                              </div>
                              <div className="text-[10px] text-rose-700/90 mt-0.5 max-w-[240px]">
                                {row.diffs.length > 1
                                  ? row.diffs
                                      .filter((d) => d.field !== 'Invoice Number')
                                      .slice(0, 2)
                                      .map((d) =>
                                        d.delta !== undefined
                                          ? `${d.field} ${d.delta > 0 ? '+' : ''}₹${d.delta.toFixed(0)}`
                                          : `${d.field}: ${d.cloudValue}`
                                      )
                                      .join(' · ')
                                  : `No voucher ${normalizeVoucherNo(row.local.voucherNo) || row.local.voucherNo} on ${formatDisplayDateDMY(row.local.date)}`}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start gap-1.5 text-rose-700">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <div>
                              <div className="text-[11px] font-semibold">
                                {row.diffs.length} Mismatch{row.diffs.length === 1 ? '' : 'es'}
                              </div>
                              <div className="text-[10px] font-mono text-rose-700/90 mt-0.5">
                                {row.diffs
                                  .slice(0, 2)
                                  .map((d) =>
                                    d.delta !== undefined
                                      ? `${d.field} ${d.delta > 0 ? '+' : ''}₹${d.delta.toFixed(0)}`
                                      : d.field
                                  )
                                  .join(' · ')}
                              </div>
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Workflow Stage */}
                      <td className="py-3 px-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${getSyncBadgeClass(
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
                          <div className="text-[10px] text-slate-400 mt-1">
                            Click row to inspect
                          </div>
                        )}
                      </td>

                      {/* Review Action (Opens Full-Screen Modal — NO standalone Punch button here) */}
                      <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          data-testid={`open-invoice-${row.local.voucherNo}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveRowIndex(rowIdx);
                            handleOpenInvoiceModal(row);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            isVerified
                              ? 'bg-[#115e38] hover:bg-[#0d4a2c] text-white'
                              : isMismatch && !isPunched
                              ? 'bg-white border border-rose-300 text-rose-700 hover:bg-rose-50'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>
                            {!canEditBilling && !canPunchBilling
                              ? 'View Invoice'
                              : isVerified && canPunchBilling
                              ? 'Open & Punch'
                              : isPunched
                              ? 'View Invoice'
                              : isMismatch
                              ? 'Review Mismatch'
                              : canEditBilling
                              ? 'Review & Verify'
                              : 'View Invoice'}
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 opacity-70" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-14 px-4 text-center" data-testid="billing-empty-state">
            <div className="text-sm font-semibold text-slate-800">
              {hasActiveFilters
                ? 'No invoices match the active filters'
                : 'No finalized bills found for reconciliation'}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              {hasActiveFilters
                ? 'Reset stage, group, date, or search filters to view all finalized invoices.'
                : 'Finalized Purchase Bills, fulfilled Sales Invoices, and posted Debit Notes route here automatically.'}
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Filters</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* CLOUD ERP & TALLYPRIME CONNECTOR CONFIGURATION MODAL (Admin Only) */}
      {canConfigureDeveloperSettings && showConnectorModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cloud-connector-title"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 shrink-0">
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

            <form
              onSubmit={(e) => void handleSaveCloudConnector(e)}
              className="flex flex-col flex-1 min-h-0 overflow-hidden"
            >
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Quick Profile Selector: Shobhit Enterprises TallyCloud */}
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#115e38]">
                    Shobhit Enterprises · TallyPrime 7.2 Silver (TallyCloud)
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={
                        normalizeConnectorUrlInput(
                          endpointInput || SHOBHIT_ENTERPRISES_TALLY_PROFILE.endpointUrl,
                          'https:'
                        ) || 'https://shobhit.tallycloud.in'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open TallyCloud remote desktop login portal in a new tab"
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 hover:bg-emerald-50 text-[#115e38] text-[11px] font-semibold shadow-2xs"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Portal</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleApplyShobhitProfile}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#115e38] hover:bg-[#0d4a2c] text-white text-[11px] font-semibold cursor-pointer shadow-2xs"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Apply Shobhit Profile</span>
                    </button>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-emerald-900/85 break-words leading-relaxed">
                  WIN-1RM12NA6Q6E · 103.49.124.156:9472 · GW 103.49.124.155:20210 · shobhit.tallycloud.in
                </div>
              </div>

              {connectorError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                  {connectorError}
                </div>
              )}

              {/* Backend Proxy Enforcement & Active Sync Source */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Secure Backend Proxy
                  </label>
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[#115e38]">
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      {TALLY_PROXY_ENDPOINT}
                    </span>
                    <span className="font-mono text-[10px] text-emerald-800">
                      {Math.round((serverProxyInfo?.timeoutMs || 8000) / 1000)}s timeout
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Active Sync Engine
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setSyncSourceInput('tally-xml-9000')}
                      className={`px-2 py-1.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        syncSourceInput === 'tally-xml-9000'
                          ? 'bg-[#115e38] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tally XML :9472 (Live)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSyncSourceInput('cloud-json-api')}
                      className={`px-2 py-1.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        syncSourceInput === 'cloud-json-api'
                          ? 'bg-slate-900 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      External JSON Feed
                    </button>
                  </div>
                </div>
              </div>

              {syncSourceInput === 'cloud-json-api' && isTallyCloudWebPortalUrl(endpointInput) && (
                <div
                  role="status"
                  data-testid="tallycloud-portal-warning"
                  className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                    <div className="leading-snug">
                      <span className="font-bold">shobhit.tallycloud.in is a browser remote desktop portal, not a JSON API.</span>{' '}
                      Use <span className="font-mono font-semibold">Tally XML :9472 (Live)</span> to sync directly with TallyPrime on{' '}
                      <span className="font-mono">103.49.124.156:9472</span>.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSyncSourceInput('tally-xml-9000');
                      setModalTestResult(null);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-[#115e38] hover:bg-[#0d4a2c] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                  >
                    Use Tally XML :9472
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="connector-provider-input"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    Cloud ERP Provider Name
                  </label>
                  <input
                    id="connector-provider-input"
                    type="text"
                    value={providerInput}
                    onChange={(e) => setProviderInput(e.target.value)}
                    placeholder="Shobhit TallyCloud"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="connector-company-input"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    TallyPrime Company Name
                  </label>
                  <input
                    id="connector-company-input"
                    type="text"
                    value={companyInput}
                    onChange={(e) => setCompanyInput(e.target.value)}
                    placeholder="Shobhit Enterprises"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="connector-tally-url-input"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    TallyPrime XML / ODBC URL (Port 9472)
                  </label>
                  <input
                    id="connector-tally-url-input"
                    type="text"
                    value={tallyEndpointInput}
                    onChange={(e) => setTallyEndpointInput(e.target.value)}
                    placeholder="http://103.49.124.156:9472"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="connector-cloud-url-input"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    {syncSourceInput === 'tally-xml-9000'
                      ? 'TallyCloud Browser Portal (Shortcut Only)'
                      : 'External Cloud JSON API URL'}
                  </label>
                  <input
                    id="connector-cloud-url-input"
                    type="text"
                    value={endpointInput}
                    onChange={(e) => setEndpointInput(e.target.value)}
                    placeholder={
                      syncSourceInput === 'tally-xml-9000'
                        ? 'https://shobhit.tallycloud.in'
                        : 'https://api.example.com/vouchers.json'
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>
              </div>

              {/* TallyPrime Server Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="connector-server-name-input"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    Tally Server Host
                  </label>
                  <input
                    id="connector-server-name-input"
                    type="text"
                    value={serverNameInput}
                    onChange={(e) => setServerNameInput(e.target.value)}
                    placeholder="WIN-1RM12NA6Q6E"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="connector-gateway-input"
                    className="block text-[11px] font-semibold text-slate-700 mb-1"
                  >
                    Tally Gateway Address
                  </label>
                  <input
                    id="connector-gateway-input"
                    type="text"
                    value={gatewayInput}
                    onChange={(e) => setGatewayInput(e.target.value)}
                    placeholder="103.49.124.155:20210"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="connector-datapath-input"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Tally Data Path
                </label>
                <input
                  id="connector-datapath-input"
                  type="text"
                  value={dataPathInput}
                  onChange={(e) => setDataPathInput(e.target.value)}
                  placeholder="D:\clients\ShobhitEnterprises\FileManager\Data"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>

              {/* Live Test Connection Diagnostic Readout */}
              {modalTestResult && (
                <div
                  data-testid="modal-test-diagnostic"
                  className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                    modalTestResult.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50 border-amber-200 text-amber-950'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{modalTestResult.summary}</span>
                    <span className="px-1.5 py-0.5 rounded bg-white/80 border border-current/20 text-[10px] font-mono font-semibold shrink-0">
                      {modalTestResult.code}
                    </span>
                  </div>
                  {(modalTestResult.targetUrl ||
                    typeof modalTestResult.elapsedMs === 'number' ||
                    typeof modalTestResult.listenerAlive === 'boolean') && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono opacity-85">
                      {typeof modalTestResult.listenerAlive === 'boolean' && (
                        <span>
                          Stage 1 (Port 9472):{' '}
                          <strong className={modalTestResult.listenerAlive ? 'text-emerald-800' : 'text-rose-800'}>
                            {modalTestResult.listenerAlive ? 'Running' : 'Unreachable'}
                          </strong>
                        </span>
                      )}
                      {typeof modalTestResult.listenerAlive === 'boolean' && (
                        <span>
                          Stage 2 (XML Engine):{' '}
                          <strong className={modalTestResult.ok ? 'text-emerald-800' : 'text-amber-900'}>
                            {modalTestResult.ok
                              ? 'Ready'
                              : modalTestResult.code === 'TALLY_MODAL_BLOCKED'
                              ? 'Blocked by Modal / EDU'
                              : modalTestResult.code === 'TALLY_COMPANY_NOT_LOADED'
                              ? 'Company Not Loaded'
                              : 'Not Ready'}
                          </strong>
                        </span>
                      )}
                      {modalTestResult.targetUrl && <span>Target: {modalTestResult.targetUrl}</span>}
                      {typeof modalTestResult.elapsedMs === 'number' && (
                        <span>Latency: {modalTestResult.elapsedMs} ms</span>
                      )}
                      <span>
                        Route: {TALLY_PROXY_ENDPOINT}
                        {modalTestResult.transport === 'cloudflare-sockets' ? ' (TCP Socket)' : ''}
                      </span>
                    </div>
                  )}
                  {modalTestResult.loadedCompanies && modalTestResult.loadedCompanies.length > 0 && (
                    <div className="text-[10px] font-mono opacity-80">
                      Open Companies: {modalTestResult.loadedCompanies.join(', ')}
                    </div>
                  )}
                  <div className="text-[11px] opacity-90 leading-snug">{modalTestResult.actionHint}</div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Import Cloud ERP JSON Feed (Optional Direct Paste)
                </label>
                <textarea
                  rows={3}
                  value={cloudJsonInput}
                  onChange={(e) => setCloudJsonInput(e.target.value)}
                  placeholder='[{"voucherNo":"BILL-001","partyName":"Shree Masala","date":"2026-12-11","subtotal":10000,"gstAmount":500,"totalAmount":10500}]'
                  className="w-full px-3 py-2 text-[11px] font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-1 focus:ring-[#115e38]"
                />
              </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-slate-200 bg-slate-50/70 shrink-0">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isTestingConnection}
                    onClick={() => void handleTestModalConnection()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Activity
                      className={`w-3.5 h-3.5 text-[#115e38] ${
                        isTestingConnection ? 'animate-pulse' : ''
                      }`}
                    />
                    <span>{isTestingConnection ? 'Testing...' : 'Test Connection'}</span>
                  </button>

                  {effectiveCloudConfig.connected && (
                    <button
                      type="button"
                      onClick={handleDisconnectCloud}
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Unlink className="w-3.5 h-3.5" />
                      <span>Disconnect</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowConnectorModal(false)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                  >
                    <span>Cancel</span>
                    <kbd className="erp-kbd hidden sm:inline-flex">Esc</kbd>
                  </button>
                  <button
                    type="submit"
                    disabled={isSyncingCloud}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#115e38] hover:bg-[#0d4a2c] disabled:opacity-60 text-white text-xs font-semibold shadow-xs cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{isSyncingCloud ? 'Syncing...' : 'Save & Reconcile'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FULL-SCREEN INVOICE LINE-ITEM & PUNCH TO TALLY MODAL */}
      {inspectedRow && (
        <BillingInvoicePunchModal
          row={inspectedRow}
          rowIndex={inspectedRowIndex}
          totalRows={inspectedNavList.length}
          tallyCompanyName={effectiveCloudConfig.tallyCompanyName || 'Shobhit Enterprises'}
          cloudConnected={effectiveCloudConfig.connected}
          cloudRecords={cloudRecords}
          syncDiagnostic={syncDiagnostic}
          lastError={effectiveCloudConfig.lastError}
          providerName={effectiveCloudConfig.providerName || 'Shobhit TallyCloud'}
          isPushingTally={isPushingTally}
          punchFeedback={modalPunchFeedback}
          canVerify={canEditBilling}
          canPunch={canPunchBilling}
          canDownload={canDownloadBilling}
          onClose={handleCloseInvoiceModal}
          onNavigateRow={handleNavigateModalRow}
          onVerifyVoucher={async (row) => {
            const res = await onVerifyVoucher(row);
            if (!res || res.ok !== false) {
              setModalPunchFeedback(IDLE_PUNCH_FEEDBACK);
            }
            return res;
          }}
          onPunchRow={handlePunchFromModal}
          onDownloadRowFile={handleDownloadRowFile}
        />
      )}
    </div>
  );
};
