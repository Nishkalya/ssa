import {
  LedgerEntryType,
  PaymentLedgerDocument,
  PaymentLedgerRow,
  PaymentMode,
  PaymentStatus,
  PaymentTabMode,
  PaymentTabSummaries,
  PaymentTransaction,
  RecordPaymentFormInput,
  StatusFilterChip,
  TypeFilterChip,
} from '../types/payment';
import { SaleOrder } from '../types/saleOrders';

export interface VendorBillSource {
  id: string;
  billNumber: string;
  rcvNumber: string;
  vendorName: string;
  billDate: string;
  linkedPoNumbers: string[];
  subtotal: number;
  totalGst: number;
  grandTotal: number;
}

export const PAYMENT_MODES: readonly PaymentMode[] = [
  'UPI',
  'NEFT/RTGS',
  'Bank Transfer',
  'Cash',
  'Cheque',
];

/**
 * Deterministic starter vendor bills so the Accounts Payable ledger is immediately interactive
 * and merges seamlessly with any live Vendor Bills generated from Purchase Receiving (GRNs).
 */
export const SEED_VENDOR_LEDGER_DOCS: PaymentLedgerDocument[] = [
  {
    id: 'vch-seed-001',
    docNumber: 'VCH-2026-001',
    subLabel: 'Vendor Purchase Bill',
    entryType: 'Vendor',
    date: '2026-12-08',
    partyName: 'Apex Packaging & Boards',
    sourceRef: 'PO-012 · RCV-004',
    subtotal: 18500,
    gstPercent: 18,
    gstAmount: 3330,
    totalAmount: 21830,
  },
  {
    id: 'vch-seed-002',
    docNumber: 'VCH-2026-002',
    subLabel: 'Vendor Purchase Bill',
    entryType: 'Vendor',
    date: '2026-12-05',
    partyName: 'National Adhesives & Tapes',
    sourceRef: 'PO-015 · RCV-007',
    subtotal: 12000,
    gstPercent: 12,
    gstAmount: 1440,
    totalAmount: 13440,
  },
  {
    id: 'vch-seed-003',
    docNumber: 'VCH-2026-003',
    subLabel: 'Vendor Purchase Bill',
    entryType: 'Vendor',
    date: '2026-12-01',
    partyName: 'Apex Packaging & Boards',
    sourceRef: 'PO-009 · RCV-002',
    subtotal: 8000,
    gstPercent: 18,
    gstAmount: 1440,
    totalAmount: 9440,
  },
];

/**
 * Deterministic starter sales invoices merged alongside live Sale Orders from the SO module.
 */
export const SEED_SALES_LEDGER_DOCS: PaymentLedgerDocument[] = [
  {
    id: 'inv-seed-111',
    docNumber: 'INV-SO-111',
    subLabel: 'Sale Order Invoice',
    entryType: 'Sale Order',
    date: '2026-12-07',
    partyName: 'National Adhesives & Tapes',
    sourceRef: 'SO-111 · RCV-023',
    subtotal: 24000,
    gstPercent: 18,
    gstAmount: 4320,
    totalAmount: 28320,
  },
  {
    id: 'inv-seed-114',
    docNumber: 'INV-SO-114',
    subLabel: 'Sale Order Invoice',
    entryType: 'Sale Order',
    date: '2026-12-03',
    partyName: 'Apex Packaging & Boards',
    sourceRef: 'SO-114 · Direct',
    subtotal: 15000,
    gstPercent: 12,
    gstAmount: 1800,
    totalAmount: 16800,
  },
];

/**
 * Initial recorded payment transactions demonstrating Paid, Partial Paid, and Unpaid states.
 */
export const INITIAL_PAYMENT_TRANSACTIONS: PaymentTransaction[] = [
  {
    id: 'pay-tx-seed-1',
    docId: 'vch-seed-002',
    docNumber: 'VCH-2026-002',
    entryType: 'Vendor',
    partyName: 'National Adhesives & Tapes',
    paymentDate: '2026-12-06',
    amount: 6440,
    isAdvance: false,
    paymentMode: 'NEFT/RTGS',
    referenceNo: 'UTR261206004821',
    remarks: 'First installment cleared via HDFC NEFT',
    createdAt: '2026-12-06T11:30:00.000Z',
  },
  {
    id: 'pay-tx-seed-2',
    docId: 'vch-seed-003',
    docNumber: 'VCH-2026-003',
    entryType: 'Vendor',
    partyName: 'Apex Packaging & Boards',
    paymentDate: '2026-12-02',
    amount: 9440,
    isAdvance: false,
    paymentMode: 'Bank Transfer',
    referenceNo: 'IMPS984412009',
    remarks: 'Full settlement against PO-009',
    createdAt: '2026-12-02T15:10:00.000Z',
  },
  {
    id: 'pay-tx-seed-3',
    docId: 'inv-seed-111',
    docNumber: 'INV-SO-111',
    entryType: 'Sale Order',
    partyName: 'National Adhesives & Tapes',
    paymentDate: '2026-12-08',
    amount: 15000,
    isAdvance: false,
    paymentMode: 'UPI',
    referenceNo: 'UPI634219874512',
    remarks: 'Part collection received on dispatch',
    createdAt: '2026-12-08T10:15:00.000Z',
  },
  {
    id: 'pay-tx-seed-4',
    docId: 'inv-seed-114',
    docNumber: 'INV-SO-114',
    entryType: 'Sale Order',
    partyName: 'Apex Packaging & Boards',
    paymentDate: '2026-12-04',
    amount: 16800,
    isAdvance: false,
    paymentMode: 'NEFT/RTGS',
    referenceNo: 'NEFT7712093412',
    remarks: 'Full invoice collected',
    createdAt: '2026-12-04T16:40:00.000Z',
  },
];

/**
 * Normalizes date strings (`DD/MM/YYYY`, `YYYY-MM-DD`, ISO strings) into `YYYY-MM-DD`.
 */
export function normalizeIsoDate(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '2026-12-10';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) return trimmed.slice(0, 10);

  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    const first = parseInt(slashMatch[1], 10);
    const second = parseInt(slashMatch[2], 10);
    const year = slashMatch[3];
    // Handle DD/MM/YYYY (ERP default e.g. 12/09/2026 -> 2026-09-12 or 25/12/2026 -> 2026-12-25)
    let day = first;
    let month = second;
    if (second > 12 && first <= 12) {
      month = first;
      day = second;
    }
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return '2026-12-10';
}

function deriveGstPercent(subtotal: number, gstAmount: number): number {
  if (!Number.isFinite(subtotal) || subtotal <= 0 || !Number.isFinite(gstAmount) || gstAmount <= 0) {
    return 0;
  }
  return Number(((gstAmount / subtotal) * 100).toFixed(1));
}

export function mapVendorBillToLedgerDoc(bill: VendorBillSource): PaymentLedgerDocument {
  const poPart =
    Array.isArray(bill.linkedPoNumbers) && bill.linkedPoNumbers.length > 0
      ? bill.linkedPoNumbers.join(', ')
      : '';
  const sourceRef = [poPart, bill.rcvNumber].filter(Boolean).join(' · ') || 'Direct GRN';
  const subtotal = Number(bill.subtotal) || 0;
  const gstAmount = Number(bill.totalGst) || 0;
  const totalAmount = Number(bill.grandTotal) || Number((subtotal + gstAmount).toFixed(2));

  return {
    id: bill.id,
    docNumber: bill.billNumber,
    subLabel: 'Vendor Purchase Bill',
    entryType: 'Vendor',
    date: normalizeIsoDate(bill.billDate),
    partyName: bill.vendorName || 'Unknown Vendor',
    sourceRef,
    subtotal: Number(subtotal.toFixed(2)),
    gstPercent: deriveGstPercent(subtotal, gstAmount),
    gstAmount: Number(gstAmount.toFixed(2)),
    totalAmount: Number(totalAmount.toFixed(2)),
  };
}

export function mapSaleOrderToLedgerDoc(so: SaleOrder): PaymentLedgerDocument {
  const refs: string[] = [so.soNumber];
  if (so.linkedGrnNumber) {
    refs.push(so.linkedGrnNumber);
  } else if (so.orderType === 'Direct') {
    refs.push('Direct');
  }
  const subtotal = Number(so.subtotal) || 0;
  const gstAmount = Number(so.totalGst) || 0;
  const totalAmount = Number(so.grandTotal) || Number((subtotal + gstAmount).toFixed(2));

  return {
    id: so.id,
    docNumber: `INV-${so.soNumber}`,
    subLabel: 'Sale Order Invoice',
    entryType: 'Sale Order',
    date: normalizeIsoDate(so.orderDate),
    partyName: so.customerName || 'Unknown Customer',
    sourceRef: refs.join(' · '),
    subtotal: Number(subtotal.toFixed(2)),
    gstPercent: deriveGstPercent(subtotal, gstAmount),
    gstAmount: Number(gstAmount.toFixed(2)),
    totalAmount: Number(totalAmount.toFixed(2)),
  };
}

/**
 * Builds the unified Payment Ledger combining live Vendor Bills, live Sale Orders,
 * starter ERP bills/invoices, and all recorded Payment Transactions.
 */
export function buildPaymentLedgerRows(
  vendorBills: VendorBillSource[],
  saleOrders: SaleOrder[],
  transactions: PaymentTransaction[],
  includeSeedDocs = true
): PaymentLedgerRow[] {
  const docMap = new Map<string, PaymentLedgerDocument>();

  // 1. Live Vendor Bills from Purchase Receiving
  for (const bill of vendorBills) {
    const doc = mapVendorBillToLedgerDoc(bill);
    docMap.set(doc.id, doc);
  }

  // 2. Starter Vendor Bills (avoid duplicating IDs)
  if (includeSeedDocs) {
    for (const seed of SEED_VENDOR_LEDGER_DOCS) {
      if (!docMap.has(seed.id)) {
        docMap.set(seed.id, seed);
      }
    }
  }

  // 3. Live Sale Orders from Sale Orders module
  for (const so of saleOrders) {
    const doc = mapSaleOrderToLedgerDoc(so);
    docMap.set(doc.id, doc);
  }

  // 4. Starter Sales Invoices
  if (includeSeedDocs) {
    for (const seed of SEED_SALES_LEDGER_DOCS) {
      if (!docMap.has(seed.id)) {
        docMap.set(seed.id, seed);
      }
    }
  }

  // Group transactions by docId
  const txByDoc = new Map<string, PaymentTransaction[]>();
  for (const tx of transactions) {
    const list = txByDoc.get(tx.docId) || [];
    list.push(tx);
    txByDoc.set(tx.docId, list);
  }

  const rows: PaymentLedgerRow[] = [];
  for (const doc of docMap.values()) {
    const docTxs = (txByDoc.get(doc.id) || []).sort((a, b) =>
      b.paymentDate.localeCompare(a.paymentDate) || b.createdAt.localeCompare(a.createdAt)
    );
    const paidAmount = Number(
      docTxs.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0).toFixed(2)
    );
    const rawDiff = Number((doc.totalAmount - paidAmount).toFixed(2));
    const balanceDue = rawDiff > 0 ? rawDiff : 0;
    const advanceAmount = rawDiff < 0 ? Math.abs(rawDiff) : 0;

    let status: PaymentStatus = 'Unpaid';
    if (paidAmount > 0 && balanceDue <= 0.005) {
      status = 'Paid';
    } else if (paidAmount > 0) {
      status = 'Partial Paid';
    }

    rows.push({
      ...doc,
      paidAmount,
      balanceDue,
      advanceAmount,
      status,
      transactions: docTxs,
    });
  }

  // Sort newest date first, then docNumber
  return rows.sort(
    (a, b) => b.date.localeCompare(a.date) || a.docNumber.localeCompare(b.docNumber)
  );
}

/**
 * Computes live metrics for all 3 top tab cards and all 3 tab modes' 4-card KPI strips.
 */
export function calculatePaymentSummaries(rows: PaymentLedgerRow[]): PaymentTabSummaries {
  const vendorRows = rows.filter((r) => r.entryType === 'Vendor');
  const salesRows = rows.filter((r) => r.entryType === 'Sale Order');

  const vendorTotalBilled = Number(
    vendorRows.reduce((s, r) => s + r.totalAmount, 0).toFixed(2)
  );
  const vendorTotalPaid = Number(
    vendorRows.reduce((s, r) => s + r.paidAmount, 0).toFixed(2)
  );
  const vendorBalanceDue = Number(
    vendorRows.reduce((s, r) => s + r.balanceDue, 0).toFixed(2)
  );
  const vendorPaidCount = vendorRows.filter((r) => r.status === 'Paid').length;
  const vendorPendingCount = vendorRows.length - vendorPaidCount;

  const salesTotalInvoiced = Number(
    salesRows.reduce((s, r) => s + r.totalAmount, 0).toFixed(2)
  );
  const salesTotalReceived = Number(
    salesRows.reduce((s, r) => s + r.paidAmount, 0).toFixed(2)
  );
  const salesBalanceReceivable = Number(
    salesRows.reduce((s, r) => s + r.balanceDue, 0).toFixed(2)
  );
  const salesCollectedCount = salesRows.filter((r) => r.status === 'Paid').length;
  const salesPendingCount = salesRows.length - salesCollectedCount;

  const netCashflow = Number((salesTotalReceived - vendorTotalPaid).toFixed(2));

  return {
    vendor: {
      totalDocs: vendorRows.length,
      pendingCount: vendorPendingCount,
      paidCount: vendorPaidCount,
      totalBilled: vendorTotalBilled,
      totalPaid: vendorTotalPaid,
      balanceDue: vendorBalanceDue,
    },
    sales: {
      totalDocs: salesRows.length,
      pendingCount: salesPendingCount,
      collectedCount: salesCollectedCount,
      totalInvoiced: salesTotalInvoiced,
      totalReceived: salesTotalReceived,
      balanceReceivable: salesBalanceReceivable,
    },
    both: {
      totalEntries: rows.length,
      totalReceivableInvoiced: salesTotalInvoiced,
      totalReceived: salesTotalReceived,
      totalPayableBilled: vendorTotalBilled,
      totalPaid: vendorTotalPaid,
      netCashflow,
    },
  };
}

export interface PaymentLedgerFilterOptions {
  activeTab: PaymentTabMode;
  typeFilter: TypeFilterChip;
  statusFilter: StatusFilterChip;
  fromDate: string;
  toDate: string;
  partyFilter: string;
  searchQuery: string;
}

export function filterPaymentLedgerRows(
  rows: PaymentLedgerRow[],
  options: PaymentLedgerFilterOptions
): PaymentLedgerRow[] {
  let filtered = rows;

  // 1. Active tab scope
  if (options.activeTab === 'vendor') {
    filtered = filtered.filter((r) => r.entryType === 'Vendor');
  } else if (options.activeTab === 'sales') {
    filtered = filtered.filter((r) => r.entryType === 'Sale Order');
  }

  // 2. Type filter chip
  if (options.typeFilter === 'Vendor') {
    filtered = filtered.filter((r) => r.entryType === 'Vendor');
  } else if (options.typeFilter === 'Sale Order') {
    filtered = filtered.filter((r) => r.entryType === 'Sale Order');
  }

  // 3. Payment status chip
  if (options.statusFilter !== 'All') {
    filtered = filtered.filter((r) => r.status === options.statusFilter);
  }

  // 4. Date range (YYYY-MM-DD lexicographical comparison)
  if (options.fromDate.trim()) {
    const fromIso = normalizeIsoDate(options.fromDate);
    filtered = filtered.filter((r) => r.date >= fromIso);
  }
  if (options.toDate.trim()) {
    const toIso = normalizeIsoDate(options.toDate);
    filtered = filtered.filter((r) => r.date <= toIso);
  }

  // 5. Party filter (from clicking party name in table)
  if (options.partyFilter.trim()) {
    const p = options.partyFilter.trim().toLowerCase();
    filtered = filtered.filter((r) => r.partyName.toLowerCase() === p);
  }

  // 6. Live search query
  const q = options.searchQuery.trim().toLowerCase();
  if (q) {
    filtered = filtered.filter((r) => {
      const txMatch = r.transactions.some(
        (tx) =>
          tx.referenceNo.toLowerCase().includes(q) ||
          tx.paymentMode.toLowerCase().includes(q)
      );
      return (
        r.docNumber.toLowerCase().includes(q) ||
        r.subLabel.toLowerCase().includes(q) ||
        r.partyName.toLowerCase().includes(q) ||
        r.sourceRef.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q) ||
        txMatch
      );
    });
  }

  return filtered;
}

export function validatePaymentTransactionInput(
  input: RecordPaymentFormInput,
  targetRow: PaymentLedgerRow | undefined
): { valid: boolean; error?: string } {
  if (!input.partyName.trim()) {
    return { valid: false, error: 'Please select a Party (Vendor or Customer).' };
  }
  if (!input.docId.trim() || !targetRow) {
    return { valid: false, error: 'Please select a Bill or Invoice document.' };
  }
  if (!input.paymentDate.trim()) {
    return { valid: false, error: 'Please select a Payment Date.' };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { valid: false, error: 'Enter a valid payment amount greater than ₹0.00.' };
  }
  if (!input.isAdvance && input.amount > targetRow.balanceDue + 0.005) {
    return {
      valid: false,
      error: `Amount cannot exceed Balance Due (₹${targetRow.balanceDue.toFixed(2)}) unless marked as Advance.`,
    };
  }
  return { valid: true };
}

export function createPaymentTransaction(
  input: RecordPaymentFormInput,
  targetRow: PaymentLedgerRow,
  nowIso = new Date().toISOString()
): PaymentTransaction {
  return {
    id: `pay-tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    docId: targetRow.id,
    docNumber: targetRow.docNumber,
    entryType: targetRow.entryType,
    partyName: targetRow.partyName,
    paymentDate: normalizeIsoDate(input.paymentDate),
    amount: Number(input.amount.toFixed(2)),
    isAdvance: Boolean(input.isAdvance),
    paymentMode: input.paymentMode,
    referenceNo: input.referenceNo.trim(),
    remarks: input.remarks.trim(),
    createdAt: nowIso,
  };
}

function escapeCsvField(value: string | number): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generatePaymentLedgerCsv(
  rows: PaymentLedgerRow[],
  includeTypeColumn: boolean
): string {
  const headers = [
    'Invoice / Voucher',
    'Document Category',
    ...(includeTypeColumn ? ['Type'] : []),
    'Date',
    'Party (Vendor / Customer)',
    'Source Ref (PO / SO / RCV)',
    'GST %',
    'GST Amount (INR)',
    'Total Amount (INR)',
    'Paid / Received (INR)',
    'Balance Due (INR)',
    'Status',
  ];

  const lines = [headers.map(escapeCsvField).join(',')];

  for (const row of rows) {
    const cols: Array<string | number> = [
      row.docNumber,
      row.subLabel,
      ...(includeTypeColumn ? [row.entryType] : []),
      row.date,
      row.partyName,
      row.sourceRef,
      `${row.gstPercent}%`,
      row.gstAmount.toFixed(2),
      row.totalAmount.toFixed(2),
      row.paidAmount.toFixed(2),
      row.balanceDue.toFixed(2),
      row.status,
    ];
    lines.push(cols.map(escapeCsvField).join(','));
  }

  return lines.join('\n');
}

export function formatSignedINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe > 0 ? '+' : safe < 0 ? '-' : '';
  return `${sign}₹${Math.abs(safe).toFixed(2)}`;
}
