import { InventoryLedgerSnapshot, StockLedgerAccountRow } from '../types/inventory';
import { PaymentTransaction } from '../types/payment';
import { PurchaseOrder } from '../types/purchaseOrders';
import { SaleOrder } from '../types/saleOrders';
import {
  VendorBillSource,
  buildPaymentLedgerRows,
  calculatePaymentSummaries,
  normalizeIsoDate,
} from './paymentLedger';
import { getTodayReportIso } from './reports';

export interface DashboardStockAlertItem {
  itemId: string;
  code: string;
  itemName: string;
  uom: string;
  reorderLevel: number;
  currentBalance: number;
  formattedQty: string;
  isOutOfStock: boolean;
  ledgerStatus: StockLedgerAccountRow['ledgerStatus'];
}

export interface DashboardUnpaidVendorBill {
  id: string;
  billNumber: string;
  vendorName: string;
  billDateIso: string;
  formattedDate: string;
  balanceDue: number;
  totalAmount: number;
  paidAmount: number;
  isOverdue: boolean;
}

export interface DashboardCategoryValuation {
  category: string;
  value: number;
  percentage: number;
  skuCount: number;
}

export interface DashboardRecentSaleInvoice {
  id: string;
  invNo: string;
  soNumber: string;
  customerName: string;
  dateIso: string;
  formattedDate: string;
  amount: number;
  status: string;
}

export interface DashboardRecentPurchaseOrder {
  id: string;
  poNumber: string;
  vendorName: string;
  dateIso: string;
  formattedDate: string;
  status: string;
  amount: number;
}

export interface ExecutiveDashboardData {
  todayIso: string;
  quickAudit: {
    todaySalesAmount: number;
    todayInvoicesCount: number;
    pendingBillsCount: number;
    pendingBillsAmount: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  kpis: {
    totalSales: number;
    totalPurchases: number;
    stockValuation: number;
    skusInInventory: number;
    receivables: number;
    payables: number;
  };
  stockAlerts: DashboardStockAlertItem[];
  unpaidVendorBills: DashboardUnpaidVendorBill[];
  stockByCategory: {
    categories: DashboardCategoryValuation[];
    totalValue: number;
  };
  recentSalesInvoices: DashboardRecentSaleInvoice[];
  recentPurchaseOrders: DashboardRecentPurchaseOrder[];
}

export interface BuildExecutiveDashboardInput {
  saleOrders: SaleOrder[];
  purchaseOrders: PurchaseOrder[];
  vendorBills: VendorBillSource[];
  paymentTransactions: PaymentTransaction[];
  inventorySnapshot: InventoryLedgerSnapshot;
  todayIso?: string;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function round2(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

/**
 * Formats quantities cleanly with at most 2 decimals, stripping floating-point noise
 * (e.g., 0.0999999999999998 -> "0.1", 2.00 -> "2", 0.25 -> "0.25").
 */
export function formatCleanStockQty(value: number): string {
  const rounded = round2(value);
  if (Object.is(rounded, -0)) return '0';
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(rounded);
}

/**
 * Formats INR values in Indian grouping. Omits ".00" for whole rupees to match
 * high-density executive KPI cards, while keeping up to 2 decimals when paise exist.
 */
export function formatDashboardINR(value: number): string {
  const rounded = round2(value);
  const abs = Math.abs(rounded);
  const hasPaise = Math.abs(abs - Math.round(abs)) >= 0.005;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  }).format(abs);
  return rounded < -0.004 ? `-₹${formatted}` : `₹${formatted}`;
}

/**
 * Formats YYYY-MM-DD (or ERP date string) into "16 Dec 2026".
 */
export function formatDashboardDate(rawDate: string | undefined | null): string {
  const iso = normalizeIsoDate(rawDate);
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return iso;
  const year = match[1];
  const monthIdx = parseInt(match[2], 10) - 1;
  const day = match[3];
  const monthName = MONTH_SHORT[monthIdx] || match[2];
  return `${day} ${monthName} ${year}`;
}

/**
 * Computes every live metric, alert, category valuation bar, and recent activity table
 * for the Executive Dashboard directly from real ERP system collections.
 */
export function buildExecutiveDashboardData(
  input: BuildExecutiveDashboardInput
): ExecutiveDashboardData {
  const todayIso = normalizeIsoDate(input.todayIso || getTodayReportIso());
  const saleOrders = Array.isArray(input.saleOrders) ? input.saleOrders : [];
  const purchaseOrders = Array.isArray(input.purchaseOrders) ? input.purchaseOrders : [];
  const vendorBills = Array.isArray(input.vendorBills) ? input.vendorBills : [];
  const paymentTransactions = Array.isArray(input.paymentTransactions)
    ? input.paymentTransactions
    : [];

  // 1. Payment Ledger (Single Source of Truth for Payables, Receivables, Billed Purchases, Unpaid Bills)
  const ledgerRows = buildPaymentLedgerRows(
    vendorBills,
    saleOrders,
    paymentTransactions,
    false
  );
  const paymentSummaries = calculatePaymentSummaries(ledgerRows);

  // 2. Today's Quick Audit: Today's Sales
  let todaySalesAmount = 0;
  let todayInvoicesCount = 0;
  for (const so of saleOrders) {
    const soDateIso = normalizeIsoDate(so.orderDate);
    if (soDateIso === todayIso) {
      todaySalesAmount += Number(so.grandTotal) || 0;
      todayInvoicesCount += 1;
    }
  }
  todaySalesAmount = round2(todaySalesAmount);

  // 3. Unpaid Vendor Bills (strictly bills with positive balanceDue)
  const unpaidVendorBills: DashboardUnpaidVendorBill[] = ledgerRows
    .filter((row) => row.entryType === 'Vendor' && row.balanceDue > 0.005)
    .sort((a, b) => a.date.localeCompare(b.date) || b.balanceDue - a.balanceDue)
    .map((row) => ({
      id: row.id,
      billNumber: row.docNumber,
      vendorName: row.partyName,
      billDateIso: row.date,
      formattedDate: formatDashboardDate(row.date),
      balanceDue: round2(row.balanceDue),
      totalAmount: round2(row.totalAmount),
      paidAmount: round2(row.paidAmount),
      isOverdue: row.date < todayIso,
    }));

  const pendingBillsCount = unpaidVendorBills.length;
  const pendingBillsAmount = round2(
    unpaidVendorBills.reduce((sum, b) => sum + b.balanceDue, 0)
  );

  // 4. Stock Alerts & Stock By Category from live Inventory Ledger Snapshot
  const stockRows = input.inventorySnapshot?.stockLedgerRows || [];
  const alertRows = stockRows.filter(
    (row) => row.ledgerStatus === 'Out of stock' || row.ledgerStatus === 'Low stock'
  );

  const stockAlerts: DashboardStockAlertItem[] = alertRows
    .map((row) => {
      const bal = round2(row.currentBalance);
      const minLvl = round2(row.reorderLevel);
      return {
        itemId: row.itemId,
        code: row.code,
        itemName: row.itemName,
        uom: (row.uom || 'PCS').toUpperCase(),
        reorderLevel: minLvl,
        currentBalance: bal,
        formattedQty: formatCleanStockQty(bal),
        isOutOfStock: bal <= 0.0001,
        ledgerStatus: row.ledgerStatus,
      };
    })
    .sort((a, b) => {
      if (a.isOutOfStock !== b.isOutOfStock) return a.isOutOfStock ? -1 : 1;
      const ratioA = a.currentBalance / Math.max(1, a.reorderLevel);
      const ratioB = b.currentBalance / Math.max(1, b.reorderLevel);
      if (Math.abs(ratioA - ratioB) > 0.0001) return ratioA - ratioB;
      return a.itemName.localeCompare(b.itemName);
    });

  const outOfStockCount = stockAlerts.filter((a) => a.isOutOfStock).length;

  // Group stock valuation by category
  const categoryMap = new Map<string, { value: number; skuCount: number }>();
  let totalCategoryValuation = 0;

  for (const row of stockRows) {
    const cat = (row.category || '').trim() || 'Uncategorized';
    const val = Math.max(0, round2(row.stockValue));
    totalCategoryValuation += val;
    const prev = categoryMap.get(cat) || { value: 0, skuCount: 0 };
    categoryMap.set(cat, {
      value: round2(prev.value + val),
      skuCount: prev.skuCount + 1,
    });
  }
  totalCategoryValuation = round2(totalCategoryValuation);

  const categories: DashboardCategoryValuation[] = Array.from(categoryMap.entries())
    .map(([category, info]) => {
      const percentage =
        totalCategoryValuation > 0
          ? Math.min(100, Math.max(0, Math.round((info.value / totalCategoryValuation) * 100)))
          : 0;
      return {
        category,
        value: info.value,
        percentage,
        skuCount: info.skuCount,
      };
    })
    .sort((a, b) => b.value - a.value || a.category.localeCompare(b.category));

  // 5. Financial KPIs
  const totalSales = round2(paymentSummaries.sales.totalInvoiced);
  const totalPurchases = round2(paymentSummaries.vendor.totalBilled);
  const stockValuation = round2(
    input.inventorySnapshot?.totalInventoryValue ?? totalCategoryValuation
  );
  const skusInInventory =
    input.inventorySnapshot?.trackedItemsCount ?? stockRows.length;
  const receivables = round2(paymentSummaries.sales.balanceReceivable);
  const payables = round2(paymentSummaries.vendor.balanceDue);

  // 6. Recent Sales Invoices (latest 8 sorted newest date first)
  const recentSalesInvoices: DashboardRecentSaleInvoice[] = [...saleOrders]
    .sort((a, b) => {
      const dateCmp = normalizeIsoDate(b.orderDate).localeCompare(
        normalizeIsoDate(a.orderDate)
      );
      if (dateCmp !== 0) return dateCmp;
      return (b.createdAt || '').localeCompare(a.createdAt || '') || b.soNumber.localeCompare(a.soNumber);
    })
    .slice(0, 8)
    .map((so) => ({
      id: so.id,
      invNo: so.soNumber,
      soNumber: so.soNumber,
      customerName: so.customerName || 'Unknown Customer',
      dateIso: normalizeIsoDate(so.orderDate),
      formattedDate: formatDashboardDate(so.orderDate),
      amount: round2(so.grandTotal),
      status: so.status || 'Confirmed',
    }));

  // 7. Recent Purchase Orders (latest 8 sorted newest date first)
  const recentPurchaseOrders: DashboardRecentPurchaseOrder[] = [...purchaseOrders]
    .sort((a, b) => {
      const dateCmp = normalizeIsoDate(b.purchaseDate).localeCompare(
        normalizeIsoDate(a.purchaseDate)
      );
      if (dateCmp !== 0) return dateCmp;
      return (
        (b.createdAt || '').localeCompare(a.createdAt || '') ||
        b.poNumber.localeCompare(a.poNumber)
      );
    })
    .slice(0, 8)
    .map((po) => ({
      id: po.id,
      poNumber: po.poNumber,
      vendorName: po.vendorName || 'Unknown Vendor',
      dateIso: normalizeIsoDate(po.purchaseDate),
      formattedDate: formatDashboardDate(po.purchaseDate),
      status: po.status || 'Pending Approval',
      amount: round2(po.grandTotal),
    }));

  return {
    todayIso,
    quickAudit: {
      todaySalesAmount,
      todayInvoicesCount,
      pendingBillsCount,
      pendingBillsAmount,
      lowStockCount: stockAlerts.length,
      outOfStockCount,
    },
    kpis: {
      totalSales,
      totalPurchases,
      stockValuation,
      skusInInventory,
      receivables,
      payables,
    },
    stockAlerts,
    unpaidVendorBills,
    stockByCategory: {
      categories,
      totalValue: stockValuation,
    },
    recentSalesInvoices,
    recentPurchaseOrders,
  };
}
