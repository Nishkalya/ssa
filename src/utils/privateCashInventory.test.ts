import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ERPUser } from '../types/erp';
import {
  buildExcelSpreadsheetXml,
  canAccessPrivateModule,
  canDeletePrivateModule,
  canMutatePrivateModule,
  computeCustomerOutstandings,
  computePrivateDashboardMetrics,
  computePrivateInventoryRows,
  computeProfitSummary,
  computeSupplierOutstandings,
  createInitialPrivateState,
  deletePrivateItem,
  recordPrivateCashIn,
  recordPrivateCashOut,
  recordPrivatePurchase,
  recordPrivateSaleAndChallan,
  recordPrivateSettlement,
  sanitizeExcelCellValue,
  upsertPrivateCustomer,
  upsertPrivateItem,
  upsertPrivateSupplier,
} from './privateCashInventory';
import { generatePrivateInvoicePdfBytes } from './privatePdfGenerator';
import {
  PRIVATE_SUPABASE_TABLES,
  buildPrivateRelationalPayloads,
} from './privateSupabaseMapper';

const ADMIN_USER: ERPUser = {
  id: 'user-1',
  name: 'Vishal',
  userId: 'Vishal',
  role: 'Admin',
  status: 'Active',
  isCurrentUser: true,
};

const UNAUTHORIZED_STAFF: ERPUser = {
  id: 'user-2',
  name: 'Rohan',
  userId: 'Rohan',
  role: 'Staff',
  status: 'Active',
  permissions: {
    'sale-orders': { canRead: true, canCreate: true, canEdit: false, canDelete: false, canApprove: false },
  },
};

const AUTHORIZED_PRIVATE_STAFF: ERPUser = {
  id: 'user-3',
  name: 'Neha',
  userId: 'Neha',
  role: 'Accountant',
  status: 'Active',
  permissions: {
    'private-cash-inventory': {
      canRead: true,
      canCreate: true,
      canEdit: true,
      canDelete: false,
      canApprove: false,
    },
  },
};

test('RBAC restricts Private Cash & Inventory strictly to Admins and explicitly authorized users', () => {
  assert.equal(canAccessPrivateModule(ADMIN_USER), true);
  assert.equal(canMutatePrivateModule(ADMIN_USER), true);
  assert.equal(canDeletePrivateModule(ADMIN_USER), true);

  assert.equal(canAccessPrivateModule(UNAUTHORIZED_STAFF), false);
  assert.equal(canMutatePrivateModule(UNAUTHORIZED_STAFF), false);
  assert.equal(canDeletePrivateModule(UNAUTHORIZED_STAFF), false);

  assert.equal(canAccessPrivateModule(AUTHORIZED_PRIVATE_STAFF), true);
  assert.equal(canMutatePrivateModule(AUTHORIZED_PRIVATE_STAFF), true);
  assert.equal(canDeletePrivateModule(AUTHORIZED_PRIVATE_STAFF), false);

  assert.equal(canAccessPrivateModule({ ...ADMIN_USER, status: 'Locked' }), false);
});

test('End-to-end Private Masters, Purchase, Sale/Challan, Cash Book, Inventory formula & Settlements', () => {
  let state = createInitialPrivateState('2026-12-10T10:00:00.000Z');
  // Must start completely isolated and empty (no Main ERP data)
  assert.equal(state.items.length, 0);
  assert.equal(state.customers.length, 0);
  assert.equal(state.suppliers.length, 0);

  // 1. Add Private Item (Opening Stock = 10, Purchase Rate = 100, Sale Rate = 150)
  const itemRes = upsertPrivateItem(state, {
    itemName: 'Kraft Tape Roll',
    itemCode: 'PT-01',
    category: 'Packaging',
    unit: 'ROLL',
    purchaseRate: 100,
    saleRate: 150,
    openingStock: 10,
    description: 'Private stock roll',
  });
  assert.equal(itemRes.ok, true);
  state = itemRes.state;
  const itemId = itemRes.item!.id;

  // Duplicate item code rejected
  const dupRes = upsertPrivateItem(state, {
    itemName: 'Duplicate Roll',
    itemCode: 'pt-01',
    category: 'General',
    unit: 'ROLL',
    purchaseRate: 90,
    saleRate: 120,
    openingStock: 0,
    description: '',
  });
  assert.equal(dupRes.ok, false);

  // 2. Add Private Supplier & Private Customer
  const supRes = upsertPrivateSupplier(state, {
    name: 'Shree Local Traders',
    mobileNumber: '9876543210',
    address: 'Okhla Phase 2',
    openingBalance: 200,
  });
  assert.equal(supRes.ok, true);
  state = supRes.state;
  const supplierId = supRes.supplier!.id;

  const custRes = upsertPrivateCustomer(state, {
    name: 'Metro Cash Buyers',
    mobileNumber: '9123456780',
    address: 'Noida Sector 63',
    openingBalance: 100,
  });
  assert.equal(custRes.ok, true);
  state = custRes.state;
  const customerId = custRes.customer!.id;

  // 3. Record Private Purchase: 20 units @ 100, line discount 0, overall discount 100 => Total 1900, Paid 1000, Pending 900
  const purRes = recordPrivatePurchase(state, {
    supplierId,
    purchaseDate: '2026-12-08',
    invoiceNumber: 'SUP-INV-77',
    items: [{ itemId, quantity: 20, rate: 100, discount: 0 }],
    overallDiscount: 100,
    paidAmount: 1000,
    paymentMode: 'UPI',
    notes: 'Partial cash purchase',
  });
  assert.equal(purRes.ok, true);
  state = purRes.state;
  assert.equal(purRes.purchase!.purchaseNumber, 'PPUR-0001');
  assert.equal(purRes.purchase!.totalAmount, 1900);
  assert.equal(purRes.purchase!.pendingAmount, 900);

  // Cannot delete item once referenced in purchase
  assert.equal(deletePrivateItem(state, itemId).ok, false);

  // 4. Record Private Sale & Kaccha Challan: 5 units @ 150, discount 50 => Total 700, Received 400, Pending 300
  const saleRes = recordPrivateSaleAndChallan(state, {
    customerId,
    saleDate: '2026-12-09',
    items: [{ itemId, quantity: 5, rate: 150, discount: 0 }],
    overallDiscount: 50,
    receivedAmount: 400,
    paymentMode: 'Cash',
    notes: 'Kaccha bill dispatch',
  });
  assert.equal(saleRes.ok, true);
  state = saleRes.state;
  assert.equal(saleRes.sale!.challanNumber, 'CH-0001');
  assert.equal(saleRes.invoice!.invoiceNumber, 'PINV-0001');
  assert.equal(saleRes.invoice!.status, 'Partial');
  assert.equal(saleRes.invoice!.pendingAmount, 300);

  // CRITICAL: Cash Book MUST NOT count the Rs. 300 pending credit sale as Cash In!
  let metrics = computePrivateDashboardMetrics(state);
  assert.equal(metrics.totalCashIn, 400); // Only actual Rs. 400 received!
  assert.equal(metrics.totalCashOut, 1000); // Only actual Rs. 1000 paid to supplier!
  assert.equal(metrics.currentCashBalance, -600);

  // CRITICAL: Inventory Formula = Opening (10) + Purchased (20) - Sold (5) = 25
  const invRows = computePrivateInventoryRows(state);
  assert.equal(invRows.length, 1);
  assert.equal(invRows[0].openingStock, 10);
  assert.equal(invRows[0].purchasedQty, 20);
  assert.equal(invRows[0].soldQty, 5);
  assert.equal(invRows[0].availableQty, 25);
  assert.equal(invRows[0].stockValue, 2500); // 25 * 100 purchaseRate

  // Stock movements recorded for OPENING + PURCHASE + SALE
  assert.equal(state.stockMovements.length, 3);

  // 5. Record Manual Cash In (2000) & Cash Out / Expense (250)
  const cinRes = recordPrivateCashIn(state, {
    date: '2026-12-10',
    receivedFrom: 'Owner Capital',
    amount: 2000,
    paymentMode: 'Cash',
    referenceNumber: 'CAP-01',
    description: 'Working float',
  });
  assert.equal(cinRes.ok, true);
  state = cinRes.state;

  const coutRes = recordPrivateCashOut(state, {
    date: '2026-12-10',
    paidTo: 'Tempo Delivery',
    amount: 250,
    paymentMode: 'Cash',
    expenseCategory: 'Transport & Freight',
    referenceNumber: 'FRT-12',
    description: 'Local cartage',
  });
  assert.equal(coutRes.ok, true);
  state = coutRes.state;
  assert.equal(state.expenses.length, 1);

  // 6. Settle Customer Pending Due (Rs. 300)
  const settleRes = recordPrivateSettlement(state, {
    partyType: 'CUSTOMER',
    linkedDocId: saleRes.invoice!.id,
    paymentDate: '2026-12-10',
    amount: 300,
    paymentMode: 'UPI',
    referenceNumber: 'UPI-9988',
    description: 'Cleared balance',
  });
  assert.equal(settleRes.ok, true);
  state = settleRes.state;
  assert.equal(state.invoices[0].status, 'Paid');
  assert.equal(state.invoices[0].pendingAmount, 0);

  // Verify final dashboard KPIs & outstandings
  metrics = computePrivateDashboardMetrics(state);
  assert.equal(metrics.totalCashIn, 2700); // 400 + 2000 + 300
  assert.equal(metrics.totalCashOut, 1250); // 1000 + 250
  assert.equal(metrics.currentCashBalance, 1450); // 2700 - 1250
  assert.equal(metrics.totalPurchase, 1900);
  assert.equal(metrics.totalSale, 700);
  assert.equal(metrics.availableStockUnits, 25);

  const custOut = computeCustomerOutstandings(state);
  assert.equal(custOut[0].pendingAmount, 100); // Opening 100 + 0 invoice pending
  const supOut = computeSupplierOutstandings(state);
  assert.equal(supOut[0].pendingAmount, 1100); // Opening 200 + 900 purchase pending

  const profit = computeProfitSummary(state);
  assert.equal(profit.totalSalesRevenue, 700);
  assert.equal(profit.estimatedCostOfGoodsSold, 500); // 5 * 100
  assert.equal(profit.grossTradingProfit, 200);
  assert.equal(profit.totalOperatingExpenses, 250);
  assert.equal(profit.netEstimatedProfit, -50);

  // 7. Verify PDF generation produces a valid PDF 1.4 header & EOF marker
  const pdfBytes = generatePrivateInvoicePdfBytes(state.invoices[0], state.settings, 'INVOICE');
  const pdfText = new TextDecoder().decode(pdfBytes);
  assert.ok(pdfText.startsWith('%PDF-1.4'));
  assert.ok(pdfText.includes('PINV-0001'));
  assert.ok(pdfText.includes('%%EOF'));
});

test('Excel export neutralizes formula injection and escapes XML safely', () => {
  assert.equal(sanitizeExcelCellValue('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(sanitizeExcelCellValue('+cmd|calc'), "'+cmd|calc");
  assert.equal(sanitizeExcelCellValue('Normal Text'), 'Normal Text');

  const xml = buildExcelSpreadsheetXml(
    'Cash In Report',
    ['Party', 'Amount'],
    [['=HYPERLINK("bad") & <tag>', 500]]
  );
  assert.ok(xml.includes('&apos;=HYPERLINK(&quot;bad&quot;) &amp; &lt;tag&gt;'));
  assert.ok(xml.includes('<Data ss:Type="Number">500</Data>'));
});

test('All 15 private_* relational payload columns match supabase_private_migration.sql 1:1', () => {
  const sqlPath = path.resolve(process.cwd(), 'supabase_private_migration.sql');
  const sql = fs.readFileSync(sqlPath, 'utf8');

  // Build populated sample state so every one of the 15 tables emits at least 1 row
  let state = createInitialPrivateState('2026-12-10T10:00:00.000Z');
  const item = upsertPrivateItem(state, {
    itemName: 'Sample Item',
    itemCode: 'SI-01',
    category: 'General',
    unit: 'PCS',
    purchaseRate: 50,
    saleRate: 80,
    openingStock: 5,
    description: 'desc',
  });
  state = item.state;
  const sup = upsertPrivateSupplier(state, { name: 'Sup A', mobileNumber: '', address: '', openingBalance: 0 });
  state = sup.state;
  const cust = upsertPrivateCustomer(state, { name: 'Cust A', mobileNumber: '', address: '', openingBalance: 0 });
  state = cust.state;
  state = recordPrivatePurchase(state, {
    supplierId: sup.supplier!.id,
    purchaseDate: '2026-12-10',
    invoiceNumber: 'INV-1',
    items: [{ itemId: item.item!.id, quantity: 5, rate: 50, discount: 0 }],
    overallDiscount: 0,
    paidAmount: 100,
    paymentMode: 'Cash',
  }).state;
  const saleRes = recordPrivateSaleAndChallan(state, {
    customerId: cust.customer!.id,
    saleDate: '2026-12-10',
    items: [{ itemId: item.item!.id, quantity: 2, rate: 80, discount: 0 }],
    overallDiscount: 0,
    receivedAmount: 60,
    paymentMode: 'Cash',
  });
  state = saleRes.state;
  state = recordPrivateSettlement(state, {
    partyType: 'CUSTOMER',
    linkedDocId: saleRes.invoice!.id,
    paymentDate: '2026-12-10',
    amount: 50,
    paymentMode: 'UPI',
    referenceNumber: 'REF-1',
    description: 'Settle',
  }).state;
  state = recordPrivateCashOut(state, {
    date: '2026-12-10',
    paidTo: 'Tea Shop',
    amount: 40,
    paymentMode: 'Cash',
    expenseCategory: 'Miscellaneous',
    referenceNumber: '',
    description: 'Tea',
  }).state;

  const payloads = buildPrivateRelationalPayloads(state);
  assert.equal(PRIVATE_SUPABASE_TABLES.length, 15);

  for (const table of PRIVATE_SUPABASE_TABLES) {
    const regex = new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${table}\\s*\\(([\\s\\S]*?)\\);`);
    const match = sql.match(regex);
    assert.ok(match, `Missing CREATE TABLE block for ${table} in supabase_private_migration.sql`);

    const sqlColumns = new Set(
      match[1]
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('--') && !line.startsWith('CONSTRAINT'))
        .map((line) => line.split(/\s+/)[0].replace(/,/g, ''))
    );

    const rows = payloads[table];
    assert.ok(rows.length > 0, `Expected sample payload row for ${table}`);
    for (const col of Object.keys(rows[0])) {
      assert.ok(
        sqlColumns.has(col),
        `Payload column "${col}" for table "${table}" does not exist in supabase_private_migration.sql`
      );
    }
  }
});
