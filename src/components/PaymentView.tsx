import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  RefreshCw,
  Download,
  Plus,
  ChevronDown,
  Search,
  X,
  Wallet,
  ReceiptText,
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownLeft,
  AlertTriangle,
  Eye,
  Filter,
  Calendar,
  Scale,
} from 'lucide-react';
import {
  LedgerEntryType,
  PaymentLedgerRow,
  PaymentTabMode,
  PaymentTransaction,
  RecordPaymentFormInput,
  StatusFilterChip,
  TypeFilterChip,
} from '../types/payment';
import {
  VendorBillSource,
  buildPaymentLedgerRows,
  calculatePaymentSummaries,
  filterPaymentLedgerRows,
  generatePaymentLedgerCsv,
  formatSignedINR,
} from '../utils/paymentLedger';
import { SaleOrder } from '../types/saleOrders';
import { DebitCreditNoteRecord } from '../types/debitCredit';
import { PartyRecord } from '../types/partyManagement';
import { formatINR } from '../utils/purchaseOrders';
import {
  RecordPaymentModal,
  PaymentVoucherDetailsModal,
} from './PaymentModals';
import {
  ERP_SHORTCUT_EVENT,
  ErpShortcutEventDetail,
  getNextRowIndex,
  isEditableElement,
} from '../utils/keyboardShortcuts';
import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';

interface PaymentViewProps {
  vendorBills: VendorBillSource[];
  saleOrders: SaleOrder[];
  debitCreditNotes?: DebitCreditNoteRecord[];
  partyList: PartyRecord[];
  activeCompany?: import('../types/companyDetails').CompanyDetailProfile;
  transactions: PaymentTransaction[];
  currentUser?: ERPUser;
  mastersError?: string | null;
  onRecordTransaction: (
    input: RecordPaymentFormInput,
    targetRow: PaymentLedgerRow
  ) => void;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'warning' | 'info', message: string) => void;
}

const TYPE_CHIPS: readonly TypeFilterChip[] = [
  'All Type',
  'Vendor',
  'Sale Order',
  'Debit Note',
];
const STATUS_CHIPS: readonly StatusFilterChip[] = ['All', 'Unpaid', 'Partial Paid', 'Paid'];

export const PaymentView: React.FC<PaymentViewProps> = ({
  vendorBills,
  saleOrders,
  debitCreditNotes = [],
  partyList,
  activeCompany,
  transactions,
  currentUser,
  mastersError,
  onRecordTransaction,
  onRefreshData,
  onNotify,
}) => {
  const canAddPayment = currentUser ? hasPermission(currentUser, 'payment.ledger.add') : true;
  const canDownloadPayment = currentUser
    ? hasPermission(currentUser, 'payment.ledger.download')
    : true;
  const canPrintPayment = currentUser ? hasPermission(currentUser, 'payment.ledger.print') : true;

  const [activeTab, setActiveTab] = useState<PaymentTabMode>('vendor');
  const [typeFilter, setTypeFilter] = useState<TypeFilterChip>('All Type');
  const [statusFilter, setStatusFilter] = useState<StatusFilterChip>('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [partyFilter, setPartyFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Action Bar & Modal States
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showSplitMenu, setShowSplitMenu] = useState(false);
  const splitMenuRef = useRef<HTMLDivElement | null>(null);

  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [recordModalType, setRecordModalType] = useState<LedgerEntryType>('Vendor');
  const [recordModalRow, setRecordModalRow] = useState<PaymentLedgerRow | null>(null);
  const [detailsRow, setDetailsRow] = useState<PaymentLedgerRow | null>(null);
  const [activeRowIndex, setActiveRowIndex] = useState<number>(-1);
  const fromDateInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const isRefreshingRef = useRef(false);

  // Close split dropdown when clicking outside
  useEffect(() => {
    if (!showSplitMenu) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (splitMenuRef.current && !splitMenuRef.current.contains(event.target as Node)) {
        setShowSplitMenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showSplitMenu]);

  // Unified live Payment Ledger (PO Vendor Bills + Fulfilled Sale Orders + Finalized Debit Notes)
  const allLedgerRows = useMemo(
    () => buildPaymentLedgerRows(vendorBills, saleOrders, transactions, true, debitCreditNotes),
    [vendorBills, saleOrders, transactions, debitCreditNotes]
  );

  const summaries = useMemo(
    () => calculatePaymentSummaries(allLedgerRows),
    [allLedgerRows]
  );

  // Effective type filter respects the active tab when switching
  const effectiveTypeFilter: TypeFilterChip =
    activeTab === 'both' ? typeFilter : 'All Type';

  const filteredRows = useMemo(
    () =>
      filterPaymentLedgerRows(allLedgerRows, {
        activeTab,
        typeFilter: effectiveTypeFilter,
        statusFilter,
        fromDate,
        toDate,
        partyFilter,
        searchQuery,
      }),
    [
      allLedgerRows,
      activeTab,
      effectiveTypeFilter,
      statusFilter,
      fromDate,
      toDate,
      partyFilter,
      searchQuery,
    ]
  );

  // Clamp active ledger row index on filter change
  useEffect(() => {
    setActiveRowIndex((prev) => {
      if (filteredRows.length === 0) return -1;
      if (prev >= filteredRows.length) return filteredRows.length - 1;
      return prev;
    });
  }, [filteredRows.length]);

  // Contextual keyboard shortcuts for Payment & Reconciliation
  useEffect(() => {
    const onShortcut = (evt: Event) => {
      const custom = evt as CustomEvent<ErpShortcutEventDetail>;
      const action = custom.detail?.action;
      if (!action) return;

      switch (action) {
        case 'focus-date':
          if (fromDateInputRef.current) {
            custom.preventDefault();
            fromDateInputRef.current.focus();
            fromDateInputRef.current.scrollIntoView({ block: 'nearest' });
          }
          break;
        case 'contra-payment':
          if (canAddPayment && !recordModalOpen && !detailsRow) {
            custom.preventDefault();
            setActiveTab('vendor');
            openRecordModal('Vendor', null);
          }
          break;
        case 'receipt':
          if (canAddPayment && !recordModalOpen && !detailsRow) {
            custom.preventDefault();
            setActiveTab('sales');
            openRecordModal('Sale Order', null);
          }
          break;
        case 'refresh-sync':
          if (!isRefreshingRef.current) {
            custom.preventDefault();
            isRefreshingRef.current = true;
            void handleRefreshClick().finally(() => {
              isRefreshingRef.current = false;
            });
          }
          break;
        case 'escape':
          if (showSplitMenu) {
            custom.preventDefault();
            setShowSplitMenu(false);
          } else if (detailsRow) {
            custom.preventDefault();
            setDetailsRow(null);
          } else if (recordModalOpen) {
            custom.preventDefault();
            setRecordModalOpen(false);
            setRecordModalRow(null);
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener(ERP_SHORTCUT_EVENT, onShortcut);
    return () => window.removeEventListener(ERP_SHORTCUT_EVENT, onShortcut);
  });

  // ArrowUp / ArrowDown / Enter navigation for payment ledger rows
  useEffect(() => {
    const onRowNav = (e: KeyboardEvent) => {
      if (recordModalOpen || detailsRow || showSplitMenu) return;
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
        const el = rowRefs.current[nextIdx];
        el?.focus({ preventScroll: true });
        el?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && activeRowIndex >= 0 && target?.tagName === 'TR') {
        const row = filteredRows[activeRowIndex];
        if (row) {
          e.preventDefault();
          setDetailsRow(row);
        }
      }
    };

    window.addEventListener('keydown', onRowNav);
    return () => window.removeEventListener('keydown', onRowNav);
  });

  // Party summary metrics when user clicks a party name in the table
  const selectedPartySummary = useMemo(() => {
    if (!partyFilter) return null;
    const partyRows = allLedgerRows.filter(
      (r) => r.partyName.toLowerCase() === partyFilter.toLowerCase()
    );
    const totalBilled = partyRows.reduce((s, r) => s + r.totalAmount, 0);
    const totalSettled = partyRows.reduce((s, r) => s + r.paidAmount, 0);
    const totalDue = partyRows.reduce((s, r) => s + r.balanceDue, 0);
    return {
      count: partyRows.length,
      totalBilled,
      totalSettled,
      totalDue,
    };
  }, [allLedgerRows, partyFilter]);

  const handleSwitchTab = (nextTab: PaymentTabMode) => {
    setActiveTab(nextTab);
    setShowSplitMenu(false);
    if (nextTab !== 'both') {
      setTypeFilter('All Type');
    }
  };

  const handleRefreshClick = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefreshData();
      onNotify('info', 'Payment ledger and master party directory refreshed.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleExportCsv = () => {
    const csv = generatePaymentLedgerCsv(filteredRows, activeTab === 'both');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const tabSlug =
      activeTab === 'vendor'
        ? 'vendor-payments'
        : activeTab === 'sales'
        ? 'sales-receipts'
        : activeTab === 'debit-notes'
        ? 'debit-notes'
        : 'unified-cashflow';
    link.href = url;
    link.setAttribute('download', `shobhit-sales-${tabSlug}-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    onNotify(
      'success',
      `Exported ${filteredRows.length} filtered ledger ${
        filteredRows.length === 1 ? 'entry' : 'entries'
      } to CSV.`
    );
  };

  const openRecordModal = (entryType: LedgerEntryType, row: PaymentLedgerRow | null = null) => {
    setRecordModalType(entryType);
    setRecordModalRow(row);
    setRecordModalOpen(true);
    setShowSplitMenu(false);
  };

  const hasActiveFilters =
    statusFilter !== 'All' ||
    (activeTab === 'both' && typeFilter !== 'All Type') ||
    Boolean(fromDate) ||
    Boolean(toDate) ||
    Boolean(partyFilter) ||
    Boolean(searchQuery.trim());

  const clearAllFilters = () => {
    setTypeFilter('All Type');
    setStatusFilter('All');
    setFromDate('');
    setToDate('');
    setPartyFilter('');
    setSearchQuery('');
  };

  const isMastersUnavailable = Boolean(mastersError);

  return (
    <div className="space-y-5 pb-6">
      {/* 1. HEADER & DYNAMIC PRIMARY ACTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-bold text-slate-900 tracking-tight leading-tight">
            Payment
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => void handleRefreshClick()}
            disabled={isRefreshing}
            title="Refresh (Alt+R / Ctrl+R)"
            className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-60 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
            <kbd className="erp-kbd hidden sm:inline-flex">Alt+R</kbd>
          </button>

          {/* Export CSV Button */}
          {canDownloadPayment && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors shadow-2xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          )}

          {/* Dynamic Primary CTA Button */}
          {canAddPayment && (
            activeTab === 'vendor' ? (
              <button
                type="button"
                onClick={() => openRecordModal('Vendor', null)}
                title="Record Vendor Payment (F4)"
                className="inline-flex items-center gap-1.5 bg-[#0D5C46] hover:bg-[#094635] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Record Vendor Payment</span>
                <kbd className="erp-kbd erp-kbd-dark hidden sm:inline-flex">F4</kbd>
              </button>
            ) : activeTab === 'sales' ? (
              <button
                type="button"
                onClick={() => openRecordModal('Sale Order', null)}
                title="Record Sales Receipt (F6)"
                className="inline-flex items-center gap-1.5 bg-[#0D5C46] hover:bg-[#094635] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Record Sales Receipt</span>
                <kbd className="erp-kbd erp-kbd-dark hidden sm:inline-flex">F6</kbd>
              </button>
            ) : activeTab === 'debit-notes' ? (
              <button
                type="button"
                onClick={() => openRecordModal('Debit Note', null)}
                className="inline-flex items-center gap-1.5 bg-[#0D5C46] hover:bg-[#094635] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Record DN Settlement</span>
              </button>
            ) : (
              <div className="relative" ref={splitMenuRef}>
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={showSplitMenu}
                  onClick={() => setShowSplitMenu((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 bg-[#0D5C46] hover:bg-[#094635] text-white px-4 py-2 rounded-lg text-xs font-semibold transition-colors shadow-xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Record Transaction</span>
                  <ChevronDown className="w-3.5 h-3.5 ml-0.5" />
                </button>

                {showSplitMenu && (
                  <div
                    role="menu"
                    aria-label="Record Transaction Options"
                    className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-lg z-30 py-1.5"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openRecordModal('Vendor', null)}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-emerald-50 hover:text-[#0D5C46] flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <ArrowUpRight className="w-4 h-4 text-[#0D5C46] shrink-0" />
                      <div>
                        <div>Record Vendor Payment</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          PO / GRN vendor bill
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openRecordModal('Sale Order', null)}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-emerald-50 hover:text-[#0D5C46] flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <ArrowDownLeft className="w-4 h-4 text-[#166534] shrink-0" />
                      <div>
                        <div>Record Sales Receipt</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          Sales order invoice
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => openRecordModal('Debit Note', null)}
                      className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-slate-800 hover:bg-emerald-50 hover:text-[#0D5C46] flex items-center gap-2.5 cursor-pointer transition-colors"
                    >
                      <Scale className="w-4 h-4 text-rose-600 shrink-0" />
                      <div>
                        <div>Record DN Settlement</div>
                        <div className="text-[10px] font-normal text-slate-500">
                          Debit note adjustment
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            )
          )}
        </div>
      </div>

      {/* Graceful Masters Error Notice (Shown only on actual load/network errors) */}
      {isMastersUnavailable && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>{mastersError}</span>
          </div>
          <button
            type="button"
            onClick={() => void handleRefreshClick()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100/70 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Retry Masters</span>
          </button>
        </div>
      )}

      {/* 2. TOP 4 INTERACTIVE TAB CARDS (MODE SWITCHER) */}
      <div
        role="tablist"
        aria-label="Payment ledger mode switcher"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
      >
        {/* Tab Card 1: Vendor Payment */}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'vendor'}
          onClick={() => handleSwitchTab('vendor')}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between min-w-0 ${
            activeTab === 'vendor'
              ? 'border-[#0D5C46] bg-[#f2f9f6] ring-1 ring-[#0D5C46] shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 shadow-2xs'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  activeTab === 'vendor'
                    ? 'bg-[#0D5C46] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Wallet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 leading-tight truncate">
                  Vendor Payments
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                  PO &amp; GRN Bills
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold shrink-0 border ${
                activeTab === 'vendor'
                  ? 'bg-emerald-100/90 text-[#0D5C46] border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {summaries.vendor.totalDocs}
            </span>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
            <span className="text-[#166534] font-semibold">
              Paid {formatINR(summaries.vendor.totalPaid)}
            </span>
            <span className="text-amber-700 font-semibold">
              Due {formatINR(summaries.vendor.balanceDue)}
            </span>
          </div>
        </button>

        {/* Tab Card 2: Sales Invoice Payment */}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'sales'}
          onClick={() => handleSwitchTab('sales')}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between min-w-0 ${
            activeTab === 'sales'
              ? 'border-[#0D5C46] bg-[#f2f9f6] ring-1 ring-[#0D5C46] shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 shadow-2xs'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  activeTab === 'sales'
                    ? 'bg-[#0D5C46] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <ReceiptText className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 leading-tight truncate">
                  Sales Receipts
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                  SO Invoices
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold shrink-0 border ${
                activeTab === 'sales'
                  ? 'bg-emerald-100/90 text-[#0D5C46] border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {summaries.sales.totalDocs}
            </span>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
            <span className="text-[#166534] font-semibold">
              Rcvd {formatINR(summaries.sales.totalReceived)}
            </span>
            <span className="text-amber-700 font-semibold">
              Due {formatINR(summaries.sales.balanceReceivable)}
            </span>
          </div>
        </button>

        {/* Tab Card 3: Debit Notes */}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'debit-notes'}
          onClick={() => handleSwitchTab('debit-notes')}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between min-w-0 ${
            activeTab === 'debit-notes'
              ? 'border-[#0D5C46] bg-[#f2f9f6] ring-1 ring-[#0D5C46] shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 shadow-2xs'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  activeTab === 'debit-notes'
                    ? 'bg-[#0D5C46] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <Scale className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 leading-tight truncate">
                  Debit Notes
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                  Finalized DN Bills
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold shrink-0 border ${
                activeTab === 'debit-notes'
                  ? 'bg-emerald-100/90 text-[#0D5C46] border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {summaries.debitNotes.totalDocs}
            </span>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
            <span className="text-[#166534] font-semibold">
              Settled {formatINR(summaries.debitNotes.totalSettled)}
            </span>
            <span className="text-amber-700 font-semibold">
              Due {formatINR(summaries.debitNotes.balanceDue)}
            </span>
          </div>
        </button>

        {/* Tab Card 4: Unified All Data */}
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'both'}
          onClick={() => handleSwitchTab('both')}
          className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between min-w-0 ${
            activeTab === 'both'
              ? 'border-[#0D5C46] bg-[#f2f9f6] ring-1 ring-[#0D5C46] shadow-xs'
              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 shadow-2xs'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  activeTab === 'both'
                    ? 'bg-[#0D5C46] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                <ArrowLeftRight className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 leading-tight truncate">
                  Unified Ledger
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                  PO · SO · DN Combined
                </div>
              </div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold shrink-0 border ${
                activeTab === 'both'
                  ? 'bg-emerald-100/90 text-[#0D5C46] border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {summaries.both.totalEntries}
            </span>
          </div>
          <div className="mt-2.5 pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono">
            <span className="text-slate-500 font-sans font-medium">Net</span>
            <span
              className={`font-bold ${
                summaries.both.netCashflow >= 0 ? 'text-[#166534]' : 'text-rose-700'
              }`}
            >
              {formatSignedINR(summaries.both.netCashflow)}
            </span>
          </div>
        </button>
      </div>

      {/* 3. DYNAMIC 4-CARD KPI STRIP (UPDATES PER ACTIVE TAB) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {activeTab === 'vendor' ? (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Vendor Bills
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {summaries.vendor.totalDocs}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {summaries.vendor.pendingCount} pending · {summaries.vendor.paidCount} paid
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Total Payable Bill
              </div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {formatINR(summaries.vendor.totalBilled)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Total Paid
              </div>
              <div className="text-2xl font-bold font-mono text-[#166534] mt-1 tabular-nums">
                {formatINR(summaries.vendor.totalPaid)}
              </div>
            </div>

            <div className="bg-white border border-amber-200/90 rounded-xl p-4 shadow-2xs bg-amber-50/25">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                Pending Balance
              </div>
              <div className="text-2xl font-bold font-mono text-amber-700 mt-1 tabular-nums">
                {formatINR(summaries.vendor.balanceDue)}
              </div>
            </div>
          </>
        ) : activeTab === 'sales' ? (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Sales Invoices
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {summaries.sales.totalDocs}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {summaries.sales.pendingCount} pending · {summaries.sales.collectedCount} collected
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Total Invoiced
              </div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {formatINR(summaries.sales.totalInvoiced)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Total Received
              </div>
              <div className="text-2xl font-bold font-mono text-[#166534] mt-1 tabular-nums">
                {formatINR(summaries.sales.totalReceived)}
              </div>
            </div>

            <div className="bg-white border border-amber-200/90 rounded-xl p-4 shadow-2xs bg-amber-50/25">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                Balance Receivable
              </div>
              <div className="text-2xl font-bold font-mono text-amber-700 mt-1 tabular-nums">
                {formatINR(summaries.sales.balanceReceivable)}
              </div>
            </div>
          </>
        ) : activeTab === 'debit-notes' ? (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Finalized Debit Notes
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {summaries.debitNotes.totalDocs}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {summaries.debitNotes.pendingCount} pending · {summaries.debitNotes.settledCount} settled
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Total DN Value
              </div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {formatINR(summaries.debitNotes.totalAmount)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Settled / Recovered
              </div>
              <div className="text-2xl font-bold font-mono text-[#166534] mt-1 tabular-nums">
                {formatINR(summaries.debitNotes.totalSettled)}
              </div>
            </div>

            <div className="bg-white border border-amber-200/90 rounded-xl p-4 shadow-2xs bg-amber-50/25">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                Pending DN Balance
              </div>
              <div className="text-2xl font-bold font-mono text-amber-700 mt-1 tabular-nums">
                {formatINR(summaries.debitNotes.balanceDue)}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Total Ledger Entries
              </div>
              <div className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                {summaries.both.totalEntries}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                {summaries.vendor.totalDocs} PO · {summaries.sales.totalDocs} SO · {summaries.debitNotes.totalDocs} DN
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Total Receivable
              </div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {formatINR(summaries.both.totalReceivableInvoiced)}
              </div>
              <div className="text-xs text-[#166534] font-mono font-semibold mt-1">
                Rcvd: {formatINR(summaries.both.totalReceived)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Total Payable
              </div>
              <div className="text-2xl font-bold font-mono text-slate-900 mt-1 tabular-nums">
                {formatINR(summaries.both.totalPayableBilled)}
              </div>
              <div className="text-xs text-amber-700 font-mono font-semibold mt-1">
                Paid: {formatINR(summaries.both.totalPaid)}
              </div>
            </div>

            <div
              className={`border rounded-xl p-4 shadow-2xs ${
                summaries.both.netCashflow >= 0
                  ? 'bg-emerald-50/60 border-emerald-200'
                  : 'bg-rose-50/60 border-rose-200'
              }`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                Net Cashflow
              </div>
              <div
                className={`text-2xl font-bold font-mono mt-1 tabular-nums ${
                  summaries.both.netCashflow >= 0 ? 'text-[#0D5C46]' : 'text-rose-700'
                }`}
              >
                {formatSignedINR(summaries.both.netCashflow)}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 4. FILTER & SEARCH TOOLBAR */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Left: Type Chips (in Both Mix Data) & Status Chips */}
          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'both' && (
              <div
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
                role="group"
                aria-label="Ledger entry type filter"
              >
                {TYPE_CHIPS.map((chip) => {
                  const active = typeFilter === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTypeFilter(chip)}
                      className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#0D5C46] text-white font-semibold shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900 font-medium'
                      }`}
                    >
                      {chip}
                    </button>
                  );
                })}
              </div>
            )}

            <div
              className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200"
              role="group"
              aria-label="Payment status filter"
            >
              {STATUS_CHIPS.map((chip) => {
                const active = statusFilter === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(chip)}
                    className={`px-2.5 py-1 rounded-md text-xs transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-[#0D5C46] text-white font-semibold shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900 font-medium'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Date Range Pickers + Search Box */}
          <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto xl:justify-end">
            <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[140px]">
              <label
                htmlFor="payment-from-date"
                className="text-[11px] font-semibold text-slate-500 whitespace-nowrap flex items-center gap-1"
              >
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>From</span>
              </label>
              <input
                ref={fromDateInputRef}
                id="payment-from-date"
                type="date"
                data-kb-date="true"
                aria-label="From Date"
                title="From Date (F2)"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full sm:w-auto px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#0D5C46]"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-1 sm:flex-initial min-w-[130px]">
              <label
                htmlFor="payment-to-date"
                className="text-[11px] font-semibold text-slate-500 whitespace-nowrap"
              >
                To
              </label>
              <input
                id="payment-to-date"
                type="date"
                aria-label="To Date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full sm:w-auto px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 focus:outline-none focus:ring-1 focus:ring-[#0D5C46]"
              />
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search payment ledger"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search doc, party, ref..."
                className="w-full pl-9 pr-8 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#0D5C46] focus:border-[#0D5C46]"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Active Party Ledger Filter Banner */}
        {partyFilter && selectedPartySummary && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2 rounded-lg bg-emerald-50/70 border border-emerald-200 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-slate-800">
              <Filter className="w-3.5 h-3.5 text-[#0D5C46]" />
              <span>
                Party Ledger: <strong className="text-slate-900">{partyFilter}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span className="font-mono text-slate-600">
                {selectedPartySummary.count} docs
              </span>
              <span className="text-slate-300">·</span>
              <span className="font-mono text-[#166534] font-semibold">
                Settled {formatINR(selectedPartySummary.totalSettled)}
              </span>
              <span className="text-slate-300">·</span>
              <span className="font-mono text-amber-700 font-semibold">
                Due {formatINR(selectedPartySummary.totalDue)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPartyFilter('')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D5C46] hover:underline cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear Party Filter</span>
            </button>
          </div>
        )}
      </div>

      {/* 5. DYNAMIC LEDGER DATA TABLE */}
      <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        {filteredRows.length > 0 ? (
          <div className="overflow-x-auto w-full">
            <table className="w-full min-w-[820px] text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-500 font-semibold text-[11px] leading-tight">
                  <th className="py-2.5 pl-3 pr-2 whitespace-nowrap">Voucher</th>
                  {activeTab === 'both' && <th className="py-2.5 px-1.5 whitespace-nowrap">Type</th>}
                  <th className="py-2.5 px-1.5 whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-1.5 whitespace-nowrap">Party</th>
                  <th className="py-2.5 px-1.5 whitespace-nowrap">Linked Ref</th>
                  <th className="py-2.5 px-1.5 text-right whitespace-nowrap">GST</th>
                  <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Total</th>
                  <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Settled</th>
                  <th className="py-2.5 px-1.5 text-right whitespace-nowrap">Pending</th>
                  <th className="py-2.5 px-1.5 whitespace-nowrap">Status</th>
                  <th className="py-2.5 pl-1.5 pr-3 text-right whitespace-nowrap">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((row, rowIdx) => {
                  const isVendor = row.entryType === 'Vendor';
                  const isDebitNote = row.entryType === 'Debit Note';
                  const isPaid = row.status === 'Paid';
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
                        isKbActive ? 'kb-row-active' : 'hover:bg-slate-50/70'
                      }`}
                    >
                      {/* Invoice / Voucher */}
                      <td className="py-2.5 pl-3 pr-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setDetailsRow(row)}
                          className="font-mono font-bold text-slate-900 hover:text-[#0D5C46] hover:underline cursor-pointer text-left"
                        >
                          {row.docNumber}
                        </button>
                        <div className="text-[10px] text-slate-400 mt-0.5">{row.subLabel}</div>
                      </td>

                      {/* Type (Unified tab only) */}
                      {activeTab === 'both' && (
                        <td className="py-2.5 px-1.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
                              isVendor
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : isDebitNote
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-emerald-50 text-[#0D5C46] border-emerald-200'
                            }`}
                          >
                            {row.entryType}
                          </span>
                        </td>
                      )}

                      {/* Date */}
                      <td className="py-2.5 px-1.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {row.date}
                      </td>

                      {/* Party (Clickable to filter) */}
                      <td className="py-2.5 px-1.5 max-w-[140px]">
                        <button
                          type="button"
                          onClick={() =>
                            setPartyFilter((prev) =>
                              prev === row.partyName ? '' : row.partyName
                            )
                          }
                          title={`Filter ledger by ${row.partyName}`}
                          className="font-semibold text-slate-900 hover:text-[#0D5C46] hover:underline text-left cursor-pointer leading-snug"
                        >
                          {row.partyName}
                        </button>
                      </td>

                      {/* Linked Reference Tags */}
                      <td className="py-2.5 px-1.5">
                        {row.referenceTags && row.referenceTags.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1">
                            {row.referenceTags.map((tag, idx) => (
                              <span
                                key={`${tag.label}-${tag.value}-${idx}`}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold whitespace-nowrap ${
                                  tag.label === 'PO'
                                    ? 'bg-amber-50/80 text-amber-800 border-amber-200'
                                    : tag.label === 'GRN'
                                    ? 'bg-sky-50/80 text-sky-800 border-sky-200'
                                    : tag.label === 'SO' || tag.label === 'INV'
                                    ? 'bg-emerald-50/80 text-[#0D5C46] border-emerald-200'
                                    : tag.label === 'DN'
                                    ? 'bg-rose-50/80 text-rose-700 border-rose-200'
                                    : 'bg-slate-100 text-slate-700 border-slate-200'
                                }`}
                              >
                                <span className="opacity-70">{tag.label}:</span>
                                <span>{tag.value}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="font-mono text-[11px] text-slate-600">
                            {row.sourceRef}
                          </span>
                        )}
                      </td>

                      {/* GST */}
                      <td className="py-2.5 px-1.5 text-right whitespace-nowrap">
                        <div className="font-mono text-[11px] text-slate-700 tabular-nums">
                          {formatINR(row.gstAmount)}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {row.gstPercent}%
                        </div>
                      </td>

                      {/* Total Amount */}
                      <td className="py-2.5 px-1.5 text-right font-mono text-[11px] font-bold text-slate-900 whitespace-nowrap tabular-nums">
                        {formatINR(row.totalAmount)}
                      </td>

                      {/* Paid / Received / Settled */}
                      <td className="py-2.5 px-1.5 text-right font-mono text-[11px] font-semibold text-[#166534] whitespace-nowrap tabular-nums">
                        {formatINR(row.paidAmount)}
                      </td>

                      {/* Balance Due */}
                      <td
                        className={`py-2.5 px-1.5 text-right font-mono text-[11px] font-bold whitespace-nowrap tabular-nums ${
                          row.balanceDue > 0 ? 'text-amber-700' : 'text-slate-400'
                        }`}
                      >
                        {formatINR(row.balanceDue)}
                      </td>

                      {/* Status */}
                      <td className="py-2.5 px-1.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold border ${
                            row.status === 'Paid'
                              ? 'bg-emerald-50 text-[#166534] border-emerald-200'
                              : row.status === 'Partial Paid'
                              ? 'bg-blue-50 text-blue-700 border-blue-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>

                      {/* Action */}
                      <td className="py-2.5 pl-1.5 pr-3 text-right whitespace-nowrap">
                        {isPaid || !canAddPayment ? (
                          <button
                            type="button"
                            onClick={() => setDetailsRow(row)}
                            aria-label={`View Details for ${row.docNumber}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer shadow-2xs"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Details</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openRecordModal(row.entryType, row)}
                            aria-label={`${
                              isVendor
                                ? 'Record Payment'
                                : isDebitNote
                                ? 'Record Settlement'
                                : 'Record Receipt'
                            } for ${row.docNumber}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#0D5C46] hover:bg-[#094635] text-white cursor-pointer shadow-2xs transition-colors"
                          >
                            <span>
                              {isVendor ? 'Pay' : isDebitNote ? 'Settle' : 'Receive'}
                            </span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 px-6 text-center text-xs text-slate-500 space-y-2">
            <div className="font-semibold text-slate-700">
              No payment ledger entries match your current filters.
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D5C46] hover:underline cursor-pointer"
              >
                Reset all filters
              </button>
            )}
          </div>
        )}

        {/* Table Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div>
            Showing <span className="font-semibold text-slate-800">{filteredRows.length}</span> of{' '}
            <span className="font-semibold text-slate-800">
              {activeTab === 'vendor'
                ? summaries.vendor.totalDocs
                : activeTab === 'sales'
                ? summaries.sales.totalDocs
                : activeTab === 'debit-notes'
                ? summaries.debitNotes.totalDocs
                : summaries.both.totalEntries}
            </span>{' '}
            ledger entries
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-xs font-semibold text-[#0D5C46] hover:underline cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      </section>

      {/* RECORD PAYMENT / RECEIPT MODAL */}
      <RecordPaymentModal
        isOpen={recordModalOpen}
        onClose={() => {
          setRecordModalOpen(false);
          setRecordModalRow(null);
        }}
        initialEntryType={recordModalType}
        initialRow={recordModalRow}
        allRows={allLedgerRows}
        partyList={partyList}
        onSubmit={onRecordTransaction}
      />

      {/* VIEW VOUCHER / TRANSACTION HISTORY MODAL */}
      <PaymentVoucherDetailsModal
        row={detailsRow}
        activeCompany={activeCompany}
        canRecordMore={canAddPayment}
        canDownloadPdf={canDownloadPayment}
        canPrint={canPrintPayment}
        onClose={() => setDetailsRow(null)}
        onRecordMore={(row) => openRecordModal(row.entryType, row)}
      />
    </div>
  );
};
