export type ReportCardId =
  | 'executive-summary'
  | 'procurement-grn'
  | 'sales-invoices'
  | 'inventory-valuation'
  | 'payments-aging'
  | 'vendor-ledger-tally'
  | 'audit-trail';

export type ReportDateRange =
  | 'all'
  | 'this-month'
  | 'last-30-days'
  | 'last-90-days'
  | 'this-fy';

export type AgingBucket = '0-30 Days' | '31-60 Days' | '61-90 Days' | '90+ Days' | 'Settled';

export type StockHealth = 'Healthy' | 'Low Stock' | 'Out of Stock';

export interface ReportGlobalFilters {
  search: string;
  dateRange: ReportDateRange;
  party: string; // 'ALL' or exact party name
}

export interface ExecutiveAreaRow {
  id: string;
  area: string;
  recordsCount: number;
  primaryMetricLabel: string;
  primaryMetricValue: number;
  secondaryDetail: string;
  healthStatus: 'Healthy' | 'Attention' | 'Idle';
}

export interface ExecutiveSummaryData {
  netCashflow: number;
  totalReceivables: number;
  totalPayables: number;
  totalCollected: number;
  totalPaidOut: number;
  totalProcurementValue: number;
  totalSalesValue: number;
  totalInventoryValue: number;
  areas: ExecutiveAreaRow[];
}

export interface ProcurementGrnRow {
  id: string;
  poNumber: string;
  purchaseDate: string;
  vendorName: string;
  status: string;
  itemCount: number;
  orderedUnits: number;
  receivedUnits: number;
  fulfillmentPct: number;
  linkedGrnCount: number;
  linkedGrnNumbers: string[];
  billNumber: string;
  subtotal: number;
  totalGst: number;
  grandTotal: number;
  hasDiscrepancy: boolean;
}

export interface SalesInvoiceReportRow {
  id: string;
  invoiceNumber: string;
  soNumber: string;
  orderDate: string;
  customerName: string;
  orderType: 'Direct' | 'Party-to-Party';
  dispatchStatus: string;
  paymentStatus: 'Paid' | 'Partial Paid' | 'Unpaid';
  itemCount: number;
  subtotal: number;
  gstAmount: number;
  grandTotal: number;
  receivedAmount: number;
  balanceDue: number;
  linkedGrnNumber: string;
}

export interface InventoryValuationRow {
  id: string;
  itemCode: string;
  itemName: string;
  itemSize: string;
  category: string;
  uom: string;
  status: 'Active' | 'Inactive';
  onHandQty: number;
  reorderLevel: number;
  health: StockHealth;
  unitRate: number;
  stockValue: number;
  lastUpdated: string;
}

export interface PaymentAgingRow {
  id: string;
  docNumber: string;
  date: string;
  partyName: string;
  entryType: 'Vendor' | 'Sale Order' | 'Debit Note';
  sourceRef: string;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  status: 'Paid' | 'Partial Paid' | 'Unpaid';
  ageDays: number;
  agingBucket: AgingBucket;
  txCount: number;
}

export interface TallyVoucherEntry {
  id: string;
  date: string; // YYYY-MM-DD
  monthKey: string; // YYYY-MM
  monthLabel: string; // e.g., Dec 2026
  vendorName: string;
  vchType: 'Purchase' | 'Payment';
  vchNumber: string;
  particulars: string;
  reference: string;
  debit: number; // Payment made to vendor (reduces payable)
  credit: number; // Vendor bill raised (increases payable)
  runningBalance: number; // positive = Cr (payable), negative = Dr (advance)
  balanceSide: 'Cr' | 'Dr';
  // Optional drill-down metadata
  paymentMode?: string;
  remarks?: string;
  linkedPoNumbers?: string[];
  rcvNumber?: string;
  subtotal?: number;
  totalGst?: number;
  itemCount?: number;
  lineItems?: Array<{
    itemCode: string;
    itemName: string;
    itemSize: string;
    uom: string;
    qty: number;
    rate: number;
    gstPercent: number;
    amount: number;
  }>;
}

export interface TallyVendorMonthSummary {
  monthKey: string; // YYYY-MM
  monthLabel: string;
  voucherCount: number;
  debitTotal: number;
  creditTotal: number;
  closingBalance: number;
  balanceSide: 'Cr' | 'Dr';
}

export interface TallyVendorLedgerSummary {
  vendorKey: string;
  vendorName: string;
  gstNumber: string;
  phoneNumber: string;
  billCount: number;
  paymentCount: number;
  voucherCount: number;
  totalCredit: number; // Total Billed
  totalDebit: number; // Total Paid
  closingBalance: number; // totalCredit - totalDebit (positive = Cr, negative = Dr)
  balanceSide: 'Cr' | 'Dr';
  lastActivityDate: string;
  months: TallyVendorMonthSummary[];
  vouchers: TallyVoucherEntry[];
}

export interface ReportHubMetrics {
  executive: {
    netCashflow: number;
    areasCount: number;
  };
  procurement: {
    poCount: number;
    grnLinkedCount: number;
    totalPoValue: number;
  };
  sales: {
    totalSalesValue: number;
    invoiceCount: number;
    balanceDue: number;
  };
  inventory: {
    totalStockValue: number;
    itemCount: number;
    lowStockCount: number;
  };
  payments: {
    totalSettledOrOpen: number;
    recordCount: number;
    totalBalanceDue: number;
  };
  vendorLedger: {
    netClosingBalance: number;
    netBalanceSide: 'Cr' | 'Dr';
    vendorCount: number;
  };
}

export type AuditEventCategory =
  | 'master'
  | 'po'
  | 'grn'
  | 'bill'
  | 'sale-order'
  | 'payment'
  | 'stock';

export interface AuditTrailEvent {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp?: string; // ISO string if available
  stage: string; // e.g. 'PO Created', 'GRN Approved', 'Vendor Bill Generated', 'Payment Recorded'
  category: AuditEventCategory;
  docNumber: string;
  title: string;
  description: string;
  amountText?: string;
  qtyText?: string;
  statusText?: string;
}

export interface AuditTrailSummaryMetric {
  label: string;
  value: string;
  subText?: string;
  tone?: 'default' | 'positive' | 'negative' | 'warning';
}

export interface AuditTrailMetadataField {
  label: string;
  value: string;
  mono?: boolean;
}

export interface AuditTrailLineItem {
  id: string;
  code: string;
  name: string;
  subText?: string;
  uom: string;
  orderedQty?: number;
  qty: number;
  rate: number;
  gstPercent?: number;
  amount: number;
  tag?: string;
}

export interface AuditTrailMovementRow {
  id: string;
  date: string;
  type:
    | 'PO Ordered'
    | 'GRN Inward'
    | 'Direct Ship'
    | 'Vendor Bill'
    | 'Sale Outward'
    | 'Manual Stock IN'
    | 'Manual Stock OUT'
    | 'Indent Clearance'
    | 'Marketing Issue'
    | 'Marketing Return';
  docNumber: string;
  partyName: string;
  qtyDelta: number; // + for inward, - for outward, 0 for non-stock/order
  displayQty: string;
  rate: number;
  amount: number;
  status: string;
}

export interface ReportAuditTrailDossier {
  entityKind: 'Procurement & GRN' | 'Sales & Invoice' | 'Inventory Item' | 'Payment Ledger' | 'Vendor Tally Voucher' | 'Vendor Account';
  title: string;
  subtitle: string;
  primaryDocNumber: string;
  statusBadge: string;
  metrics: AuditTrailSummaryMetric[];
  metadata: AuditTrailMetadataField[];
  timeline: AuditTrailEvent[];
  lineItems?: AuditTrailLineItem[];
  movements?: AuditTrailMovementRow[];
  remarks?: string;
}

