import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INITIAL_PAYMENT_TRANSACTIONS,
  buildPaymentLedgerRows,
  calculatePaymentSummaries,
  filterPaymentLedgerRows,
  validatePaymentTransactionInput,
  createPaymentTransaction,
  generatePaymentLedgerCsv,
  normalizeIsoDate,
  formatSignedINR,
} from './paymentLedger';
import { INITIAL_SALE_ORDERS } from './saleOrders';

test('normalizeIsoDate converts DD/MM/YYYY and ISO strings to YYYY-MM-DD', () => {
  assert.equal(normalizeIsoDate('2026-12-08'), '2026-12-08');
  assert.equal(normalizeIsoDate('12/09/2026'), '2026-09-12');
  assert.equal(normalizeIsoDate('25/12/2026'), '2026-12-25');
  assert.equal(normalizeIsoDate('2026-12-09T09:00:00.000Z'), '2026-12-09');
});

test('buildPaymentLedgerRows and calculatePaymentSummaries compute statuses, balances, and Net Cashflow accurately', () => {
  const rows = buildPaymentLedgerRows([], INITIAL_SALE_ORDERS, INITIAL_PAYMENT_TRANSACTIONS, true);
  // 3 seed vendor bills + 1 live SO (SO-101) + 2 seed sales invoices = 6 rows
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
  const initialRows = buildPaymentLedgerRows([], [], INITIAL_PAYMENT_TRANSACTIONS, true);
  const target = initialRows.find((r) => r.id === 'vch-seed-001');
  assert.ok(target);

  // Exceeding Balance Due without Advance should fail validation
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

  // Exceeding Balance Due WITH Advance checked is allowed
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

  // Partial payment moves status Unpaid -> Partial Paid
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
  const afterPartial = buildPaymentLedgerRows([], [], [...INITIAL_PAYMENT_TRANSACTIONS, tx1], true);
  const rowPartial = afterPartial.find((r) => r.id === 'vch-seed-001');
  assert.equal(rowPartial?.status, 'Partial Paid');
  assert.equal(rowPartial?.balanceDue, 11830);

  // Settling remaining balance moves status Partial Paid -> Paid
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
  const afterFull = buildPaymentLedgerRows([], [], [...INITIAL_PAYMENT_TRANSACTIONS, tx1, tx2], true);
  const rowPaid = afterFull.find((r) => r.id === 'vch-seed-001');
  assert.equal(rowPaid?.status, 'Paid');
  assert.equal(rowPaid?.balanceDue, 0);
  assert.equal(rowPaid?.transactions.length, 2);
});

test('filterPaymentLedgerRows and generatePaymentLedgerCsv filter accurately across tabs, status, dates, party, and search', () => {
  const rows = buildPaymentLedgerRows([], INITIAL_SALE_ORDERS, INITIAL_PAYMENT_TRANSACTIONS, true);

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
