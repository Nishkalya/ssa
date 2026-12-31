import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart2,
  Boxes,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  Download,
  Filter,
  History,
  IndianRupee,
  Maximize2,
  Receipt,
  RefreshCw,
  Scale,
  Search,
  X,
} from 'lucide-react';
import { ItemRecord } from '../types/itemManagement';
import { PartyRecord } from '../types/partyManagement';
import { PaymentTransaction } from '../types/payment';
import { PurchaseOrder } from '../types/purchaseOrders';
import { SaleOrder, WarehouseStockMap } from '../types/saleOrders';
import { ManualStockMovement } from '../types/inventory';
import { MarketingStockIssue } from '../types/marketingSales';
import type { GRNRecord, VendorBillRecord } from './PurchaseReceivingView';
import { SearchablePicker } from './SearchablePicker';
import {
  AgingBucket,
  ReportAuditTrailDossier,
  ReportCardId,
  ReportDateRange,
  ReportGlobalFilters,
  StockHealth,
  TallyVendorLedgerSummary,
} from '../types/reports';
import {
  buildExecutiveSummaryReport,
  buildInventoryValuationReport,
  buildPaymentsAgingReport,
  buildProcurementGrnReport,
  buildReportHubMetrics,
  buildSalesInvoicesReport,
  buildVendorLedgerTallyReport,
  collectAllReportParties,
  formatIndianINR,
  formatIndianNumber,
  formatTallyBalance,
  generateReportCsv,
} from '../utils/reports';
import {
  buildInventoryItemAuditTrail,
  buildPaymentAuditTrail,
  buildProcurementAuditTrail,
  buildSalesInvoiceAuditTrail,
  buildVendorAccountAuditTrail,
  buildVendorVoucherAuditTrail,
} from '../utils/reportAuditTrail';
import { ReportAuditTrailModal } from './ReportAuditTrailModal';
import { PermanentLifecycleAuditRecord } from '../types/permanentLifecycleAudit';
import { DeletionAuditLogRecord } from '../types/deletionAudit';
import { buildUnifiedAuditTrail } from '../utils/auditTrail';
import { AuditTrailWorkspace } from './AuditTrailWorkspace';
import { ERPUser } from '../types/erp';
import { hasPermission } from '../utils/permissions';

export interface ReportViewProps {
  purchaseOrders: PurchaseOrder[];
  grnRecords: GRNRecord[];
  vendorBills: VendorBillRecord[];
  saleOrders: SaleOrder[];
  itemsList: ItemRecord[];
  partyList: PartyRecord[];
  warehouseStock: WarehouseStockMap;
  paymentTransactions: PaymentTransaction[];
  manualStockMovements?: ManualStockMovement[];
  marketingStockIssues?: MarketingStockIssue[];
  auditLifecycleLogs?: PermanentLifecycleAuditRecord[];
  deletionAuditLogs?: DeletionAuditLogRecord[];
  currentUser?: ERPUser;
  onRefreshData: () => Promise<void> | void;
  onNotify?: (type: 'success' | 'warning' | 'info', message: string) => void;
}

const DATE_RANGE_OPTIONS: Array<{ value: ReportDateRange; label: string }> = [
  { value: 'all', label: 'All Periods' },
  { value: 'this-month', label: 'This Month' },
  { value: 'last-30-days', label: 'Last 30 Days' },
  { value: 'last-90-days', label: 'Last 90 Days' },
  { value: 'this-fy', label: 'This FY (Apr–Mar)' },
];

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

export const ReportView: React.FC<ReportViewProps> = ({
  purchaseOrders,
  grnRecords,
  vendorBills,
  saleOrders,
  itemsList,
  partyList,
  warehouseStock,
  paymentTransactions,
  manualStockMovements = [],
  marketingStockIssues = [],
  auditLifecycleLogs = [],
  deletionAuditLogs = [],
  currentUser,
  onRefreshData,
  onNotify,
}) => {
  const canDownloadCsv = currentUser
    ? hasPermission(currentUser, 'report.analytics.download')
    : true;

  // Active workspace ('null' = Report Hub)
  const [activeReport, setActiveReport] = useState<ReportCardId | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Global Hub Filter Bar state
  const [globalFilters, setGlobalFilters] = useState<ReportGlobalFilters>({
    search: '',
    dateRange: 'all',
    party: 'ALL',
  });

  // Per-workspace multi-parameter header filter states
  const [execHealthFilter, setExecHealthFilter] = useState<string>('ALL');

  const [procStatusFilter, setProcStatusFilter] = useState<string>('ALL');
  const [procVendorFilter, setProcVendorFilter] = useState<string>('ALL');
  const [procFulfillmentFilter, setProcFulfillmentFilter] = useState<string>('ALL');

  const [salesTypeFilter, setSalesTypeFilter] = useState<string>('ALL');
  const [salesPaymentFilter, setSalesPaymentFilter] = useState<string>('ALL');
  const [salesCustomerFilter, setSalesCustomerFilter] = useState<string>('ALL');

  const [invCategoryFilter, setInvCategoryFilter] = useState<string>('ALL');
  const [invUomFilter, setInvUomFilter] = useState<string>('ALL');
  const [invHealthFilter, setInvHealthFilter] = useState<'ALL' | StockHealth>('ALL');
  const [invStatusFilter, setInvStatusFilter] = useState<string>('ALL');

  const [payTypeFilter, setPayTypeFilter] = useState<string>('ALL');
  const [payStatusFilter, setPayStatusFilter] = useState<string>('ALL');
  const [payBucketFilter, setPayBucketFilter] = useState<'ALL' | AgingBucket>('ALL');

  // Vendor Ledger (Tally) 3-level drill-down state
  const [selectedVendorKey, setSelectedVendorKey] = useState<string | null>(null);
  const [selectedMonthKey, setSelectedMonthKey] = useState<string | 'ALL_VOUCHERS' | null>(null);
  const [tallyVchTypeFilter, setTallyVchTypeFilter] = useState<'ALL' | 'Purchase' | 'Payment'>('ALL');
  const [tallyBalanceFilter, setTallyBalanceFilter] = useState<'ALL' | 'OPEN_CR' | 'SETTLED'>('ALL');
  const [activeDossier, setActiveDossier] = useState<ReportAuditTrailDossier | null>(null);

  const dataset = useMemo(
    () => ({
      purchaseOrders,
      grnRecords,
      vendorBills,
      saleOrders,
      itemsList,
      partyList,
      warehouseStock,
      paymentTransactions,
      manualStockMovements,
      marketingStockIssues,
    }),
    [
      purchaseOrders,
      grnRecords,
      vendorBills,
      saleOrders,
      itemsList,
      partyList,
      warehouseStock,
      paymentTransactions,
      manualStockMovements,
      marketingStockIssues,
    ]
  );

  const allParties = useMemo(() => collectAllReportParties(dataset), [dataset]);

  const procurementRows = useMemo(
    () => buildProcurementGrnReport(dataset, globalFilters),
    [dataset, globalFilters]
  );
  const salesRows = useMemo(
    () => buildSalesInvoicesReport(dataset, globalFilters),
    [dataset, globalFilters]
  );
  const inventoryRows = useMemo(
    () => buildInventoryValuationReport(dataset, globalFilters),
    [dataset, globalFilters]
  );
  const paymentRows = useMemo(
    () => buildPaymentsAgingReport(dataset, globalFilters),
    [dataset, globalFilters]
  );
  const vendorLedgers = useMemo(
    () => buildVendorLedgerTallyReport(dataset, globalFilters),
    [dataset, globalFilters]
  );

  const executiveSummary = useMemo(
    () =>
      buildExecutiveSummaryReport(
        procurementRows,
        salesRows,
        inventoryRows,
        paymentRows,
        vendorLedgers
      ),
    [procurementRows, salesRows, inventoryRows, paymentRows, vendorLedgers]
  );

  const hubMetrics = useMemo(
    () =>
      buildReportHubMetrics(
        executiveSummary,
        procurementRows,
        salesRows,
        inventoryRows,
        paymentRows,
        vendorLedgers
      ),
    [
      executiveSummary,
      procurementRows,
      salesRows,
      inventoryRows,
      paymentRows,
      vendorLedgers,
    ]
  );

  const unifiedAuditEntries = useMemo(
    () => buildUnifiedAuditTrail(auditLifecycleLogs, deletionAuditLogs),
    [auditLifecycleLogs, deletionAuditLogs]
  );

  const auditDeletedOrReversedCount = useMemo(
    () =>
      unifiedAuditEntries.filter(
        (e) => e.actionCategory === 'Deleted' || e.actionCategory === 'Cascade Reversed'
      ).length,
    [unifiedAuditEntries]
  );

  // Filtered workspace views
  const filteredExecAreas = useMemo(() => {
    if (execHealthFilter === 'ALL') return executiveSummary.areas;
    return executiveSummary.areas.filter((a) => a.healthStatus === execHealthFilter);
  }, [executiveSummary.areas, execHealthFilter]);

  const filteredProcurement = useMemo(() => {
    return procurementRows.filter((r) => {
      if (procStatusFilter !== 'ALL' && r.status !== procStatusFilter) return false;
      if (procVendorFilter !== 'ALL' && r.vendorName !== procVendorFilter) return false;
      if (procFulfillmentFilter === 'FULL' && r.fulfillmentPct < 100) return false;
      if (procFulfillmentFilter === 'PENDING' && r.fulfillmentPct >= 100) return false;
      if (procFulfillmentFilter === 'DISCREPANCY' && !r.hasDiscrepancy) return false;
      return true;
    });
  }, [procurementRows, procStatusFilter, procVendorFilter, procFulfillmentFilter]);

  const filteredSales = useMemo(() => {
    return salesRows.filter((r) => {
      if (salesTypeFilter !== 'ALL' && r.orderType !== salesTypeFilter) return false;
      if (salesPaymentFilter !== 'ALL' && r.paymentStatus !== salesPaymentFilter) return false;
      if (salesCustomerFilter !== 'ALL' && r.customerName !== salesCustomerFilter) return false;
      return true;
    });
  }, [salesRows, salesTypeFilter, salesPaymentFilter, salesCustomerFilter]);

  const filteredInventory = useMemo(() => {
    return inventoryRows.filter((r) => {
      if (invCategoryFilter !== 'ALL' && r.category !== invCategoryFilter) return false;
      if (invUomFilter !== 'ALL' && r.uom !== invUomFilter) return false;
      if (invHealthFilter !== 'ALL' && r.health !== invHealthFilter) return false;
      if (invStatusFilter !== 'ALL' && r.status !== invStatusFilter) return false;
      return true;
    });
  }, [inventoryRows, invCategoryFilter, invUomFilter, invHealthFilter, invStatusFilter]);

  const filteredPayments = useMemo(() => {
    return paymentRows.filter((r) => {
      if (payTypeFilter !== 'ALL' && r.entryType !== payTypeFilter) return false;
      if (payStatusFilter !== 'ALL' && r.status !== payStatusFilter) return false;
      if (payBucketFilter !== 'ALL' && r.agingBucket !== payBucketFilter) return false;
      return true;
    });
  }, [paymentRows, payTypeFilter, payStatusFilter, payBucketFilter]);

  const filteredVendorLedgers = useMemo(() => {
    return vendorLedgers.filter((v) => {
      if (tallyBalanceFilter === 'OPEN_CR' && v.closingBalance <= 0.01) return false;
      if (tallyBalanceFilter === 'SETTLED' && Math.abs(v.closingBalance) > 0.01) return false;
      return true;
    });
  }, [vendorLedgers, tallyBalanceFilter]);

  const selectedVendorLedger: TallyVendorLedgerSummary | null = useMemo(() => {
    if (!selectedVendorKey) return null;
    return vendorLedgers.find((v) => v.vendorKey === selectedVendorKey) || null;
  }, [vendorLedgers, selectedVendorKey]);

  const activeVendorVouchers = useMemo(() => {
    if (!selectedVendorLedger) return [];
    return selectedVendorLedger.vouchers.filter((v) => {
      if (selectedMonthKey && selectedMonthKey !== 'ALL_VOUCHERS' && v.monthKey !== selectedMonthKey) {
        return false;
      }
      if (tallyVchTypeFilter !== 'ALL' && v.vchType !== tallyVchTypeFilter) {
        return false;
      }
      return true;
    });
  }, [selectedVendorLedger, selectedMonthKey, tallyVchTypeFilter]);

  // Distinct dropdown options for per-workspace multi-parameter filters
  const procStatuses = useMemo(
    () => Array.from(new Set(procurementRows.map((r) => r.status))).sort(),
    [procurementRows]
  );
  const procVendors = useMemo(
    () => Array.from(new Set(procurementRows.map((r) => r.vendorName))).sort(),
    [procurementRows]
  );
  const salesCustomers = useMemo(
    () => Array.from(new Set(salesRows.map((r) => r.customerName))).sort(),
    [salesRows]
  );
  const invCategories = useMemo(
    () => Array.from(new Set(inventoryRows.map((r) => r.category))).sort(),
    [inventoryRows]
  );
  const invUoms = useMemo(
    () => Array.from(new Set(inventoryRows.map((r) => r.uom))).sort(),
    [inventoryRows]
  );

  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefreshData();
      onNotify?.('success', 'Report metrics refreshed with latest ERP records.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDownloadCsv = () => {
    const stamp = new Date().toISOString().slice(0, 10);

    if (!activeReport || activeReport === 'executive-summary') {
      const csv = generateReportCsv(
        ['Operational Area', 'Records', 'Primary Metric', 'Amount (INR)', 'Details', 'Health'],
        filteredExecAreas.map((a) => [
          a.area,
          a.recordsCount,
          a.primaryMetricLabel,
          a.primaryMetricValue.toFixed(2),
          a.secondaryDetail,
          a.healthStatus,
        ])
      );
      triggerCsvDownload(`erp-executive-summary-${stamp}.csv`, csv);
      onNotify?.('success', 'Downloaded Executive Summary CSV report.');
      return;
    }

    if (activeReport === 'procurement-grn') {
      const csv = generateReportCsv(
        [
          'PO Number',
          'Date',
          'Vendor',
          'Status',
          'Ordered Units',
          'Received Units',
          'Fulfillment %',
          'Linked GRNs',
          'Bill Number',
          'Subtotal (INR)',
          'GST (INR)',
          'Grand Total (INR)',
        ],
        filteredProcurement.map((r) => [
          r.poNumber,
          r.purchaseDate,
          r.vendorName,
          r.status,
          r.orderedUnits,
          r.receivedUnits,
          `${r.fulfillmentPct}%`,
          r.linkedGrnNumbers.join(' | ') || 'None',
          r.billNumber,
          r.subtotal.toFixed(2),
          r.totalGst.toFixed(2),
          r.grandTotal.toFixed(2),
        ])
      );
      triggerCsvDownload(`procurement-grn-report-${stamp}.csv`, csv);
      onNotify?.('success', `Downloaded Procurement & GRN CSV (${filteredProcurement.length} rows).`);
      return;
    }

    if (activeReport === 'sales-invoices') {
      const csv = generateReportCsv(
        [
          'Invoice No',
          'SO Number',
          'Date',
          'Customer',
          'Order Type',
          'Dispatch Status',
          'Payment Status',
          'Taxable Subtotal (INR)',
          'GST (INR)',
          'Grand Total (INR)',
          'Received (INR)',
          'Balance Due (INR)',
        ],
        filteredSales.map((r) => [
          r.invoiceNumber,
          r.soNumber,
          r.orderDate,
          r.customerName,
          r.orderType,
          r.dispatchStatus,
          r.paymentStatus,
          r.subtotal.toFixed(2),
          r.gstAmount.toFixed(2),
          r.grandTotal.toFixed(2),
          r.receivedAmount.toFixed(2),
          r.balanceDue.toFixed(2),
        ])
      );
      triggerCsvDownload(`sales-invoices-report-${stamp}.csv`, csv);
      onNotify?.('success', `Downloaded Sales & Invoices CSV (${filteredSales.length} rows).`);
      return;
    }

    if (activeReport === 'inventory-valuation') {
      const csv = generateReportCsv(
        [
          'Item Code',
          'Item Name',
          'Size',
          'Group',
          'UoM',
          'On-Hand Qty',
          'Reorder Level',
          'Stock Health',
          'Unit Rate (INR)',
          'Stock Value (INR)',
          'Status',
        ],
        filteredInventory.map((r) => [
          r.itemCode,
          r.itemName,
          r.itemSize,
          r.category,
          r.uom,
          r.onHandQty,
          r.reorderLevel,
          r.health,
          r.unitRate.toFixed(2),
          r.stockValue.toFixed(2),
          r.status,
        ])
      );
      triggerCsvDownload(`inventory-valuation-report-${stamp}.csv`, csv);
      onNotify?.('success', `Downloaded Inventory & Valuation CSV (${filteredInventory.length} items).`);
      return;
    }

    if (activeReport === 'payments-aging') {
      const csv = generateReportCsv(
        [
          'Doc Number',
          'Date',
          'Party',
          'Ledger Type',
          'Source Ref',
          'Total (INR)',
          'Settled (INR)',
          'Balance Due (INR)',
          'Age (Days)',
          'Aging Bucket',
          'Status',
        ],
        filteredPayments.map((r) => [
          r.docNumber,
          r.date,
          r.partyName,
          r.entryType,
          r.sourceRef,
          r.totalAmount.toFixed(2),
          r.paidAmount.toFixed(2),
          r.balanceDue.toFixed(2),
          r.ageDays,
          r.agingBucket,
          r.status,
        ])
      );
      triggerCsvDownload(`payments-aging-report-${stamp}.csv`, csv);
      onNotify?.('success', `Downloaded Payments & Aging CSV (${filteredPayments.length} records).`);
      return;
    }

    if (activeReport === 'vendor-ledger-tally') {
      if (selectedVendorLedger && selectedMonthKey) {
        const csv = generateReportCsv(
          [
            'Date',
            'Vendor',
            'Vch Type',
            'Vch Number',
            'Particulars',
            'Reference',
            'Debit (INR)',
            'Credit (INR)',
            'Running Balance (INR)',
            'Dr/Cr',
          ],
          activeVendorVouchers.map((v) => [
            v.date,
            v.vendorName,
            v.vchType,
            v.vchNumber,
            v.particulars,
            v.reference,
            v.debit.toFixed(2),
            v.credit.toFixed(2),
            Math.abs(v.runningBalance).toFixed(2),
            v.balanceSide,
          ])
        );
        const safeVendor = selectedVendorLedger.vendorName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        triggerCsvDownload(`vendor-ledger-${safeVendor}-${stamp}.csv`, csv);
        onNotify?.(
          'success',
          `Downloaded Tally ledger for ${selectedVendorLedger.vendorName} (${activeVendorVouchers.length} vouchers).`
        );
      } else {
        const csv = generateReportCsv(
          [
            'Vendor Name',
            'GSTIN',
            'Phone',
            'Bills Count',
            'Payments Count',
            'Total Credit / Billed (INR)',
            'Total Debit / Paid (INR)',
            'Closing Balance (INR)',
            'Dr/Cr',
            'Last Activity',
          ],
          filteredVendorLedgers.map((v) => [
            v.vendorName,
            v.gstNumber,
            v.phoneNumber,
            v.billCount,
            v.paymentCount,
            v.totalCredit.toFixed(2),
            v.totalDebit.toFixed(2),
            Math.abs(v.closingBalance).toFixed(2),
            v.balanceSide,
            v.lastActivityDate,
          ])
        );
        triggerCsvDownload(`vendor-ledgers-tally-${stamp}.csv`, csv);
        onNotify?.('success', `Downloaded Vendor Ledger Summary CSV (${filteredVendorLedgers.length} vendors).`);
      }
    }
  };

  const openReportWorkspace = (cardId: ReportCardId) => {
    setActiveReport(cardId);
    if (cardId !== 'vendor-ledger-tally') {
      setSelectedVendorKey(null);
      setSelectedMonthKey(null);
    }
  };

  const tallyHubDisplay = formatTallyBalance(hubMetrics.vendorLedger.netClosingBalance);

  // =========================================================================
  // REPORT HUB (6-Card Grid matching screenshot reference)
  // =========================================================================
  if (!activeReport) {
    const cards: Array<{
      id: ReportCardId;
      title: string;
      description: string;
      leftMetric: string;
      rightMeta: string;
      borderClass: string;
      iconBgClass: string;
      iconColorClass: string;
      icon: React.FC<{ className?: string }>;
    }> = [
      {
        id: 'executive-summary',
        title: 'Executive Summary',
        description: 'Cross-module operational snapshot, KPIs, and cashflow position',
        leftMetric: formatIndianINR(hubMetrics.executive.netCashflow, true),
        rightMeta: `${hubMetrics.executive.areasCount} operational area(s)`,
        borderClass: 'border-indigo-200/80 hover:border-indigo-300',
        iconBgClass: 'bg-indigo-50 border border-indigo-100',
        iconColorClass: 'text-indigo-700',
        icon: BarChart2,
      },
      {
        id: 'procurement-grn',
        title: 'Procurement & GRN',
        description: 'Purchase Order fulfillment, ordered vs received units, and linked GRNs',
        leftMetric: `${hubMetrics.procurement.poCount} PO(s)`,
        rightMeta: `${hubMetrics.procurement.grnLinkedCount} GRN(s) linked`,
        borderClass: 'border-emerald-200/80 hover:border-emerald-300',
        iconBgClass: 'bg-emerald-50 border border-emerald-100',
        iconColorClass: 'text-emerald-700',
        icon: ClipboardCheck,
      },
      {
        id: 'sales-invoices',
        title: 'Sales & Invoices',
        description: 'Sale orders, GST breakdown, invoice totals, and balance due',
        leftMetric: formatIndianINR(hubMetrics.sales.totalSalesValue),
        rightMeta: `${hubMetrics.sales.invoiceCount} invoice(s)`,
        borderClass: 'border-sky-200/80 hover:border-sky-300',
        iconBgClass: 'bg-sky-50 border border-sky-100',
        iconColorClass: 'text-sky-700',
        icon: Receipt,
      },
      {
        id: 'inventory-valuation',
        title: 'Inventory & Valuation',
        description: 'Warehouse on-hand stock, reorder health, unit rates, and stock value',
        leftMetric: formatIndianINR(hubMetrics.inventory.totalStockValue),
        rightMeta: `${hubMetrics.inventory.itemCount} item(s)`,
        borderClass: 'border-amber-200/90 hover:border-amber-300',
        iconBgClass: 'bg-amber-50 border border-amber-100',
        iconColorClass: 'text-amber-700',
        icon: Boxes,
      },
      {
        id: 'payments-aging',
        title: 'Payments & Aging',
        description: 'Combined customer receivables, vendor payables, and open balances',
        leftMetric: formatIndianINR(hubMetrics.payments.totalSettledOrOpen),
        rightMeta: `${hubMetrics.payments.recordCount} record(s)`,
        borderClass: 'border-violet-200/80 hover:border-violet-300',
        iconBgClass: 'bg-violet-50 border border-violet-100',
        iconColorClass: 'text-violet-700',
        icon: IndianRupee,
      },
      {
        id: 'vendor-ledger-tally',
        title: 'Vendor Ledger (Tally)',
        description: 'Tally-style vendor ledger with month-wise summary and invoice/voucher drill-down',
        leftMetric: tallyHubDisplay.formatted,
        rightMeta: `${hubMetrics.vendorLedger.vendorCount} vendor ledger(s)`,
        borderClass: 'border-rose-200/80 hover:border-rose-300',
        iconBgClass: 'bg-rose-50 border border-rose-100',
        iconColorClass: 'text-rose-700',
        icon: Scale,
      },
      {
        id: 'audit-trail',
        title: 'Audit Trail',
        description: 'Permanent, immutable history of creates, edits, approvals, deletions & cascade reversals',
        leftMetric: `${unifiedAuditEntries.length} event(s)`,
        rightMeta: `${auditDeletedOrReversedCount} deleted / reversed`,
        borderClass: 'border-slate-300/90 hover:border-slate-400',
        iconBgClass: 'bg-slate-100 border border-slate-200',
        iconColorClass: 'text-slate-800',
        icon: History,
      },
    ];

    const hasActiveGlobalFilter =
      globalFilters.search.trim() !== '' ||
      globalFilters.dateRange !== 'all' ||
      globalFilters.party !== 'ALL';

    return (
      <div className="space-y-5 max-w-[1400px] mx-auto">
        {/* Header Area matching screenshot */}
        <div className="space-y-3.5 pb-4 border-b border-slate-200/90">
          <div>
            <h1 className="text-2xl sm:text-[28px] font-bold text-slate-950 tracking-tight leading-tight">
              Report
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Select any report card below to open its full-screen workspace with multi-parameter header filtration and CSV export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-[13px] font-semibold text-slate-800 hover:bg-slate-50 active:bg-slate-100 transition-colors shadow-2xs disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-slate-700 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
            </button>

            {canDownloadCsv && (
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0e5633] hover:bg-[#0b472a] active:bg-[#083821] text-white text-xs sm:text-[13px] font-semibold transition-colors shadow-xs whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download CSV</span>
              </button>
            )}

            {hasActiveGlobalFilter && (
              <button
                type="button"
                onClick={() => setGlobalFilters({ search: '', dateRange: 'all', party: 'ALL' })}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear Filters</span>
              </button>
            )}
          </div>
        </div>

        {/* Global Parameter Search & Filter Bar */}
        <section
          aria-label="Global report filters"
          className="bg-white border border-slate-200/90 rounded-2xl p-3 sm:p-4 shadow-2xs"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Search input */}
            <div className="relative flex-1 md:max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Search across all report parameters"
                value={globalFilters.search}
                onChange={(e) =>
                  setGlobalFilters((prev) => ({ ...prev, search: e.target.value }))
                }
                placeholder="Search across all report parameters..."
                className="w-full pl-10 pr-8 py-2.5 text-xs sm:text-[13px] bg-white border border-slate-200 rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#115e38]"
              />
              {globalFilters.search && (
                <button
                  type="button"
                  onClick={() => setGlobalFilters((prev) => ({ ...prev, search: '' }))}
                  aria-label="Clear search query"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Two global parameter selectors on the right */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:flex md:items-center gap-2.5">
              <select
                aria-label="Filter by date period"
                value={globalFilters.dateRange}
                onChange={(e) =>
                  setGlobalFilters((prev) => ({
                    ...prev,
                    dateRange: e.target.value as ReportDateRange,
                  }))
                }
                className="w-full md:w-44 px-3 py-2.5 text-xs sm:text-[13px] font-medium text-slate-700 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-[#115e38] cursor-pointer"
              >
                {DATE_RANGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <SearchablePicker
                ariaLabel="Filter by party or vendor"
                value={globalFilters.party}
                onChange={(val) =>
                  setGlobalFilters((prev) => ({ ...prev, party: val || 'ALL' }))
                }
                options={[
                  { value: 'ALL', label: `All Parties (${allParties.length})` },
                  ...allParties.map((p) => ({ value: p, label: p, group: 'Party / Vendor' })),
                ]}
                searchPlaceholder="Search party or vendor..."
                headerLabel="Filter by Party / Vendor"
                size="sm"
                className="w-full md:w-56"
              />
            </div>
          </div>
        </section>

        {/* 2-Column 6-Card Report Grid */}
        <section
          aria-label="Available ERP reports"
          className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5"
        >
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => openReportWorkspace(card.id)}
                className={`group text-left bg-white rounded-2xl border ${card.borderClass} p-4 sm:p-5 transition-all duration-150 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#115e38] flex flex-col justify-between cursor-pointer`}
              >
                {/* Top row: Icon box + Full View chip */}
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${card.iconBgClass}`}
                    >
                      <Icon className={`w-[18px] h-[18px] ${card.iconColorClass}`} />
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100/90 text-[11px] font-semibold text-slate-600 group-hover:bg-slate-900 group-hover:text-white transition-colors whitespace-nowrap shrink-0">
                      <span>Full View</span>
                      <Maximize2 className="w-3 h-3" />
                    </span>
                  </div>

                  {/* Title & Subtitle */}
                  <div className="mt-4">
                    <h2 className="text-[15px] sm:text-base font-bold text-slate-900 tracking-tight group-hover:text-black">
                      {card.title}
                    </h2>
                    <p className="text-xs sm:text-[13px] text-slate-500 mt-1 leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                </div>

                {/* Bottom Divider & Monospace Metric Row */}
                <div className="mt-5 pt-3.5 border-t border-slate-100 flex items-center justify-between gap-3">
                  <span className="font-mono tabular-nums text-[13px] sm:text-sm font-bold text-slate-900 truncate">
                    {card.leftMetric}
                  </span>
                  <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0">
                    {card.rightMeta}
                  </span>
                </div>
              </button>
            );
          })}
        </section>
      </div>
    );
  }

  // =========================================================================
  // PERMANENT IMMUTABLE AUDIT TRAIL WORKSPACE
  // =========================================================================
  if (activeReport === 'audit-trail') {
    return (
      <AuditTrailWorkspace
        entries={unifiedAuditEntries}
        canDownloadCsv={canDownloadCsv}
        onBack={() => setActiveReport(null)}
        onRefresh={handleRefresh}
        onNotify={onNotify}
      />
    );
  }

  // =========================================================================
  // FULL-SCREEN WORKSPACE SHELL (Shared Header + Per-Report Body)
  // =========================================================================
  const workspaceMeta: Record<ReportCardId, { title: string; subtitle: string }> = {
    'executive-summary': {
      title: 'Executive Summary',
      subtitle: 'Cross-module operational snapshot, KPIs, and cashflow position',
    },
    'procurement-grn': {
      title: 'Procurement & GRN',
      subtitle: 'Purchase Order fulfillment, ordered vs received units, and linked GRNs',
    },
    'sales-invoices': {
      title: 'Sales & Invoices',
      subtitle: 'Sale orders, GST breakdown, invoice totals, and balance due',
    },
    'inventory-valuation': {
      title: 'Inventory & Valuation',
      subtitle: 'Warehouse on-hand stock, reorder health, unit rates, and stock value',
    },
    'payments-aging': {
      title: 'Payments & Aging',
      subtitle: 'Combined customer receivables, vendor payables, and open balances',
    },
    'vendor-ledger-tally': {
      title: 'Vendor Ledger (Tally)',
      subtitle: 'Tally-style vendor ledger with month-wise summary and invoice/voucher drill-down',
    },
    'audit-trail': {
      title: 'Audit Trail',
      subtitle: 'Permanent, append-only transaction history and preserved deleted snapshots',
    },
  };

  const currentMeta = workspaceMeta[activeReport];

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      {/* Workspace Top Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActiveReport(null);
                setSelectedVendorKey(null);
                setSelectedMonthKey(null);
                setActiveDossier(null);
              }}
              className="mt-0.5 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 shrink-0 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Reports</span>
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-950 tracking-tight truncate">
                {currentMeta.title}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">{currentMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            {canDownloadCsv && (
              <button
                type="button"
                onClick={handleDownloadCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0e5633] hover:bg-[#0b472a] text-white text-xs font-semibold shadow-xs whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* -------------------------------------------------------------------
          1. EXECUTIVE SUMMARY WORKSPACE
         ------------------------------------------------------------------- */}
      {activeReport === 'executive-summary' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500 font-medium">Net Cashflow</div>
              <div
                className={`mt-1.5 font-mono tabular-nums text-lg sm:text-xl font-bold ${
                  executiveSummary.netCashflow < 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatIndianINR(executiveSummary.netCashflow, true)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                In {formatIndianINR(executiveSummary.totalCollected)} · Out{' '}
                {formatIndianINR(executiveSummary.totalPaidOut)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500 font-medium">Sales Revenue</div>
              <div className="mt-1.5 font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900">
                {formatIndianINR(executiveSummary.totalSalesValue)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Receivable {formatIndianINR(executiveSummary.totalReceivables)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500 font-medium">Procurement Value</div>
              <div className="mt-1.5 font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900">
                {formatIndianINR(executiveSummary.totalProcurementValue)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Payable {formatIndianINR(executiveSummary.totalPayables)}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500 font-medium">Inventory Valuation</div>
              <div className="mt-1.5 font-mono tabular-nums text-lg sm:text-xl font-bold text-slate-900">
                {formatIndianINR(executiveSummary.totalInventoryValue)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                {inventoryRows.length} catalog item(s)
              </div>
            </div>
          </div>

          {/* Multi-Parameter Header Filtration */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Filter className="w-3.5 h-3.5 text-slate-400" />
                <span>Operational Areas ({filteredExecAreas.length})</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter executive period"
                  value={globalFilters.dateRange}
                  onChange={(e) =>
                    setGlobalFilters((p) => ({ ...p, dateRange: e.target.value as ReportDateRange }))
                  }
                  className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                >
                  {DATE_RANGE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter area health"
                  value={execHealthFilter}
                  onChange={(e) => setExecHealthFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Healthy">Healthy</option>
                  <option value="Attention">Attention</option>
                  <option value="Idle">Idle</option>
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Operational Area</th>
                    <th className="py-2.5 px-4 text-right">Records</th>
                    <th className="py-2.5 px-4">Primary Metric</th>
                    <th className="py-2.5 px-4 text-right">Value</th>
                    <th className="py-2.5 px-4">Snapshot</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                    <th className="py-2.5 px-4 text-right">Explore</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs sm:text-[13px]">
                  {filteredExecAreas.map((row) => {
                    const targetMap: Record<string, ReportCardId> = {
                      'area-procurement': 'procurement-grn',
                      'area-sales': 'sales-invoices',
                      'area-inventory': 'inventory-valuation',
                      'area-payments': 'payments-aging',
                      'area-vendor-ledger': 'vendor-ledger-tally',
                    };
                    const targetCard = targetMap[row.id];
                    return (
                      <tr
                        key={row.id}
                        onClick={() => targetCard && openReportWorkspace(targetCard)}
                        className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold text-slate-900">{row.area}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {row.recordsCount}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{row.primaryMetricLabel}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatIndianINR(row.primaryMetricValue)}
                        </td>
                        <td className="py-3 px-4 text-slate-500">{row.secondaryDetail}</td>
                        <td className="py-3 px-4 text-right font-medium">
                          <span
                            className={
                              row.healthStatus === 'Healthy'
                                ? 'text-emerald-700'
                                : row.healthStatus === 'Attention'
                                  ? 'text-amber-700'
                                  : 'text-slate-400'
                            }
                          >
                            {row.healthStatus}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {targetCard && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openReportWorkspace(targetCard);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors cursor-pointer"
                            >
                              <span>Open</span>
                              <ChevronRight className="w-3 h-3" />
                            </button>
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

      {/* -------------------------------------------------------------------
          2. PROCUREMENT & GRN WORKSPACE
         ------------------------------------------------------------------- */}
      {activeReport === 'procurement-grn' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Purchase Orders</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                {filteredProcurement.length}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {filteredProcurement.reduce((s, r) => s + r.linkedGrnCount, 0)} linked GRN(s)
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Ordered Units</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                {formatIndianNumber(
                  filteredProcurement.reduce((s, r) => s + r.orderedUnits, 0),
                  0
                )}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Received Units</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-700">
                {formatIndianNumber(
                  filteredProcurement.reduce((s, r) => s + r.receivedUnits, 0),
                  0
                )}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Total PO Value</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                {formatIndianINR(
                  filteredProcurement.reduce((s, r) => s + r.grandTotal, 0)
                )}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {/* Multi-Parameter Header Filtration */}
            <div className="p-3.5 sm:p-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search procurement report"
                  value={globalFilters.search}
                  onChange={(e) => setGlobalFilters((p) => ({ ...p, search: e.target.value }))}
                  placeholder="Search PO, vendor, GRN, bill..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <SearchablePicker
                ariaLabel="Filter by vendor"
                value={procVendorFilter}
                onChange={(val) => setProcVendorFilter(val || 'ALL')}
                options={[
                  { value: 'ALL', label: 'All Vendors' },
                  ...procVendors.map((v) => ({ value: v, label: v, group: 'Vendor' })),
                ]}
                searchPlaceholder="Search vendor..."
                headerLabel="Filter by Vendor"
                size="sm"
                className="min-w-[170px]"
              />
              <select
                aria-label="Filter by PO status"
                value={procStatusFilter}
                onChange={(e) => setProcStatusFilter(e.target.value)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                {procStatuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by fulfillment"
                value={procFulfillmentFilter}
                onChange={(e) => setProcFulfillmentFilter(e.target.value)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Fulfillment</option>
                <option value="FULL">Fully Received (100%)</option>
                <option value="PENDING">Pending / Partial</option>
                <option value="DISCREPANCY">Has Variance</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[860px]">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">PO Number</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Vendor</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Ordered</th>
                    <th className="py-2.5 px-4 text-right">Received</th>
                    <th className="py-2.5 px-4 text-right">Fulfill %</th>
                    <th className="py-2.5 px-4">Linked GRN / Bill</th>
                    <th className="py-2.5 px-4 text-right">Grand Total</th>
                    <th className="py-2.5 px-4 text-right">Audit Trail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredProcurement.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-slate-400">
                        No Purchase Orders match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredProcurement.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setActiveDossier(buildProcurementAuditTrail(row.id, dataset))}
                        className="hover:bg-emerald-50/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                          {row.poNumber}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{row.purchaseDate}</td>
                        <td className="py-3 px-4 font-medium text-slate-800">{row.vendorName}</td>
                        <td className="py-3 px-4 text-slate-600">{row.status}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {row.orderedUnits}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-emerald-700">
                          {row.receivedUnits}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {row.fulfillmentPct}%
                        </td>
                        <td className="py-3 px-4 text-slate-600 font-mono text-[11px]">
                          {row.linkedGrnNumbers.join(', ') || '—'}
                          {row.billNumber !== '—' ? ` · ${row.billNumber}` : ''}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatIndianINR(row.grandTotal)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveDossier(buildProcurementAuditTrail(row.id, dataset));
                            }}
                            aria-label={`View audit trail for ${row.poNumber}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-[#0e5633] hover:text-white hover:border-[#0e5633] transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            <span>Audit Trail</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------------
          3. SALES & INVOICES WORKSPACE
         ------------------------------------------------------------------- */}
      {activeReport === 'sales-invoices' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Total Invoices</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                {filteredSales.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Gross Invoiced</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                {formatIndianINR(filteredSales.reduce((s, r) => s + r.grandTotal, 0))}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                GST {formatIndianINR(filteredSales.reduce((s, r) => s + r.gstAmount, 0))}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Received</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-700">
                {formatIndianINR(filteredSales.reduce((s, r) => s + r.receivedAmount, 0))}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Balance Due</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-rose-700">
                {formatIndianINR(filteredSales.reduce((s, r) => s + r.balanceDue, 0))}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search sales invoices"
                  value={globalFilters.search}
                  onChange={(e) => setGlobalFilters((p) => ({ ...p, search: e.target.value }))}
                  placeholder="Search invoice, SO number, customer..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <SearchablePicker
                ariaLabel="Filter by customer"
                value={salesCustomerFilter}
                onChange={(val) => setSalesCustomerFilter(val || 'ALL')}
                options={[
                  { value: 'ALL', label: 'All Customers' },
                  ...salesCustomers.map((c) => ({ value: c, label: c, group: 'Customer' })),
                ]}
                searchPlaceholder="Search customer..."
                headerLabel="Filter by Customer"
                size="sm"
                className="min-w-[170px]"
              />
              <select
                aria-label="Filter by order type"
                value={salesTypeFilter}
                onChange={(e) => setSalesTypeFilter(e.target.value)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Types</option>
                <option value="Direct">Direct</option>
                <option value="Party-to-Party">Party-to-Party</option>
              </select>
              <select
                aria-label="Filter by payment status"
                value={salesPaymentFilter}
                onChange={(e) => setSalesPaymentFilter(e.target.value)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Payment Statuses</option>
                <option value="Paid">Paid</option>
                <option value="Partial Paid">Partial Paid</option>
                <option value="Unpaid">Unpaid</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Invoice / SO</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4 text-right">Taxable</th>
                    <th className="py-2.5 px-4 text-right">GST</th>
                    <th className="py-2.5 px-4 text-right">Grand Total</th>
                    <th className="py-2.5 px-4 text-right">Balance Due</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                    <th className="py-2.5 px-4 text-right">Audit Trail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-slate-400">
                        No Sale Order invoices match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredSales.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setActiveDossier(buildSalesInvoiceAuditTrail(row.id, dataset))}
                        className="hover:bg-sky-50/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                          {row.invoiceNumber}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{row.orderDate}</td>
                        <td className="py-3 px-4 font-medium text-slate-800">{row.customerName}</td>
                        <td className="py-3 px-4 text-slate-600">{row.orderType}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatIndianINR(row.subtotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                          {formatIndianINR(row.gstAmount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatIndianINR(row.grandTotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-rose-700">
                          {formatIndianINR(row.balanceDue)}
                        </td>
                        <td className="py-3 px-4 text-right font-medium text-slate-700">
                          {row.paymentStatus}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveDossier(buildSalesInvoiceAuditTrail(row.id, dataset));
                            }}
                            aria-label={`View audit trail for ${row.invoiceNumber}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-[#0e5633] hover:text-white hover:border-[#0e5633] transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            <span>Audit Trail</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------------
          4. INVENTORY & VALUATION WORKSPACE
         ------------------------------------------------------------------- */}
      {activeReport === 'inventory-valuation' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Catalog SKUs</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                {filteredInventory.length}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {filteredInventory.filter((i) => i.status === 'Active').length} active
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">On-Hand Units</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                {formatIndianNumber(
                  filteredInventory.reduce((s, r) => s + r.onHandQty, 0),
                  0
                )}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Reorder / Out Alerts</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-amber-700">
                {filteredInventory.filter((r) => r.health !== 'Healthy').length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Total Stock Value</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-700">
                {formatIndianINR(filteredInventory.reduce((s, r) => s + r.stockValue, 0))}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            {/* Multi-Parameter Header Filtration */}
            <div className="p-3.5 sm:p-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search inventory items"
                  value={globalFilters.search}
                  onChange={(e) => setGlobalFilters((p) => ({ ...p, search: e.target.value }))}
                  placeholder="Search SKU code, item name, group..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <SearchablePicker
                ariaLabel="Filter by group"
                value={invCategoryFilter}
                onChange={(val) => setInvCategoryFilter(val || 'ALL')}
                options={[
                  { value: 'ALL', label: 'All Groups' },
                  ...invCategories.map((c) => ({ value: c, label: c, group: 'Item Group' })),
                ]}
                searchPlaceholder="Search group..."
                headerLabel="Filter by Group"
                size="sm"
                className="min-w-[155px]"
              />
              <SearchablePicker
                ariaLabel="Filter by unit of measure"
                value={invUomFilter}
                onChange={(val) => setInvUomFilter(val || 'ALL')}
                options={[
                  { value: 'ALL', label: 'All UoMs' },
                  ...invUoms.map((u) => ({ value: u, label: u, group: 'UoM' })),
                ]}
                searchPlaceholder="Search UoM..."
                headerLabel="Filter by UoM"
                size="sm"
                className="min-w-[130px]"
              />
              <select
                aria-label="Filter by stock health"
                value={invHealthFilter}
                onChange={(e) => setInvHealthFilter(e.target.value as 'ALL' | StockHealth)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Health</option>
                <option value="Healthy">Healthy</option>
                <option value="Low Stock">Low Stock</option>
                <option value="Out of Stock">Out of Stock</option>
              </select>
              <select
                aria-label="Filter by item status"
                value={invStatusFilter}
                onChange={(e) => setInvStatusFilter(e.target.value)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[860px]">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Item Code</th>
                    <th className="py-2.5 px-4">Item Name &amp; Size</th>
                    <th className="py-2.5 px-4">Group</th>
                    <th className="py-2.5 px-4">UoM</th>
                    <th className="py-2.5 px-4 text-right">On-Hand</th>
                    <th className="py-2.5 px-4">Reorder Health</th>
                    <th className="py-2.5 px-4 text-right">Unit Rate</th>
                    <th className="py-2.5 px-4 text-right">Stock Value</th>
                    <th className="py-2.5 px-4 text-right">Item Kundali</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredInventory.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 text-center text-slate-400">
                        No inventory items match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredInventory.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() => setActiveDossier(buildInventoryItemAuditTrail(row.id, dataset))}
                        className="hover:bg-amber-50/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                          {row.itemCode}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900">{row.itemName}</div>
                          <div className="text-[11px] text-slate-400">{row.itemSize}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">{row.category}</td>
                        <td className="py-3 px-4 font-mono text-slate-600">{row.uom}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {row.onHandQty}
                        </td>
                        <td className="py-3 px-4 font-medium">
                          <span
                            className={
                              row.health === 'Healthy'
                                ? 'text-emerald-700'
                                : row.health === 'Low Stock'
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                            }
                          >
                            {row.health}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                          {formatIndianINR(row.unitRate)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatIndianINR(row.stockValue)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveDossier(buildInventoryItemAuditTrail(row.id, dataset));
                            }}
                            aria-label={`View full audit trail for ${row.itemCode}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-[#0e5633] hover:text-white hover:border-[#0e5633] transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            <span>Audit Trail</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------------
          5. PAYMENTS & AGING WORKSPACE
         ------------------------------------------------------------------- */}
      {activeReport === 'payments-aging' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Ledger Records</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                {filteredPayments.length}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Total Settled</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-700">
                {formatIndianINR(filteredPayments.reduce((s, r) => s + r.paidAmount, 0))}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Total Open Balance</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-rose-700">
                {formatIndianINR(filteredPayments.reduce((s, r) => s + r.balanceDue, 0))}
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-4">
              <div className="text-xs text-slate-500">Overdue 30+ Days</div>
              <div className="mt-1 font-mono tabular-nums text-xl font-bold text-amber-700">
                {formatIndianINR(
                  filteredPayments
                    .filter((r) => r.ageDays > 30 && r.balanceDue > 0.01)
                    .reduce((s, r) => s + r.balanceDue, 0)
                )}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-3.5 sm:p-4 border-b border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search payment aging records"
                  value={globalFilters.search}
                  onChange={(e) => setGlobalFilters((p) => ({ ...p, search: e.target.value }))}
                  placeholder="Search doc number, party, source ref..."
                  className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                />
              </div>
              <select
                aria-label="Filter by ledger type"
                value={payTypeFilter}
                onChange={(e) => setPayTypeFilter(e.target.value)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Types</option>
                <option value="Vendor">Vendor Payable</option>
                <option value="Sale Order">Customer Receivable</option>
              </select>
              <select
                aria-label="Filter by payment status"
                value={payStatusFilter}
                onChange={(e) => setPayStatusFilter(e.target.value)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Statuses</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Partial Paid">Partial Paid</option>
                <option value="Paid">Paid</option>
              </select>
              <select
                aria-label="Filter by aging bucket"
                value={payBucketFilter}
                onChange={(e) => setPayBucketFilter(e.target.value as 'ALL' | AgingBucket)}
                className="px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
              >
                <option value="ALL">All Aging Buckets</option>
                <option value="0-30 Days">0–30 Days</option>
                <option value="31-60 Days">31–60 Days</option>
                <option value="61-90 Days">61–90 Days</option>
                <option value="90+ Days">90+ Days</option>
                <option value="Settled">Settled</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Doc Number &amp; Source</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4">Party</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4 text-right">Settled</th>
                    <th className="py-2.5 px-4 text-right">Balance Due</th>
                    <th className="py-2.5 px-4 text-right">Aging</th>
                    <th className="py-2.5 px-4 text-right">Status</th>
                    <th className="py-2.5 px-4 text-right">Origin Trail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredPayments.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-slate-400">
                        No payment records match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredPayments.map((row) => (
                      <tr
                        key={row.id}
                        onClick={() =>
                          setActiveDossier(buildPaymentAuditTrail(row.id, row.entryType, dataset))
                        }
                        className="hover:bg-violet-50/40 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-slate-900">
                            {row.docNumber}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono truncate max-w-[200px]">
                            {row.sourceRef}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">{row.date}</td>
                        <td className="py-3 px-4 font-medium text-slate-800">{row.partyName}</td>
                        <td className="py-3 px-4 text-slate-600">{row.entryType}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatIndianINR(row.totalAmount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {formatIndianINR(row.paidAmount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-rose-700">
                          {formatIndianINR(row.balanceDue)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                          {row.agingBucket === 'Settled'
                            ? 'Settled'
                            : `${row.ageDays}d · ${row.agingBucket}`}
                        </td>
                        <td className="py-3 px-4 text-right font-medium text-slate-700">
                          {row.status}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveDossier(
                                buildPaymentAuditTrail(row.id, row.entryType, dataset)
                              );
                            }}
                            aria-label={`View origin and audit trail for ${row.docNumber}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-[#0e5633] hover:text-white hover:border-[#0e5633] transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            <span>Audit Trail</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* -------------------------------------------------------------------
          6. VENDOR LEDGER (TALLY) — 3-LEVEL DRILL-DOWN WORKSPACE
         ------------------------------------------------------------------- */}
      {activeReport === 'vendor-ledger-tally' && (
        <div className="space-y-4">
          {/* Tally Breadcrumb Trail */}
          <nav
            aria-label="Vendor ledger drill-down breadcrumb"
            className="flex flex-wrap items-center gap-1.5 text-xs bg-white border border-slate-200 rounded-xl px-3.5 py-2.5"
          >
            <button
              type="button"
              onClick={() => {
                setSelectedVendorKey(null);
                setSelectedMonthKey(null);
              }}
              className={`font-semibold cursor-pointer ${
                !selectedVendorLedger
                  ? 'text-[#115e38]'
                  : 'text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline'
              }`}
            >
              All Vendor Ledgers ({filteredVendorLedgers.length})
            </button>

            {selectedVendorLedger && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                <button
                  type="button"
                  onClick={() => setSelectedMonthKey(null)}
                  className={`font-semibold cursor-pointer ${
                    !selectedMonthKey
                      ? 'text-[#115e38]'
                      : 'text-slate-600 hover:text-slate-900 underline-offset-2 hover:underline'
                  }`}
                >
                  {selectedVendorLedger.vendorName} (Monthly Summary)
                </button>
              </>
            )}

            {selectedVendorLedger && selectedMonthKey && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-semibold text-[#115e38]">
                  {selectedMonthKey === 'ALL_VOUCHERS'
                    ? 'All Vouchers'
                    : selectedVendorLedger.months.find((m) => m.monthKey === selectedMonthKey)
                        ?.monthLabel || selectedMonthKey}
                </span>
              </>
            )}
          </nav>

          {/* LEVEL 1: ALL VENDOR LEDGERS DIRECTORY */}
          {!selectedVendorLedger && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Vendor Ledgers</div>
                  <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                    {filteredVendorLedgers.length}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Total Credit (Bills)</div>
                  <div className="mt-1 font-mono tabular-nums text-xl font-bold text-slate-900">
                    {formatIndianINR(
                      filteredVendorLedgers.reduce((s, v) => s + v.totalCredit, 0)
                    )}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Total Debit (Paid)</div>
                  <div className="mt-1 font-mono tabular-nums text-xl font-bold text-emerald-700">
                    {formatIndianINR(
                      filteredVendorLedgers.reduce((s, v) => s + v.totalDebit, 0)
                    )}
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">Net Closing Balance</div>
                  <div className="mt-1 font-mono tabular-nums text-xl font-bold text-rose-700">
                    {
                      formatTallyBalance(
                        filteredVendorLedgers.reduce((s, v) => s + v.closingBalance, 0)
                      ).formatted
                    }
                  </div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="relative flex-1 sm:max-w-md">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      aria-label="Search vendor ledger"
                      value={globalFilters.search}
                      onChange={(e) => setGlobalFilters((p) => ({ ...p, search: e.target.value }))}
                      placeholder="Search vendor name, GSTIN, bill no..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                    />
                  </div>
                  <select
                    aria-label="Filter vendor closing balance"
                    value={tallyBalanceFilter}
                    onChange={(e) =>
                      setTallyBalanceFilter(e.target.value as 'ALL' | 'OPEN_CR' | 'SETTLED')
                    }
                    className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                  >
                    <option value="ALL">All Balances</option>
                    <option value="OPEN_CR">Open Payable (Cr)</option>
                    <option value="SETTLED">Settled (₹0.00)</option>
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[740px]">
                    <thead>
                      <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                        <th className="py-2.5 px-4">Vendor Ledger Account</th>
                        <th className="py-2.5 px-4">GSTIN / Phone</th>
                        <th className="py-2.5 px-4 text-right">Vouchers</th>
                        <th className="py-2.5 px-4 text-right">Total Debit (Paid)</th>
                        <th className="py-2.5 px-4 text-right">Total Credit (Billed)</th>
                        <th className="py-2.5 px-4 text-right">Closing Balance</th>
                        <th className="py-2.5 px-4 text-right">Drill-Down</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredVendorLedgers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-slate-400">
                            No vendor ledger entries found for the selected filters.
                          </td>
                        </tr>
                      ) : (
                        filteredVendorLedgers.map((vendor) => {
                          const bal = formatTallyBalance(vendor.closingBalance);
                          return (
                            <tr key={vendor.vendorKey} className="hover:bg-slate-50/70">
                              <td className="py-3 px-4">
                                <div className="font-semibold text-slate-900">
                                  {vendor.vendorName}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {vendor.billCount} bill(s) · {vendor.paymentCount} payment(s) · Last{' '}
                                  {vendor.lastActivityDate}
                                </div>
                              </td>
                              <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                                <div>{vendor.gstNumber}</div>
                                <div className="text-slate-400">{vendor.phoneNumber}</div>
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                                {vendor.voucherCount}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                                {formatIndianINR(vendor.totalDebit)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                                {formatIndianINR(vendor.totalCredit)}
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-rose-700">
                                {bal.formatted}
                              </td>
                              <td className="py-3 px-4 text-right">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setActiveDossier(buildVendorAccountAuditTrail(vendor, dataset))
                                    }
                                    aria-label={`View full audit trail for ${vendor.vendorName}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-[#0e5633] hover:text-white hover:border-[#0e5633] transition-colors whitespace-nowrap cursor-pointer"
                                  >
                                    <History className="w-3 h-3" />
                                    <span>Audit Trail</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedVendorKey(vendor.vendorKey);
                                      setSelectedMonthKey(null);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-colors whitespace-nowrap cursor-pointer"
                                  >
                                    <span>Monthly Summary</span>
                                    <ChevronRight className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* LEVEL 2: TALLY MONTH-WISE SUMMARY FOR SELECTED VENDOR */}
          {selectedVendorLedger && !selectedMonthKey && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/50">
                <div>
                  <h2 className="text-sm sm:text-base font-bold text-slate-900">
                    {selectedVendorLedger.vendorName} — Ledger Monthly Summary
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    GSTIN: <span className="font-mono text-slate-700">{selectedVendorLedger.gstNumber}</span> · Phone:{' '}
                    <span className="font-mono text-slate-700">{selectedVendorLedger.phoneNumber}</span> · Bills:{' '}
                    <span className="font-mono text-slate-700">{selectedVendorLedger.billCount}</span> · Payments:{' '}
                    <span className="font-mono text-slate-700">{selectedVendorLedger.paymentCount}</span> · Closing:{' '}
                    <span className="font-mono font-bold text-rose-700">
                      {formatTallyBalance(selectedVendorLedger.closingBalance).formatted}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveDossier(buildVendorAccountAuditTrail(selectedVendorLedger, dataset))
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5 text-[#115e38]" />
                    <span>Full Vendor Audit Trail</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedMonthKey('ALL_VOUCHERS')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>View All Vouchers ({selectedVendorLedger.voucherCount})</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[660px]">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Month</th>
                      <th className="py-2.5 px-4 text-right">Vouchers</th>
                      <th className="py-2.5 px-4 text-right">Debit (Payments)</th>
                      <th className="py-2.5 px-4 text-right">Credit (Purchase Bills)</th>
                      <th className="py-2.5 px-4 text-right">Closing Balance</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {selectedVendorLedger.months.map((m) => (
                      <tr
                        key={m.monthKey}
                        onClick={() => setSelectedMonthKey(m.monthKey)}
                        className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold text-slate-900">{m.monthLabel}</td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                          {m.voucherCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {formatIndianINR(m.debitTotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {formatIndianINR(m.creditTotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-rose-700">
                          {formatTallyBalance(m.closingBalance).formatted}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedMonthKey(m.monthKey);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-[#0e5633] hover:text-white hover:border-[#0e5633] transition-colors cursor-pointer"
                          >
                            <span>Vouchers</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 border-t-2 border-slate-200 text-xs font-bold">
                      <td className="py-3 px-4 text-slate-900">Grand Total</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {selectedVendorLedger.voucherCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                        {formatIndianINR(selectedVendorLedger.totalDebit)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatIndianINR(selectedVendorLedger.totalCredit)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-700">
                        {formatTallyBalance(selectedVendorLedger.closingBalance).formatted}
                      </td>
                      <td className="py-3 px-4" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          )}

          {/* LEVEL 3: INVOICE / VOUCHER DRILL-DOWN REGISTER */}
          {selectedVendorLedger && selectedMonthKey && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-3.5 sm:p-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {selectedVendorLedger.vendorName} — Ledger Vouchers
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Showing {activeVendorVouchers.length} voucher(s) · Click any voucher row to open its complete PO → GRN → Bill → Payment Audit Trail
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveDossier(buildVendorAccountAuditTrail(selectedVendorLedger, dataset))
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5 text-[#115e38]" />
                    <span>Vendor Audit Trail</span>
                  </button>
                  <select
                    aria-label="Filter voucher type"
                    value={tallyVchTypeFilter}
                    onChange={(e) =>
                      setTallyVchTypeFilter(e.target.value as 'ALL' | 'Purchase' | 'Payment')
                    }
                    className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                  >
                    <option value="ALL">All Voucher Types</option>
                    <option value="Purchase">Purchase Bills (Cr)</option>
                    <option value="Payment">Payments (Dr)</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[860px]">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Particulars &amp; Origin Ref</th>
                      <th className="py-2.5 px-4">Vch Type</th>
                      <th className="py-2.5 px-4">Vch No.</th>
                      <th className="py-2.5 px-4 text-right">Debit (₹)</th>
                      <th className="py-2.5 px-4 text-right">Credit (₹)</th>
                      <th className="py-2.5 px-4 text-right">Running Balance</th>
                      <th className="py-2.5 px-4 text-right">Audit Trail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {activeVendorVouchers.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-slate-400">
                          No vouchers match the selected type filter.
                        </td>
                      </tr>
                    ) : (
                      activeVendorVouchers.map((v) => (
                        <tr
                          key={v.id}
                          onClick={() =>
                            setActiveDossier(buildVendorVoucherAuditTrail(v, dataset))
                          }
                          className="hover:bg-rose-50/40 cursor-pointer transition-colors"
                        >
                          <td className="py-3 px-4 font-mono text-slate-600">{v.date}</td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">{v.particulars}</div>
                            <div className="text-[11px] text-slate-500 font-mono">
                              {v.reference}
                              {v.paymentMode ? ` · ${v.paymentMode}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-medium">
                            <span
                              className={
                                v.vchType === 'Purchase' ? 'text-slate-800' : 'text-emerald-700'
                              }
                            >
                              {v.vchType}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                            {v.vchNumber}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                            {v.debit > 0 ? formatIndianNumber(v.debit) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                            {v.credit > 0 ? formatIndianNumber(v.credit) : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-rose-700">
                            {formatTallyBalance(v.runningBalance).formatted}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveDossier(buildVendorVoucherAuditTrail(v, dataset));
                              }}
                              aria-label={`View audit trail for voucher ${v.vchNumber}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 hover:bg-[#0e5633] hover:text-white hover:border-[#0e5633] transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <History className="w-3 h-3" />
                              <span>Audit Trail</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {activeVendorVouchers.length > 0 && (
                    <tfoot>
                      <tr className="bg-slate-50 border-t-2 border-slate-200 text-xs font-bold">
                        <td colSpan={4} className="py-3 px-4 text-slate-900">
                          Totals ({activeVendorVouchers.length} voucher
                          {activeVendorVouchers.length === 1 ? '' : 's'})
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-700">
                          {formatIndianNumber(
                            activeVendorVouchers.reduce((s, v) => s + v.debit, 0)
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                          {formatIndianNumber(
                            activeVendorVouchers.reduce((s, v) => s + v.credit, 0)
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-700">
                          {
                            formatTallyBalance(
                              activeVendorVouchers[activeVendorVouchers.length - 1].runningBalance
                            ).formatted
                          }
                        </td>
                        <td className="py-3 px-4" />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 360-Degree Audit Trail Slide-Over Inspector Drawer */}
      <ReportAuditTrailModal
        dossier={activeDossier}
        canDownloadCsv={canDownloadCsv}
        onClose={() => setActiveDossier(null)}
        onExported={(msg) => onNotify?.('success', msg)}
      />
    </div>
  );
};
