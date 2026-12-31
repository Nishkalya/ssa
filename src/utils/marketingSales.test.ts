import test from 'node:test';
import assert from 'node:assert/strict';
import { ERPUser } from '../types/erp';
import {
  applyMainInventoryDeduction,
  buildMarketingInvoiceAndInitialPayment,
  buildMarketingPaymentRecord,
  buildStockIssueBatch,
  buildStockIssueRecord,
  computeAdminMarketingMetrics,
  computeEmployeeMarketingMetrics,
  computeEmployeeStockBalances,
  filterEmployeePerformanceRows,
  filterMarketingInvoices,
  validateMarketingInvoiceInput,
  validateMarketingPayment,
  validateStockIssue,
  validateStockIssueBatch,
} from './marketingSales';

const USERS: ERPUser[] = [
  {
    id: 'user-1',
    name: 'Vishal',
    userId: 'Vishal',
    role: 'Admin',
    status: 'Active',
    isCurrentUser: true,
    createdAt: '2024-01-15',
  },
  {
    id: 'user-2',
    name: 'Mahesh',
    userId: 'Mahesh',
    role: 'Sales Executive',
    status: 'Active',
    isCurrentUser: false,
    createdAt: '2024-02-01',
  },
];

test('validateStockIssue enforces main inventory stock validation and allows explicit override', () => {
  const warehouse = { 'ITM-01': 15 };

  const ok = validateStockIssue(
    {
      employeeId: 'user-2',
      itemCode: 'ITM-01',
      itemName: 'CPVC Pipe 1"',
      itemSize: '25mm',
      uom: 'PCS',
      quantity: 10,
      issueDate: '2026-12-11',
    },
    warehouse
  );
  assert.equal(ok.valid, true);
  assert.equal(ok.mainStockAvailable, 15);

  const blocked = validateStockIssue(
    {
      employeeId: 'user-2',
      itemCode: 'ITM-01',
      itemName: 'CPVC Pipe 1"',
      itemSize: '25mm',
      uom: 'PCS',
      quantity: 20,
      issueDate: '2026-12-11',
    },
    warehouse
  );
  assert.equal(blocked.valid, false);
  assert.match(blocked.error || '', /Insufficient Main Inventory stock/i);

  const overrideOk = validateStockIssue(
    {
      employeeId: 'user-2',
      itemCode: 'ITM-01',
      itemName: 'CPVC Pipe 1"',
      itemSize: '25mm',
      uom: 'PCS',
      quantity: 20,
      issueDate: '2026-12-11',
      allowMainStockOverride: true,
    },
    warehouse
  );
  assert.equal(overrideOk.valid, true);
});

test('full lifecycle: stock issue -> employee invoice -> partial & final payment -> admin rollup', () => {
  let warehouse: Record<string, number> = { 'ITM-01': 50 };

  // 1. Admin issues 20 units to Vishal and 10 units to Mahesh
  const issue1 = buildStockIssueRecord(
    {
      employeeId: 'user-1',
      itemCode: 'ITM-01',
      itemName: 'CPVC Pipe 1"',
      itemSize: '25mm',
      uom: 'PCS',
      quantity: 20,
      issueDate: '2026-12-11',
    },
    USERS[0],
    [],
    'Vishal'
  );
  warehouse = applyMainInventoryDeduction(warehouse, 'ITM-01', -20);
  assert.equal(warehouse['ITM-01'], 30);

  const issue2 = buildStockIssueRecord(
    {
      employeeId: 'user-2',
      itemCode: 'ITM-01',
      itemName: 'CPVC Pipe 1"',
      itemSize: '25mm',
      uom: 'PCS',
      quantity: 10,
      issueDate: '2026-12-11',
    },
    USERS[1],
    [issue1],
    'Vishal'
  );
  warehouse = applyMainInventoryDeduction(warehouse, 'ITM-01', -10);
  assert.equal(warehouse['ITM-01'], 20);

  const issues = [issue1, issue2];

  // 2. Vishal tries to oversell 25 units (only 20 assigned) -> blocked
  const vishalBalances = computeEmployeeStockBalances('user-1', issues, []);
  assert.equal(vishalBalances[0].availableQty, 20);

  const oversell = validateMarketingInvoiceInput(
    {
      employeeId: 'user-1',
      customerName: 'Apex Hardware',
      invoiceDate: '2026-12-11',
      items: [
        {
          itemCode: 'ITM-01',
          itemName: 'CPVC Pipe 1"',
          itemSize: '25mm',
          uom: 'PCS',
          qty: 25,
          rate: 500,
          gstPercent: 18,
        },
      ],
    },
    vishalBalances
  );
  assert.equal(oversell.valid, false);
  assert.match(oversell.error || '', /Only 20 units available/i);

  // 3. Vishal creates valid invoice for 8 units @ ₹500 + 18% GST = ₹4,720 with ₹2,000 initial payment
  const validInput = {
    employeeId: 'user-1',
    customerName: 'Apex Hardware',
    customerPhone: '9876543210',
    invoiceDate: '2026-12-11',
    items: [
      {
        itemCode: 'ITM-01',
        itemName: 'CPVC Pipe 1"',
        itemSize: '25mm',
        uom: 'PCS',
        qty: 8,
        rate: 500,
        gstPercent: 18,
      },
    ],
    initialPaymentAmount: 2000,
    initialPaymentMode: 'UPI' as const,
  };
  const checked = validateMarketingInvoiceInput(validInput, vishalBalances);
  assert.equal(checked.valid, true);
  assert.equal(checked.grandTotal, 4720);

  const { invoice, initialPayment } = buildMarketingInvoiceAndInitialPayment(
    validInput,
    USERS[0],
    [],
    checked.lineItems
  );
  assert.equal(invoice.invoiceNumber, 'MKT-INV-001');
  assert.ok(initialPayment);
  assert.equal(initialPayment.amount, 2000);

  const invoices = [invoice];
  const payments = [initialPayment];

  // Check Employee metrics after partial collection
  const empMetrics = computeEmployeeMarketingMetrics(USERS[0], issues, invoices, payments);
  assert.equal(empMetrics.stockIssued, 20);
  assert.equal(empMetrics.stockSold, 8);
  assert.equal(empMetrics.availableStock, 12);
  assert.equal(empMetrics.totalSales, 4720);
  assert.equal(empMetrics.collected, 2000);
  assert.equal(empMetrics.pendingDues, 2720);
  assert.equal(empMetrics.invoices[0].paymentStatus, 'Partial');

  // 4. Overpayment check -> blocked
  const overpay = validateMarketingPayment(
    {
      invoiceId: invoice.id,
      amount: 3000,
      paymentDate: '2026-12-11',
      paymentMode: 'Cash',
    },
    empMetrics.invoices[0]
  );
  assert.equal(overpay.valid, false);
  assert.match(overpay.error || '', /exceeds pending balance due/i);

  // 5. Record remaining ₹2,720 -> Paid
  const finalPayInput = {
    invoiceId: invoice.id,
    amount: 2720,
    paymentDate: '2026-12-11',
    paymentMode: 'Cash' as const,
  };
  assert.equal(validateMarketingPayment(finalPayInput, empMetrics.invoices[0]).valid, true);
  const pay2 = buildMarketingPaymentRecord(finalPayInput, empMetrics.invoices[0], 'Vishal');
  const allPayments = [...payments, pay2];

  const finalEmp = computeEmployeeMarketingMetrics(USERS[0], issues, invoices, allPayments);
  assert.equal(finalEmp.collected, 4720);
  assert.equal(finalEmp.pendingDues, 0);
  assert.equal(finalEmp.invoices[0].paymentStatus, 'Paid');

  // 6. Admin Team Performance Rollup
  const adminMetrics = computeAdminMarketingMetrics(USERS, issues, invoices, allPayments);
  assert.equal(adminMetrics.totalIssued, 30);
  assert.equal(adminMetrics.remainingStock, 22);
  assert.equal(adminMetrics.totalSales, 4720);
  assert.equal(adminMetrics.totalCollected, 4720);
  assert.equal(adminMetrics.totalPendingDues, 0);
  assert.equal(adminMetrics.employeeRows.length, 2);

  // Search filters
  assert.equal(filterMarketingInvoices(finalEmp.invoices, 'Apex').length, 1);
  assert.equal(filterMarketingInvoices(finalEmp.invoices, 'NoMatch').length, 0);
  assert.equal(filterEmployeePerformanceRows(adminMetrics.employeeRows, 'mahesh').length, 1);
});

test('validateStockIssueBatch and buildStockIssueBatch handle multi-item allocation atomically', () => {
  const warehouse = { 'ITM-01': 20, 'ITM-02': 10 };

  assert.equal(validateStockIssueBatch([], warehouse).valid, false);

  const dupExceeded = validateStockIssueBatch(
    [
      {
        employeeId: 'user-1',
        itemCode: 'ITM-01',
        itemName: 'Pipe A',
        itemSize: '1"',
        uom: 'PCS',
        quantity: 12,
        issueDate: '2026-12-31',
      },
      {
        employeeId: 'user-1',
        itemCode: 'ITM-01',
        itemName: 'Pipe A',
        itemSize: '1"',
        uom: 'PCS',
        quantity: 10,
        issueDate: '2026-12-31',
      },
    ],
    warehouse
  );
  assert.equal(dupExceeded.valid, false);
  assert.match(dupExceeded.error || '', /Total Requested: 22/);

  const validBatch = [
    {
      employeeId: 'user-1',
      itemCode: 'ITM-01',
      itemName: 'Pipe A',
      itemSize: '1"',
      uom: 'PCS',
      quantity: 8,
      issueDate: '2026-12-31',
    },
    {
      employeeId: 'user-1',
      itemCode: 'ITM-02',
      itemName: 'Elbow B',
      itemSize: '2"',
      uom: 'BOX',
      quantity: 5,
      issueDate: '2026-12-31',
    },
  ];
  assert.equal(validateStockIssueBatch(validBatch, warehouse).valid, true);

  const existing = [
    buildStockIssueRecord(validBatch[0], USERS[0], [], 'Vishal'),
  ];
  const created = buildStockIssueBatch(validBatch, USERS[0], existing, 'Vishal');
  assert.equal(created.length, 2);
  assert.equal(created[0].issueNumber, 'ISS-002');
  assert.equal(created[1].issueNumber, 'ISS-003');
  assert.equal(created[1].itemCode, 'ITM-02');
  assert.equal(created[1].quantity, 5);
});
