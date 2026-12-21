import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_PAYMENT_TRANSACTIONS,
  SEED_VENDOR_LEDGER_DOCS,
  SEED_SALES_LEDGER_DOCS,
  VendorBillSource,
  buildPaymentLedgerRows,
  calculatePaymentSummaries,
  filterPaymentLedgerRows,
  validatePaymentTransactionInput,
  createPaymentTransaction,
  generatePaymentLedgerCsv,
  normalizeIsoDate,
  formatSignedINR,
} from './paymentLedger';
import { PaymentTransaction } from '../types/payment';
import { SaleOrder } from '../types/saleOrders';

const SAMPLE_VENDOR_BILLS: VendorBillSource[] = [
  {
    id: 'vch-seed-001',
    billNumber: 'VCH-2026-001',
    rcvNumber: 'RCV-004',
    vendorName: 'Apex Packaging & Boards',
    billDate: '2026-12-08',
    linkedPoNumbers: ['PO-012'],
    subtotal: 18500,
    totalGst: 3330,
    grandTotal: 21830,
  },
  {
    id: 'vch-seed-002',
    billNumber: 'VCH-2026-002',
    rcvNumber: 'RCV-007',
    vendorName: 'National Adhesives & Tapes',
    billDate: '2026-12-05',
    linkedPoNumbers: ['PO-015'],
    subtotal: 12000,
    totalGst: 1440,
    grandTotal: 13440,
  },
  {
    id: 'vch-seed-003',
    billNumber: 'VCH-2026-003',
    rcvNumber: 'RCV-002',
    vendorName: 'Apex Packaging & Boards',
    billDate: '2026-12-01',
    linkedPoNumbers: ['PO-009'],
    subtotal: 8000,
    totalGst: 1440,
    grandTotal: 9440,
  },
];

const SAMPLE_SALE_ORDERS: SaleOrder[] = [
  {
    id: 'so-seed-101',
    soNumber: 'SO-101',
    orderDate: '12/09/2026',
    customerId: 'pty-1',
    customerName: 'Apex Packaging & Boards',
    deliveryAddress: 'Plot 42, Industrial Area, Phase II, New Delhi',
    orderType: 'Direct',
    status: 'Pending Dispatch',
    items: [],
    subtotal: 1340,
    totalGst: 190.2,
    grandTotal: 1530.2,
    affectsWarehouseStock: true,
    createdAt: '2026-12-09T09:00:00.000Z',
    lastUpdated: 'Today',
  },
  {
    id: 'inv-seed-111',
    soNumber: 'SO-111',
    orderDate: '2026-12-07',
    customerName: 'National Adhesives & Tapes',
    deliveryAddress: 'Noida',
    orderType: 'Party-to-Party',
    status: 'Completed',
    linkedGrnNumber: 'RCV-023',
    items: [],
    subtotal: 24000,
    totalGst: 4320,
    grandTotal: 28320,
    affectsWarehouseStock: false,
    createdAt: '2026-12-07T09:00:00.000Z',
    lastUpdated: 'Today',
  },
  {
    id: 'inv-seed-114',
    soNumber: 'SO-114',
    orderDate: '2026-12-03',
    customerName: 'Apex Packaging & Boards',
    deliveryAddress: 'Delhi',
    orderType: 'Direct',
    status: 'Completed',
    items: [],
    subtotal: 15000,
    totalGst: 1800,
    grandTotal: 16800,
    affectsWarehouseStock: true,
    createdAt: '2026-12-03T09:00:00.000Z',
    lastUpdated: 'Today',
  },
];

const SAMPLE_TRANSACTIONS: PaymentTransaction[] = [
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

test('Payment ledger seed arrays start completely empty after permanent data wipe', () => {
  assert.equal(SEED_VENDOR_LEDGER_DOCS.length, 0);
  assert.equal(SEED_SALES_LEDGER_DOCS.length, 0);
  assert.equal(INITIAL_PAYMENT_TRANSACTIONS.length, 0);
  const emptyRows = buildPaymentLedgerRows([], [], [], true);
  assert.equal(emptyRows.length, 0);
});

test('normalizeIsoDate converts DD/MM/YYYY and ISO strings to YYYY-MM-DD', () => {
  assert.equal(normalizeIsoDate('2026-12-08'), '2026-12-08');
  assert.equal(normalizeIsoDate('12/09/2026'), '2026-09-12');
  assert.equal(normalizeIsoDate('25/12/2026'), '2026-12-25');
  assert.equal(normalizeIsoDate('2026-12-09T09:00:00.000Z'), '2026-12-09');
});

test('buildPaymentLedgerRows and calculatePaymentSummaries compute statuses, balances, and Net Cashflow accurately', () => {
  const rows = buildPaymentLedgerRows(SAMPLE_VENDOR_BILLS, SAMPLE_SALE_ORDERS, SAMPLE_TRANSACTIONS, true);
  assert.equal(rows.length, 6);

  const vch1 = rows.find((r) => r.id === 'vch-seed-001');
  const vch2 = rows.find((r) => r.id === 'vch-seed-002');
  const vch3 = rows.find((r) => r.id === 'vch-seed-003');
  assert.equal(vch1?.status, 'Unpaid');
  assert.equal(vch1?.balanceDue, 21830);
  assert.equal(vch2?.status, 'Partial Paid');
  assert.equal(vch2?.paidAmount, 6440);
  assert.equal(vch2?.balanceDue, 7000);
  assert.equal(vch3?.status, 'Paid');
  assert.equal(vch3?.balanceDue, 0);

  const summaries = calculatePaymentSummaries(rows);
  assert.equal(summaries.vendor.totalDocs, 3);
  assert.equal(summaries.vendor.pendingCount, 2);
  assert.equal(summaries.vendor.paidCount, 1);
  assert.equal(summaries.vendor.totalPaid, 15880);
  assert.equal(summaries.vendor.balanceDue, 28830);

  assert.equal(summaries.sales.totalDocs, 3);
  assert.equal(summaries.sales.collectedCount, 1);
  assert.equal(summaries.sales.pendingCount, 2);
  assert.equal(summaries.sales.totalReceived, 31800);
  assert.equal(summaries.both.totalEntries, 6);
  assert.equal(summaries.both.netCashflow, Number((31800 - 15880).toFixed(2)));
  assert.equal(formatSignedINR(summaries.both.netCashflow), '+₹15920.00');
});

test('validatePaymentTransactionInput enforces Balance Due ceiling unless Advance is checked, and transitions Unpaid -> Partial Paid -> Paid', () => {
  const initialRows = buildPaymentLedgerRows(SAMPLE_VENDOR_BILLS, [], SAMPLE_TRANSACTIONS, true);
  const target = initialRows.find((r) => r.id === 'vch-seed-001');
  assert.ok(target);

  const overResult = validatePaymentTransactionInput(
    {
      entryType: 'Vendor',
      partyName: target.partyName,
      docId: target.id,
      paymentDate: '2026-12-10',
      amount: 25000,
      isAdvance: false,
      paymentMode: 'UPI',
      referenceNo: 'UTR1',
      remarks: '',
    },
    target
  );
  assert.equal(overResult.valid, false);
  assert.match(overResult.error || '', /cannot exceed Balance Due/i);

  const advanceResult = validatePaymentTransactionInput(
    {
      entryType: 'Vendor',
      partyName: target.partyName,
      docId: target.id,
      paymentDate: '2026-12-10',
      amount: 25000,
      isAdvance: true,
      paymentMode: 'NEFT/RTGS',
      referenceNo: 'UTR-ADV',
      remarks: 'Includes advance',
    },
    target
  );
  assert.equal(advanceResult.valid, true);

  const tx1 = createPaymentTransaction(
    {
      entryType: 'Vendor',
      partyName: target.partyName,
      docId: target.id,
      paymentDate: '2026-12-10',
      amount: 10000,
      isAdvance: false,
      paymentMode: 'UPI',
      referenceNo: 'UPI-1001',
      remarks: 'Part 1',
    },
    target
  );
  const afterPartial = buildPaymentLedgerRows(SAMPLE_VENDOR_BILLS, [], [...SAMPLE_TRANSACTIONS, tx1], true);
  const rowPartial = afterPartial.find((r) => r.id === 'vch-seed-001');
  assert.equal(rowPartial?.status, 'Partial Paid');
  assert.equal(rowPartial?.balanceDue, 11830);

  const tx2 = createPaymentTransaction(
    {
      entryType: 'Vendor',
      partyName: target.partyName,
      docId: target.id,
      paymentDate: '2026-12-10',
      amount: 11830,
      isAdvance: false,
      paymentMode: 'Bank Transfer',
      referenceNo: 'IMPS-1002',
      remarks: 'Final settlement',
    },
    rowPartial!
  );
  const afterFull = buildPaymentLedgerRows(SAMPLE_VENDOR_BILLS, [], [...SAMPLE_TRANSACTIONS, tx1, tx2], true);
  const rowPaid = afterFull.find((r) => r.id === 'vch-seed-001');
  assert.equal(rowPaid?.status, 'Paid');
  assert.equal(rowPaid?.balanceDue, 0);
  assert.equal(rowPaid?.transactions.length, 2);
});

test('filterPaymentLedgerRows and generatePaymentLedgerCsv filter accurately across tabs, status, dates, party, and search', () => {
  const rows = buildPaymentLedgerRows(SAMPLE_VENDOR_BILLS, SAMPLE_SALE_ORDERS, SAMPLE_TRANSACTIONS, true);

  const onlyUnpaid = filterPaymentLedgerRows(rows, {
    activeTab: 'both',
    typeFilter: 'All Type',
    statusFilter: 'Unpaid',
    fromDate: '',
    toDate: '',
    partyFilter: '',
    searchQuery: '',
  });
  assert.equal(onlyUnpaid.every((r) => r.status === 'Unpaid'), true);

  const byRef = filterPaymentLedgerRows(rows, {
    activeTab: 'both',
    typeFilter: 'All Type',
    statusFilter: 'All',
    fromDate: '',
    toDate: '',
    partyFilter: '',
    searchQuery: 'RCV-023',
  });
  assert.equal(byRef.length, 1);
  assert.equal(byRef[0].docNumber, 'INV-SO-111');

  const byDateRange = filterPaymentLedgerRows(rows, {
    activeTab: 'vendor',
    typeFilter: 'All Type',
    statusFilter: 'All',
    fromDate: '2026-12-04',
    toDate: '2026-12-09',
    partyFilter: '',
    searchQuery: '',
  });
  assert.equal(byDateRange.length, 2);

  const csv = generatePaymentLedgerCsv(byRef, true);
  assert.match(csv, /^Invoice \/ Voucher,Document Category,Type,Date,/);
  assert.match(csv, /INV-SO-111,Sale Order Invoice,Sale Order,2026-12-07/);
});

test('Finalized Debit Notes route automatically into Payment Ledger with DN/PO reference tags', () => {
  const rows = buildPaymentLedgerRows(
    SAMPLE_VENDOR_BILLS,
    SAMPLE_SALE_ORDERS,
    SAMPLE_TRANSACTIONS,
    true,
    [
      {
        id: 'dn-1',
        voucherNo: 'DN-2026-001',
        noteType: 'Debit Note',
        date: '2026-12-10',
        partyName: 'Apex Packaging & Boards',
        linkedPoNumber: 'PO-012',
        linkedBillNumber: 'VCH-2026-001',
        particulars: 'Shortage recovery',
        amount: 1200,
        status: 'Posted',
        createdBy: 'Vishal',
        createdByRole: 'Admin',
        createdAt: '2026-12-10T10:00:00.000Z',
      },
      {
        id: 'dn-cancelled',
        voucherNo: 'DN-2026-002',
        noteType: 'Debit Note',
        date: '2026-12-10',
        partyName: 'Apex Packaging & Boards',
        particulars: 'Voided',
        amount: 500,
        status: 'Cancelled',
        createdBy: 'Vishal',
        createdByRole: 'Admin',
        createdAt: '2026-12-10T11:00:00.000Z',
      },
    ]
  );

  const dnRow = rows.find((r) => r.docNumber === 'DN-2026-001');
  assert.ok(dnRow);
  assert.equal(dnRow.entryType, 'Debit Note');
  assert.equal(dnRow.totalAmount, 1200);
  assert.equal(dnRow.balanceDue, 1200);
  assert.ok(dnRow.referenceTags?.some((t) => t.label === 'DN' && t.value === 'DN-2026-001'));
  assert.ok(dnRow.referenceTags?.some((t) => t.label === 'PO' && t.value === 'PO-012'));
  assert.equal(rows.some((r) => r.docNumber === 'DN-2026-002'), false);

  const summaries = calculatePaymentSummaries(rows);
  assert.equal(summaries.debitNotes.totalDocs, 1);
  assert.equal(summaries.debitNotes.balanceDue, 1200);
});

